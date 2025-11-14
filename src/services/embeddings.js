import { createStore, del, entries, get, keys, set } from 'idb-keyval';

// Lazy load transformers to avoid ONNX Runtime Web initialization issues at module load time
let transformersModule = null;
const loadTransformers = async () => {
  if (!transformersModule) {
    try {
      transformersModule = await import('@xenova/transformers');
      const { env } = transformersModule;
      env.allowLocalModels = false;
      env.allowRemoteModels = true;
      if (env.backends?.onnx?.wasm) {
        env.backends.onnx.wasm.proxy = false;
      }
    } catch (error) {
      console.error('Failed to load @xenova/transformers:', error);
      throw error;
    }
  }
  return transformersModule;
};

const EMBEDDING_MODEL =
  import.meta.env.VITE_EMBEDDING_MODEL ?? 'Xenova/all-MiniLM-L6-v2';

const store = createStore('echomeet', 'embeddings');

let embedderPromise;

const loadEmbedder = async () => {
  if (!embedderPromise) {
    try {
      const { pipeline } = await loadTransformers();
      embedderPromise = pipeline('feature-extraction', EMBEDDING_MODEL, {
        quantized: true,
      });
    } catch (error) {
      console.error('Failed to load embedding model:', error);
      throw error;
    }
  }
  return embedderPromise;
};

export const generateEmbedding = async (text) => {
  if (!text?.trim()) {
    return [];
  }
  const embedder = await loadEmbedder();
  const output = await embedder(text, { pooling: 'mean', normalize: true });
  return Array.from(output.data);
};

const cosineSimilarity = (a, b) => {
  if (!a?.length || !b?.length) return 0;
  const minLength = Math.min(a.length, b.length);
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < minLength; i += 1) {
    const valueA = a[i];
    const valueB = b[i];
    dot += valueA * valueB;
    magA += valueA * valueA;
    magB += valueB * valueB;
  }
  return dot / (Math.sqrt(magA) * Math.sqrt(magB) || 1);
};

const chunkTranscript = (transcript, { chunkSize = 900, overlap = 150 } = {}) => {
  if (!transcript?.trim()) return [];
  const sentences = transcript
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean);

  const chunks = [];
  let current = '';

  sentences.forEach((sentence) => {
    if ((current + ' ' + sentence).trim().length > chunkSize && current) {
      chunks.push(current.trim());
      const overlapText = current.slice(Math.max(0, current.length - overlap));
      current = `${overlapText} ${sentence}`.trim();
    } else {
      current = `${current} ${sentence}`.trim();
    }
  });

  if (current) {
    chunks.push(current.trim());
  }

  return chunks.map((text, index) => ({
    index,
    text,
  }));
};

export const indexMeetingEmbeddings = async ({
  meetingId,
  summary,
  actionItems = [],
  decisions = [],
  transcript,
}) => {
  if (!meetingId) {
    throw new Error('meetingId is required to index embeddings.');
  }

  const aggregated = [summary, actionItems.join(' '), decisions.join(' ')]
    .filter(Boolean)
    .join('\n\n');

  const summaryEmbedding = await generateEmbedding(aggregated);
  await set(
    `meeting:${meetingId}:summary`,
    {
      embedding: summaryEmbedding,
      summary,
      actionItems,
      decisions,
    },
    store
  );

  if (transcript) {
    const chunks = chunkTranscript(transcript);
    const chunkEmbeddings = [];
    // eslint-disable-next-line no-restricted-syntax
    for (const chunk of chunks) {
      // eslint-disable-next-line no-await-in-loop
      const embedding = await generateEmbedding(chunk.text);
      chunkEmbeddings.push({ ...chunk, embedding });
      // eslint-disable-next-line no-await-in-loop
      await set(
        `meeting:${meetingId}:chunk:${chunk.index}`,
        {
          text: chunk.text,
          embedding,
        },
        store
      );
    }
    await set(
      `meeting:${meetingId}:chunks`,
      chunkEmbeddings.map((chunk) => chunk.index),
      store
    );
  }
};

export const removeMeetingEmbeddings = async (meetingId) => {
  await del(`meeting:${meetingId}:summary`, store);
  const chunkIndexes = (await get(`meeting:${meetingId}:chunks`, store)) ?? [];
  await del(`meeting:${meetingId}:chunks`, store);
  await Promise.all(
    chunkIndexes.map((index) => del(`meeting:${meetingId}:chunk:${index}`, store))
  );
};

export const semanticSearchMeetings = async ({ query, limit = 10 } = {}) => {
  if (!query?.trim()) return [];

  const embedding = await generateEmbedding(query);
  const allEntries = await entries(store);

  const summaryEntries = allEntries.filter(([key]) =>
    String(key).endsWith(':summary')
  );

  const scored = summaryEntries.map(([key, value]) => ({
    meetingId: String(key).split(':')[1],
    similarity: cosineSimilarity(embedding, value.embedding),
    summary: value.summary,
    actionItems: value.actionItems,
    decisions: value.decisions,
  }));

  return scored
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, limit);
};

export const retrieveMeetingContext = async (meetingId, query, { topK = 4 } = {}) => {
  const chunkIndexes = (await get(`meeting:${meetingId}:chunks`, store)) ?? [];
  if (!chunkIndexes.length) return [];

  const chunks = await Promise.all(
    chunkIndexes.map(async (index) => {
      const value = await get(`meeting:${meetingId}:chunk:${index}`, store);
      return { index, ...value };
    })
  );

  if (!query) {
    return chunks.slice(0, topK).map((chunk) => chunk.text);
  }

  const queryEmbedding = await generateEmbedding(query);
  const scored = chunks
    .map((chunk) => ({
      index: chunk.index,
      text: chunk.text,
      similarity: cosineSimilarity(queryEmbedding, chunk.embedding),
    }))
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, topK);

  return scored.map((item) => item.text);
};

export const listIndexedMeetingIds = async () => {
  const allKeys = await keys(store);
  const meetingIds = new Set();
  allKeys.forEach((key) => {
    const parts = String(key).split(':');
    if (parts[0] === 'meeting' && parts[1]) {
      meetingIds.add(parts[1]);
    }
  });
  return Array.from(meetingIds);
};


