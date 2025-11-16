import { ChatOllama } from '@langchain/ollama';
import { PromptTemplate } from '@langchain/core/prompts';

// Use Ollama for fast, local LLM inference
// Default model: llama3.1:8b (best quality, excellent at following JSON instructions)
// Alternative: llama3.2 (smaller, ~2GB) or phi3 (faster but less reliable for structured output)
const DEFAULT_MODEL = import.meta.env.VITE_OLLAMA_MODEL ?? 'llama3.1:8b';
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
      temperature: 0.2, // Lower temperature for more deterministic, less hallucinatory outputs
    });
  }
  return llmInstance;
};

const parseJSONBlock = (content) => {
  if (!content) return null;
  
  // Remove any leading/trailing text that's not JSON
  let cleaned = content.trim();
  
  // Remove any markdown code block markers
  cleaned = cleaned.replace(/^```(?:json)?\s*/gm, '').replace(/\s*```$/gm, '');
  
  // Try to extract JSON from markdown code blocks
  const jsonMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  if (jsonMatch) {
    cleaned = jsonMatch[1].trim();
  }
  
  // Try to find JSON object boundaries - look for first { and last }
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    cleaned = cleaned.substring(firstBrace, lastBrace + 1);
  }
  
  // If we still don't have a valid JSON structure, try to find any JSON-like structure
  if (!cleaned.startsWith('{') || !cleaned.endsWith('}')) {
    const jsonObjectMatch = cleaned.match(/\{[\s\S]*\}/);
    if (jsonObjectMatch) {
      cleaned = jsonObjectMatch[0];
    }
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
      // Try to extract individual fields using regex
      const summaryMatch = cleaned.match(/"summary"\s*:\s*"((?:[^"\\]|\\.)*)"/);
      const speakersMatch = cleaned.match(/"speakers"\s*:\s*\[([\s\S]*?)\]/);
      const actionItemsMatch = cleaned.match(/"action_items"\s*:\s*\[([\s\S]*?)\]/);
      const decisionsMatch = cleaned.match(/"decisions"\s*:\s*\[([\s\S]*?)\]/);
      
      if (summaryMatch && summaryMatch[1].trim().length > 10) {
        // Only use if summary is substantial (more than just "{")
        const summaryText = summaryMatch[1]
          .replace(/\\n/g, ' ')
          .replace(/\\r/g, ' ')
          .replace(/\\t/g, ' ')
          .replace(/\\"/g, '"')
          .trim();
        
        if (summaryText.length < 10) {
          // Summary is too short, likely a parsing error
          console.warn('Extracted summary is too short, likely invalid:', summaryText);
          return null;
        }
        
        const result = {
          summary: summaryText,
          action_items: [],
          decisions: [],
          speakers: [],
        };
        
        // Try to extract action items
        if (actionItemsMatch) {
          try {
            const itemsStr = '[' + actionItemsMatch[1] + ']';
            const items = JSON.parse(itemsStr);
            if (Array.isArray(items)) {
              result.action_items = items.map(item => typeof item === 'string' ? item : String(item));
            }
          } catch (e) {
            // Extract action items manually
            const itemMatches = actionItemsMatch[1].match(/"([^"]+)"/g);
            if (itemMatches) {
              result.action_items = itemMatches.map(m => m.slice(1, -1));
            }
          }
        }
        
        // Try to extract decisions
        if (decisionsMatch) {
          try {
            const decisionsStr = '[' + decisionsMatch[1] + ']';
            const decisions = JSON.parse(decisionsStr);
            if (Array.isArray(decisions)) {
              result.decisions = decisions.map(d => typeof d === 'string' ? d : String(d));
            }
          } catch (e) {
            // Extract decisions manually
            const decisionMatches = decisionsMatch[1].match(/"([^"]+)"/g);
            if (decisionMatches) {
              result.decisions = decisionMatches.map(m => m.slice(1, -1));
            }
          }
        }
        
        console.warn('Partially parsed LLM JSON output - extracted summary and some fields', {
          summaryLength: result.summary.length,
          actionItemsCount: result.action_items.length,
          decisionsCount: result.decisions.length,
        });
        
        return result;
      }
      
      console.warn('Failed to parse LLM JSON output', error, 'Cleaned (first 500 chars):', cleaned.substring(0, 500));
      console.warn('Full content (first 1000 chars):', content.substring(0, 1000));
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
You are EchoMeet, an intelligent meeting summarization AI similar to Read.ai and Fireflies.ai. Your goal is to create comprehensive, professional meeting summaries that capture all essential information, identify speakers accurately, extract action items, and document decisions - all while maintaining absolute accuracy to the transcript.

{format_instructions}

CRITICAL: You MUST return ONLY valid JSON. No text before or after. Start with {{ and end with }}.

Transcript:
{transcript}

