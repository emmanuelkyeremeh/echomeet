import { ChatOllama } from '@langchain/ollama';
import { PromptTemplate } from '@langchain/core/prompts';

// Use Ollama for fast, local LLM inference
// Default model: phi3 (small, fast) or llama3.2 (better quality)
const DEFAULT_MODEL = import.meta.env.VITE_OLLAMA_MODEL ?? 'phi3';
const OLLAMA_BASE_URL = import.meta.env.VITE_OLLAMA_BASE_URL ?? 'http://localhost:11434';

let llmInstance;

const getLLM = (onStatus) => {
  if (!llmInstance) {
    if (typeof onStatus === 'function') {
      onStatus(`Connecting to Ollama (model: ${DEFAULT_MODEL})...`);
    }
    
    llmInstance = new ChatOllama({
      model: DEFAULT_MODEL,
      baseUrl: OLLAMA_BASE_URL,
      temperature: 0.3,
    });
  }
  return llmInstance;
};

const parseJSONBlock = (content) => {
  if (!content) return null;
  
  // Remove any leading/trailing text that's not JSON
  let cleaned = content.trim();
  
  // Try to extract JSON from markdown code blocks
  const jsonMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  if (jsonMatch) {
    cleaned = jsonMatch[1].trim();
  }
  
  // Try to find JSON object boundaries
  const jsonObjectMatch = cleaned.match(/\{[\s\S]*\}/);
  if (jsonObjectMatch) {
    cleaned = jsonObjectMatch[0];
  }
  
  // Fix common JSON issues - do this in multiple passes
  cleaned = cleaned
    // Remove trailing commas before } or ]
    .replace(/,\s*}/g, '}')
    .replace(/,\s*]/g, ']')
    // Quote unquoted keys
    .replace(/([{,]\s*)(\w+)(\s*:)/g, '$1"$2"$3')
    // Fix unescaped newlines and control characters in string values
    .replace(/("(?:[^"\\]|\\.)*")\s*:\s*"([^"]*?)(\n|\r|\t)([^"]*?)"/g, (match, key, before, control, after) => {
      // Escape control characters in string values
      const escapedControl = control === '\n' ? '\\n' : control === '\r' ? '\\r' : control === '\t' ? '\\t' : control;
      return `${key}: "${before}${escapedControl}${after}"`;
    });
  
  // More aggressive fix for unescaped newlines in strings
  // This regex finds string values and escapes newlines within them
  let fixed = '';
  let inString = false;
  let escapeNext = false;
  
  for (let i = 0; i < cleaned.length; i++) {
    const char = cleaned[i];
    const prevChar = i > 0 ? cleaned[i - 1] : '';
    
    if (escapeNext) {
      fixed += char;
      escapeNext = false;
      continue;
    }
    
    if (char === '\\') {
      fixed += char;
      escapeNext = true;
      continue;
    }
    
    if (char === '"' && prevChar !== '\\') {
      inString = !inString;
      fixed += char;
      continue;
    }
    
    if (inString) {
      // Escape control characters within strings
      if (char === '\n') {
        fixed += '\\n';
      } else if (char === '\r') {
        fixed += '\\r';
      } else if (char === '\t') {
        fixed += '\\t';
      } else if (char.charCodeAt(0) < 32) {
        // Skip other control characters
        continue;
      } else {
        fixed += char;
      }
    } else {
      fixed += char;
    }
  }
  
  cleaned = fixed;
  
  try {
    return JSON.parse(cleaned);
  } catch (error) {
    // Try one more time with more aggressive cleaning
    try {
      // Extract just the JSON part if there's text before/after
      const jsonStart = cleaned.indexOf('{');
      const jsonEnd = cleaned.lastIndexOf('}') + 1;
      if (jsonStart >= 0 && jsonEnd > jsonStart) {
        const jsonOnly = cleaned.substring(jsonStart, jsonEnd);
        // Try to fix any remaining issues in the extracted JSON
        const fixedJson = jsonOnly
          .replace(/,\s*}/g, '}')
          .replace(/,\s*]/g, ']');
        return JSON.parse(fixedJson);
      }
    } catch (e2) {
      // Last resort: try to extract just the summary field
      const summaryMatch = cleaned.match(/"summary"\s*:\s*"((?:[^"\\]|\\.)*)"/);
      if (summaryMatch) {
        return {
          summary: summaryMatch[1].replace(/\\n/g, ' ').replace(/\\r/g, ' ').replace(/\\t/g, ' '),
          action_items: [],
          decisions: [],
          speakers: [],
        };
      }
      console.warn('Failed to parse LLM JSON output', error, 'Cleaned:', cleaned.substring(0, 200));
    }
    return null;
  }
};

