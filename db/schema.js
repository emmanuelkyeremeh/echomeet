export const CREATE_MEETINGS_TABLE = `
  CREATE TABLE IF NOT EXISTS meetings (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    duration INTEGER,
    summary TEXT,
    action_items TEXT,
    decisions TEXT,
    transcript TEXT,
    transcription_model TEXT,
    summarization_model TEXT,
    audio_path TEXT,
    metadata TEXT
  )
`;

export const INSERT_MEETING = `
  INSERT OR REPLACE INTO meetings (
    id,
    title,
    created_at,
    duration,
    summary,
    action_items,
    decisions,
    transcript,
    transcription_model,
    summarization_model,
    audio_path,
    metadata
  ) VALUES (@id, @title, @created_at, @duration, @summary, @action_items, @decisions, @transcript, @transcription_model, @summarization_model, @audio_path, @metadata)
`;

export const SELECT_MEETING = `
  SELECT * FROM meetings WHERE id = ?
`;

export const SELECT_MEETINGS = `
  SELECT id, title, created_at, duration, summary, action_items, decisions FROM meetings ORDER BY created_at DESC
`;

export const DELETE_MEETING = `
  DELETE FROM meetings WHERE id = ?
`;