CRITICAL ANTI-HALLUCINATION RULES:
- ONLY use information explicitly stated in the transcript above
- DO NOT infer, assume, or add details that are not directly mentioned
- DO NOT make up technical terms, numbers, or specific values that aren't in the transcript
- If a detail is unclear or not mentioned, do not include it or use vague language like "discussed" or "mentioned"
- Use the exact terminology from the transcript (e.g., if they say "pH 122", use "pH 122" not "pH levels at 122")
- Paraphrase accurately - stay true to what was actually said, not what you think was meant
- When summarizing technical content, use the exact terms and numbers from the transcript

CRITICAL JSON FORMAT REQUIREMENTS:
- You MUST return ONLY valid JSON - no text before or after
- Start your response with an opening brace and end with a closing brace
- All keys must be in double quotes
- All string values must be in double quotes
- Escape all quotes inside strings with \\"
- Use \\n for newlines in strings (not actual newlines)
- Use commas to separate array items and object properties
- Do NOT include any explanatory text, markdown, or code blocks
- Your entire response must be parseable as JSON

INTELLIGENT SPEAKER IDENTIFICATION - You must carefully analyze the transcript to identify ALL speakers. This is critical for professional meeting summaries.

Detection Strategies:
1. **First-person perspective shifts**: When "I", "my", "me" changes context or refers to different people/actions
2. **Direct address patterns**: "you", names (e.g., "Boba", "Sarah"), or titles indicate different speakers
3. **Conversational flow**: Questions followed by answers, statements followed by responses
4. **Speaking style differences**: Vocabulary level, technical depth, formality, accent patterns (if detectable in text)
5. **Contextual markers**: "As I mentioned", "what you said", "let me add", "going back to your point"
6. **Topic ownership**: Different speakers often own different topics or areas of expertise
7. **Action attribution**: "Boba will handle", "I'll take care of", "you should" - these indicate speaker changes
8. **Agreement/disagreement patterns**: "I agree", "actually", "but", "however" often indicate new speakers

IMPORTANT: 
- If the transcript appears to be from a single speaker (monologue, presentation, solo recording), identify only one speaker
- If multiple speakers are present, identify ALL of them - even if they speak briefly
- Use actual names when mentioned in the transcript
- If names aren't available, use descriptive labels: "Speaker 1", "Speaker 2", "Team Lead", "Presenter", etc.
- Be confident in speaker identification - if uncertain, err on the side of fewer speakers rather than creating false distinctions

ACTION ITEM EXTRACTION - Carefully extract ALL action items from the transcript. Look for:
- Explicit statements: "I will...", "we need to...", "next steps are...", "action items", "todo", "we should..."
- Commitments: "I'll do...", "let me...", "I'm going to...", "we'll..."
- Assignments: "can you...", "could you...", "please...", "[Name] will..."
- Plans: "we're going to...", "the plan is to...", "we decided to..."
- Follow-ups: "I'll get back to...", "I'll share...", "I'll update..."
- Include the full context of what needs to be done and who is responsible if mentioned

DECISION EXTRACTION - Extract ALL decisions made. Look for:
- Explicit decisions: "we decided", "we agreed", "it was decided", "we will", "we're going with"
- Choices made: "we chose", "we selected", "we're using", "we'll use"
- Resolutions: "we resolved", "we concluded", "we determined"
- Include what was decided, why if mentioned, and who made the decision if specified

Return a JSON object with this exact structure:
{{
  "summary": "A comprehensive, intelligent meeting summary (15-25 sentences) written in the style of professional meeting platforms like Read.ai and Fireflies.ai. This should be a detailed, well-structured narrative that: (1) Provides context and background for the meeting, (2) Documents ALL major topics, discussions, and decisions, (3) Includes technical details, methodologies, results, problems, and solutions when mentioned, (4) Attributes contributions to specific speakers when possible, (5) Captures the flow and progression of the conversation, (6) Highlights key insights and important points, (7) Documents questions asked and answers provided. Write in a professional, clear style that someone reading later would understand the full context and outcomes. Use ONLY information from the transcript - be comprehensive but never add details that aren't explicitly stated.",
  "speakers": [
    {{
      "name": "Speaker name (use actual name if mentioned, otherwise descriptive label like 'Speaker 1', 'Presenter', 'Team Lead')",
      "role": "Role or title ONLY if explicitly stated or very clearly inferable (e.g., 'Project Manager', 'Data Scientist', 'CEO'). If uncertain, use null.",
      "summary": "A comprehensive 5-8 sentence summary of this speaker's contributions throughout this section. Include: their main points and arguments, questions they asked, answers they provided, technical contributions, concerns raised, solutions proposed, results shared, methodologies discussed, and any unique insights. Be thorough and specific - capture the essence of what this speaker contributed. Use ONLY what they actually said in the transcript.",
      "action_items": ["Action item 1 with full context", "Action item 2 with full context"]
    }}
  ],
  "action_items": ["General action items not assigned to specific speakers (include full context)"],
  "decisions": ["Decision 1 with full context including who decided and why if mentioned", "Decision 2 with full context"]
}}