// Chunk long transcripts for processing
const chunkTranscript = (transcript, maxLength = 8000) => {
  if (transcript.length <= maxLength) {
    return [transcript];
  }
  
  const chunks = [];
  const sentences = transcript.match(/[^.!?]+[.!?]+/g) || [transcript];
  let currentChunk = '';
  
  for (const sentence of sentences) {
    if ((currentChunk + sentence).length > maxLength && currentChunk) {
      chunks.push(currentChunk.trim());
      currentChunk = sentence;
    } else {
      currentChunk += sentence;
    }
  }
  
  if (currentChunk) {
    chunks.push(currentChunk.trim());
  }
  
  return chunks;
};

export const summarizeTranscript = async ({ transcript, onStatus }) => {
  if (!transcript?.trim()) {
    throw new Error('Transcript text is required to generate a summary.');
  }

  const llm = getLLM(onStatus);
  
  // For very long transcripts (2+ hours), chunk and summarize in parts
  const chunks = chunkTranscript(transcript, 8000);
  const isLongTranscript = chunks.length > 1;
  
  if (typeof onStatus === 'function') {
    onStatus(isLongTranscript 
      ? `Processing ${chunks.length} transcript chunks...` 
      : 'Generating summary...');
  }

  let finalSummary = '';
  let allActionItems = [];
  let allDecisions = [];
  let allSpeakers = new Map(); // Map to track speakers across chunks

  // Process each chunk
  for (let i = 0; i < chunks.length; i++) {
    if (typeof onStatus === 'function' && isLongTranscript) {
      onStatus(`Summarizing chunk ${i + 1} of ${chunks.length}...`);
    }

    const chunk = chunks[i];
    const isLastChunk = i === chunks.length - 1;
    
    const prompt = PromptTemplate.fromTemplate(`
You are EchoMeet, an AI meeting assistant specializing in detailed meeting analysis and speaker identification. Analyze this meeting transcript {chunk_info} and extract comprehensive information with precise speaker differentiation.

Transcript:
{transcript}

{format_instructions}

IMPORTANT: Return ONLY valid JSON. Do not include any text before or after the JSON.

SPEAKER IDENTIFICATION - Analyze the transcript carefully to identify different speakers. Look for these indicators:
1. First-person references ("I", "my", "me") that change context - each unique "I" perspective likely indicates a different speaker
2. Direct references to others ("you", "Boba", names mentioned) - the person being referenced is likely a different speaker
3. Questions and responses - questions and answers typically come from different speakers
4. Different technical vocabulary, speaking patterns, or expertise areas
5. Phrases like "correct me if I'm wrong", "I think", "what I was talking about" - these indicate speaker boundaries
6. Topic shifts or different perspectives on the same topic
7. Mentions of actions by others ("Boba prompted me", "we discussed") - indicates multiple speakers
8. Different levels of knowledge or familiarity with topics

Return a JSON object with this exact structure:
{{
  "summary": "A very detailed 8-12 sentence paragraph that comprehensively summarizes this section. Include ALL key topics discussed, important points made, context, background information, technical details, methodologies mentioned, results discussed, problems identified, solutions proposed, and notable details. When possible, attribute specific points to speakers (e.g., 'Speaker A explained that...', 'The team identified...', 'Speaker B noted that...'). Be thorough, specific, and include as much relevant detail as possible.",
  "speakers": [
    {{
      "name": "Speaker 1" or actual name if mentioned (e.g., "Boba", "Person A"),
      "role": "Inferred role, title, or expertise area if identifiable (e.g., 'Data Scientist', 'Team Lead', 'Researcher')",
      "summary": "A detailed 3-5 sentence summary of this speaker's contributions. Include their main points, concerns, technical contributions, questions they asked, answers they provided, methodologies they discussed, results they shared, problems they identified, and any specific insights or expertise they demonstrated. Be specific and detailed.",
      "action_items": ["Specific action item assigned to or mentioned by this speaker", "Another action item from this speaker"]
    }}
  ],
  "action_items": ["General action items not assigned to specific speakers"],
  "decisions": ["Decision 1 with context", "Decision 2 with context"]
}}

Rules:
- summary must be VERY detailed and comprehensive (8-12 sentences minimum) - include technical details, methodologies, results, problems, solutions
- Include ALL key topics, discussions, context, background information, and important details
- Identify ALL different speakers - look for every speaker change, even subtle ones
- For each speaker, provide a detailed 3-5 sentence summary of their contributions, including specific points they made
- Extract ALL action items and attribute them to the correct speaker when possible
- If a name is mentioned (like "Boba"), use that name for the speaker
- If you cannot identify a name, use descriptive labels like "Speaker 1", "Speaker 2", "Researcher", "Team Member", etc.
- action_items must be an array of strings - be specific about what needs to be done
- decisions must be an array of strings with context about what was decided
- CRITICAL: All string values must be properly escaped. Use \\n for newlines, escape all quotes with \\", and ensure valid JSON syntax
- Do not include actual newlines or unescaped quotes in string values

JSON:`);

    const formatInstructions = isLongTranscript && !isLastChunk
      ? 'This is part of a longer meeting. Provide a VERY detailed summary of this section (8-12 sentences), including ALL key topics, discussions, technical details, methodologies, results, problems, solutions, and important points. Identify all speakers and their specific contributions.'
      : isLongTranscript && isLastChunk
      ? 'This is the final section of a long meeting. Provide a VERY detailed summary (8-12 sentences) including any overall conclusions, final discussions, wrap-up points, action items, and decisions. Identify all speakers and their contributions.'
      : 'Provide a comprehensive, VERY detailed summary of the entire meeting (8-12 sentences). Include ALL key topics, discussions, context, background information, technical details, methodologies, results, problems, solutions, and important details. Identify all speakers and attribute specific points to them.';

    const formattedPrompt = await prompt.format({
      transcript: chunk,
      chunk_info: isLongTranscript ? `(Section ${i + 1} of ${chunks.length})` : '',
      format_instructions: formatInstructions,
    });

    try {
      const response = await llm.invoke(formattedPrompt);
      const content = response.content?.toString() ?? '';
      
      const data = parseJSONBlock(content);
      
      if (data && typeof data === 'object') {
        // Extract summary
        if (data.summary && typeof data.summary === 'string') {
          finalSummary += (finalSummary ? ' ' : '') + data.summary.trim();
        }
        
        // Extract speakers and their action items
        if (Array.isArray(data.speakers)) {
          data.speakers.forEach(speaker => {
            if (speaker && speaker.name) {
              const speakerKey = speaker.name.toLowerCase().trim();
              if (!allSpeakers.has(speakerKey)) {
                allSpeakers.set(speakerKey, {
                  name: speaker.name,
                  role: speaker.role || null,
                  summary: speaker.summary || '',
                  actionItems: [],
                });
              }
              
              const existingSpeaker = allSpeakers.get(speakerKey);
              if (speaker.summary) {
                existingSpeaker.summary += (existingSpeaker.summary ? ' ' : '') + speaker.summary.trim();
              }
              
              // Extract speaker's action items
              if (Array.isArray(speaker.action_items)) {
                const speakerActions = speaker.action_items
                  .map(item => typeof item === 'string' ? item.trim() : String(item).trim())
                  .filter(Boolean);
                existingSpeaker.actionItems.push(...speakerActions);
              }
            }
          });
        }
        
        // Extract general action items - handle both simple arrays and complex objects
        if (Array.isArray(data.action_items)) {
          const stringItems = data.action_items
            .map(item => {
              if (typeof item === 'string') return item.trim();
              if (typeof item === 'object' && item !== null) {
                // Handle structured objects like {name, description, due_date}
                const parts = [];
                if (item.name) parts.push(item.name);
                if (item.description) parts.push(`: ${item.description}`);
                if (item.due_date && item.due_date !== 'ASAP') parts.push(` (due: ${item.due_date})`);
                return parts.length > 0 ? parts.join('') : (item.text || item.item || JSON.stringify(item));
              }
              return String(item).trim();
            })
            .filter(Boolean);
          allActionItems.push(...stringItems);
        }
        
        // Extract decisions - handle both simple arrays and complex objects
        if (Array.isArray(data.decisions)) {
          const stringDecisions = data.decisions
            .map(decision => {
              if (typeof decision === 'string') return decision.trim();
              if (typeof decision === 'object' && decision !== null) {
                // Handle structured objects like {decision_summary, who}
                const parts = [];
                if (decision.decision_summary) {
                  parts.push(decision.decision_summary);
                } else if (decision.decision) {
                  parts.push(decision.decision);
                }
                if (decision.who && decision.who !== 'Individual') {
                  parts.push(` (by ${decision.who})`);
                }
                return parts.length > 0 ? parts.join('') : (decision.text || JSON.stringify(decision));
              }
              return String(decision).trim();
            })
            .filter(Boolean);
          allDecisions.push(...stringDecisions);
        }
      } else {
        // Fallback: try to extract summary from raw content if JSON parsing failed
        const summaryMatch = content.match(/"summary"\s*:\s*"([^"]+)"/);
        if (summaryMatch) {
          finalSummary += (finalSummary ? ' ' : '') + summaryMatch[1];
        } else {
          // Last resort: use first 200 chars as summary
          const fallbackSummary = content.substring(0, 200).replace(/\{.*$/, '').trim();
          if (fallbackSummary) {
            finalSummary += (finalSummary ? ' ' : '') + fallbackSummary;
          }
        }
      }
    } catch (error) {
      console.error(`Error processing chunk ${i + 1}:`, error);
      // Continue with other chunks
    }
  }

  // If we have multiple chunks, create a final consolidated summary
  if (isLongTranscript && chunks.length > 1) {
    if (typeof onStatus === 'function') {
      onStatus('Creating final consolidated summary...');
    }

    const consolidationPrompt = PromptTemplate.fromTemplate(`
You are EchoMeet. Consolidate these meeting summaries into one comprehensive, VERY detailed summary with precise speaker-specific information.

Summaries from all sections:
{summaries}

Speakers Identified Across All Sections:
{speakers_info}

All Action Items:
{action_items}

All Decisions:
{decisions}

IMPORTANT: Return ONLY valid JSON. Do not include any text before or after the JSON.

Return a JSON object with this exact structure:
{{
  "summary": "A comprehensive, VERY detailed 10-15 sentence paragraph that provides a thorough overview of the entire meeting. Synthesize ALL key topics, discussions, decisions, technical details, methodologies, results, problems, solutions, and important points from all sections. Include context, background, main themes, notable details, and specific information. When possible, attribute contributions to specific speakers (e.g., 'Speaker A explained...', 'The team identified...'). Be extremely thorough, specific, and include as much relevant detail as possible.",
  "speakers": [
    {{
      "name": "Speaker name (use actual names if mentioned, otherwise descriptive labels)",
      "role": "Role, title, or expertise area if identifiable",
      "summary": "A comprehensive, detailed 4-6 sentence summary of this speaker's contributions throughout the entire meeting. Include their main points, concerns, technical contributions, questions they asked, answers they provided, methodologies they discussed, results they shared, problems they identified, solutions they proposed, and any specific insights or expertise they demonstrated. Consolidate information from all sections. Be specific and detailed.",
      "action_items": ["Specific action item assigned to or mentioned by this speaker", "Another action item from this speaker"]
    }}
  ],
  "action_items": ["General action items not assigned to specific speakers"],
  "decisions": ["Consolidated decision 1 with full context", "Consolidated decision 2 with full context"]
}}

Rules:
- summary must be comprehensive and VERY detailed (10-15 sentences minimum)
- Synthesize ALL key information from all sections - include technical details, methodologies, results, problems, solutions
- Include ALL main topics, discussions, context, and important details
- For each speaker, provide a comprehensive, detailed 4-6 sentence summary of their contributions across the entire meeting
- Consolidate speaker action items from all sections, removing duplicates but keeping all unique items
- Remove duplicate general action items and decisions, but keep all unique ones
- Be specific about action items - include what needs to be done, by whom if mentioned, and any context
- Be specific about decisions - include what was decided, why if mentioned, and any context
- action_items must be an array of strings (specific descriptions)
- decisions must be an array of strings (with context)
- CRITICAL: All string values must be properly escaped. Use \\n for newlines, escape all quotes with \\", and ensure valid JSON syntax
- Do not include actual newlines or unescaped quotes in string values

JSON:`);

    try {
      // Format speakers info for consolidation
      const speakersInfo = Array.from(allSpeakers.values())
        .map(s => `- ${s.name}${s.role ? ` (${s.role})` : ''}: ${s.summary || 'No summary'}`)
        .join('\n');
      
      const consolidationResponse = await llm.invoke(
        await consolidationPrompt.format({
          summaries: finalSummary,
          speakers_info: speakersInfo || 'No speakers identified',
          action_items: allActionItems.join('\n- '),
          decisions: allDecisions.join('\n- '),
        })
      );

      const consolidated = parseJSONBlock(consolidationResponse.content?.toString() ?? '');
      if (consolidated) {
        // Process speakers
        const consolidatedSpeakers = Array.isArray(consolidated.speakers)
          ? consolidated.speakers.map(speaker => ({
              name: speaker?.name || 'Unknown',
              role: speaker?.role || null,
              summary: typeof speaker?.summary === 'string' ? speaker.summary : '',
              actionItems: Array.isArray(speaker?.action_items)
                ? speaker.action_items.map(item => typeof item === 'string' ? item : String(item)).filter(Boolean)
                : [],
            }))
          : Array.from(allSpeakers.values());
        
        // Ensure all items are strings
        const consolidatedActionItems = Array.isArray(consolidated.action_items) 
          ? consolidated.action_items.map(item => 
              typeof item === 'string' ? item : (item?.text || item?.item || JSON.stringify(item))
            ).filter(Boolean)
          : allActionItems;
        const consolidatedDecisions = Array.isArray(consolidated.decisions)
          ? consolidated.decisions.map(decision => 
              typeof decision === 'string' ? decision : (decision?.text || decision?.decision || JSON.stringify(decision))
            ).filter(Boolean)
          : allDecisions;
        
        return {
          summary: consolidated.summary || finalSummary,
          speakers: consolidatedSpeakers,
          actionItems: consolidatedActionItems,
          decisions: consolidatedDecisions,
          raw: consolidationResponse.content?.toString() ?? finalSummary,
        };
      }
    } catch (error) {
      console.error('Error consolidating summary:', error);
      // Fall through to return chunked results
    }
  }

  // Ensure all items are strings before returning
  const stringActionItems = allActionItems.map(item => 
    typeof item === 'string' ? item : (item?.text || item?.item || String(item))
  ).filter(Boolean);
  const stringDecisions = allDecisions.map(decision => 
    typeof decision === 'string' ? decision : (decision?.text || decision?.decision || String(decision))
  ).filter(Boolean);

  // Convert speakers map to array
  const speakersArray = Array.from(allSpeakers.values());

  return {
    summary: finalSummary || 'Summary generated successfully.',
    speakers: speakersArray.length > 0 ? speakersArray : null,
    actionItems: stringActionItems,
    decisions: stringDecisions,
    raw: finalSummary,
  };
};