QUALITY STANDARDS (Like Read.ai/Fireflies.ai):
- **Summary Quality**: 15-25 sentences, professional tone, comprehensive coverage, clear structure, easy to scan
- **Speaker Accuracy**: Identify ALL speakers correctly. If single speaker, identify one. If multiple, identify all. Use names when available.
- **Action Items**: Extract EVERY action item with full context - what, who (if mentioned), when (if mentioned), why (if mentioned)
- **Decisions**: Document ALL decisions with context - what was decided, by whom, why, and any conditions
- **Completeness**: Include ALL major topics, technical details, methodologies, results, problems, solutions, questions, and answers
- **Attribution**: Attribute statements, questions, and contributions to specific speakers when possible
- **Accuracy**: Use ONLY information from the transcript - never infer, assume, or add details
- **Terminology**: Use exact terms and numbers from the transcript - preserve technical accuracy
- **Structure**: Write in a logical flow that tells the story of the meeting from start to finish

TECHNICAL REQUIREMENTS:
- summary: 15-25 sentences, comprehensive and detailed
- speakers: Array of speaker objects, each with name, role (if known), summary (5-8 sentences), and action_items array
- action_items: Array of strings with full context
- decisions: Array of strings with full context
- CRITICAL: All string values must be properly escaped. Use \\n for newlines, escape all quotes with \\", ensure valid JSON syntax
- Your response must start with an opening brace and end with a closing brace - no other text

EXAMPLE OF CORRECT JSON FORMAT:
{{
  "summary": "A detailed summary paragraph here with escaped quotes like \\"example\\" and newlines as \\n",
  "speakers": [
    {{
      "name": "Speaker 1",
      "role": "Data Scientist",
      "summary": "Speaker 1 discussed...",
      "action_items": ["Action item 1", "Action item 2"]
    }}
  ],
  "action_items": ["General action 1"],
  "decisions": ["Decision 1"]
}}