export const answerMeetingQuestion = async ({ question, context, onStatus }) => {
  if (!question?.trim()) {
    throw new Error('Question is required.');
  }

  const llm = getLLM(onStatus);
  const contextText = Array.isArray(context) ? context.join('\n\n') : context ?? '';

  // For long context, truncate but keep the most relevant parts
  let truncatedContext = contextText;
  if (contextText.length > 6000) {
    // Keep first 3000 and last 3000 chars
    truncatedContext = contextText.substring(0, 3000) + 
      '\n\n[... middle content truncated ...]\n\n' + 
      contextText.substring(contextText.length - 3000);
  }

  const prompt = PromptTemplate.fromTemplate(`
You are EchoMeet, a helpful meeting copilot. Answer the question using ONLY the provided context from the meeting transcript.

Context:
{context}

Question: {question}

Instructions:
- Use only information from the context above
- If the answer is not in the context, say "I don't have that information in the meeting transcript."
- Keep your answer concise (under 150 words)
- Use bullet points when helpful

Answer:`);

  if (typeof onStatus === 'function') {
    onStatus('Generating answer...');
  }

  try {
    const response = await llm.invoke(
      await prompt.format({
        context: truncatedContext,
        question: question,
      })
    );

    return response.content?.toString() ?? 'No response generated.';
  } catch (error) {
    console.error('Error generating answer:', error);
    throw new Error('Failed to generate answer. Please ensure Ollama is running.');
  }
};