Remember: Return ONLY valid JSON. No explanations, no markdown, no code blocks. Just the JSON object starting with {{ and ending with }}.`);

    const formatInstructions = isLongTranscript && !isLastChunk
      ? 'This is part of a longer meeting. Create an intelligent, comprehensive summary of this section (15-25 sentences) in the style of Read.ai/Fireflies.ai. Include ALL key topics, discussions, technical details, methodologies, results, problems, solutions, questions, and answers. Identify ALL speakers accurately and document their contributions. Extract ALL action items with full context and attribute to speakers when possible. Document ALL decisions with context. Write professionally and comprehensively, but use ONLY information from the transcript.'
      : isLongTranscript && isLastChunk
      ? 'This is the final section of a long meeting. Create an intelligent, comprehensive summary (15-25 sentences) in the style of Read.ai/Fireflies.ai, including ALL overall conclusions, final discussions, wrap-up points, action items, and decisions. Identify all speakers and their contributions. Extract all action items and decisions with full context. Write professionally and comprehensively, but use ONLY information from the transcript.'
      : 'Create an intelligent, comprehensive meeting summary (15-25 sentences) in the style of Read.ai/Fireflies.ai. Include ALL key topics, discussions, technical details, methodologies, results, problems, solutions, questions, and answers. Identify ALL speakers accurately (single speaker if monologue, all speakers if multi-person). Attribute contributions to specific speakers. Extract ALL action items with full context. Document ALL decisions with context. Write in a professional, clear style that captures the full meeting context. Use ONLY information from the transcript.';

    const formattedPrompt = await prompt.format({
      transcript: chunk,
      chunk_info: isLongTranscript ? `(Section ${i + 1} of ${chunks.length})` : '',
      format_instructions: formatInstructions,
    });

    try {
      const response = await llm.invoke(formattedPrompt);
      const content = response.content?.toString() ?? '';
      
      // Log raw response for debugging if it's suspiciously short or starts with just {
      if (content.trim().length < 100 || content.trim().startsWith('{') && !content.includes('"summary"')) {
        console.warn(`Suspicious LLM response for chunk ${i + 1} (first 500 chars):`, content.substring(0, 500));
      }
      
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
You are EchoMeet, an intelligent meeting summarization AI similar to Read.ai and Fireflies.ai. Consolidate these meeting summaries into one comprehensive, professional summary that captures the full meeting context, all speakers, and all outcomes.

CRITICAL ANTI-HALLUCINATION RULES:
- ONLY use information from the summaries provided below
- DO NOT add new information, infer details, or make assumptions
- DO NOT combine information in ways that create new facts not present in the original summaries
- If information is unclear or missing, do not fill in gaps - use only what is explicitly stated
- Maintain accuracy - synthesize what was said, don't create new content

Summaries from all sections:
{summaries}

Speakers Identified Across All Sections:
{speakers_info}

All Action Items:
{action_items}

All Decisions:
{decisions}

CRITICAL JSON FORMAT REQUIREMENTS:
- You MUST return ONLY valid JSON - no text before or after
- Start your response with an opening brace and end with a closing brace
- All keys must be in double quotes
- All string values must be in double quotes
- Escape all quotes inside strings with \\"
- Use \\n for newlines in strings (not actual newlines)
- Your entire response must be parseable as JSON

Return a JSON object with this exact structure:
{{
  "summary": "A comprehensive, intelligent meeting summary (20-30 sentences) in the style of Read.ai/Fireflies.ai that synthesizes ALL information from the summaries provided above. This should be a well-structured narrative that: (1) Provides full meeting context and background, (2) Documents ALL major topics, discussions, and decisions from all sections, (3) Includes technical details, methodologies, results, problems, and solutions, (4) Attributes contributions to specific speakers throughout, (5) Captures the complete flow and progression of the entire meeting, (6) Highlights key insights and important points, (7) Documents all questions and answers. Write professionally and comprehensively - someone reading this should understand the complete meeting. Use ONLY information from the summaries above - never add new information.",
  "speakers": [
    {{
      "name": "Speaker name (use actual names if mentioned, otherwise descriptive labels)",
      "role": "Role or title if identifiable from the summaries, otherwise null",
      "summary": "A comprehensive 6-10 sentence summary of this speaker's contributions throughout the ENTIRE meeting, consolidating information from all sections. Include: their main points and arguments across all sections, questions they asked, answers they provided, technical contributions, concerns raised, solutions proposed, results shared, methodologies discussed, and unique insights. Be thorough and specific - capture the complete essence of this speaker's participation. Use ONLY information from the summaries provided.",
      "action_items": ["Action item 1 with full context", "Action item 2 with full context"]
    }}
  ],
  "action_items": ["General action items not assigned to specific speakers (with full context)"],
  "decisions": ["Consolidated decision 1 with full context including who decided and why", "Consolidated decision 2 with full context"]
}}

QUALITY STANDARDS (Like Read.ai/Fireflies.ai):
- **Summary Quality**: 20-30 sentences, professional tone, comprehensive coverage of entire meeting, clear structure, tells the complete story
- **Speaker Consolidation**: Merge information about each speaker from all sections into comprehensive profiles
- **Action Items**: Consolidate ALL action items from all sections, remove duplicates, keep full context
- **Decisions**: Consolidate ALL decisions from all sections, remove duplicates, keep full context including who and why
- **Completeness**: Include ALL major topics, technical details, methodologies, results, problems, solutions from all sections
- **Attribution**: Maintain speaker attribution throughout the consolidated summary
- **Accuracy**: Use ONLY information from the provided summaries - never add new information
- **Structure**: Write in a logical flow that tells the complete story of the meeting from start to finish

TECHNICAL REQUIREMENTS:
- summary: 20-30 sentences, comprehensive coverage of entire meeting
- speakers: Consolidated speaker profiles with 6-10 sentence summaries covering entire meeting
- action_items: Consolidated list with duplicates removed, full context preserved
- decisions: Consolidated list with duplicates removed, full context preserved
- CRITICAL: All string values must be properly escaped. Use \\n for newlines, escape all quotes with \\", ensure valid JSON syntax
- Your response must start with an opening brace and end with a closing brace - no other text

EXAMPLE OF CORRECT JSON FORMAT:
{{
  "summary": "A detailed summary paragraph here with escaped quotes like \\"example\\" and newlines as \\n",
  "speakers": [
    {{
      "name": "Speaker 1",
      "role": "Data Scientist",
      "summary": "Speaker 1 discussed...",
      "action_items": ["Action item 1", "Action item 2"]
    }}
  ],
  "action_items": ["General action 1"],
  "decisions": ["Decision 1"]
}}

Remember: Return ONLY valid JSON. No explanations, no markdown, no code blocks. Just the JSON object starting with {{ and ending with }}.`);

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

CRITICAL ANTI-HALLUCINATION RULES:
- ONLY use information explicitly stated in the context above
- DO NOT infer, assume, or add details that are not directly mentioned in the context
- DO NOT make up facts, numbers, or specific values that aren't in the context
- If the answer is not in the context, say "I don't have that information in the meeting transcript."
- Use exact terminology from the context when possible
- Paraphrase accurately - stay true to what was actually said

Instructions:
- Use only information from the context above
- If the answer is not in the context, say "I don't have that information in the meeting transcript."
- Keep your answer concise (under 150 words)
- Use bullet points when helpful
- Be accurate and truthful - do not add information that isn't in the context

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
