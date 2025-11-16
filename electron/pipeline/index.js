import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { extractAudio } from '../ffmpeg.js';
import { transcribeWithWhisper } from './whisper.js';
import { ensureDirSync, resolveUserDataPath } from '../../shared/fs.js';

const normalizeTitle = (inputPath, explicitTitle) => {
  if (explicitTitle?.trim()) return explicitTitle.trim();
  if (!inputPath) return 'Untitled meeting';
  return path.basename(inputPath).replace(path.extname(inputPath), '').replace(/[_-]+/g, ' ').trim();
};

const persistTranscriptArtifacts = async (meetingDir, artifacts = {}) => {
  if (!artifacts?.txtPath) return null;

  const transcriptPath = path.join(meetingDir, 'transcript.txt');
  await fs.copyFile(artifacts.txtPath, transcriptPath);

  if (artifacts?.jsonPath) {
    const jsonTarget = path.join(meetingDir, 'transcript.json');
    await fs.copyFile(artifacts.jsonPath, jsonTarget);
  }

  return transcriptPath;
};

export const processRecording = async (
  { inputPath, language = 'en', title, source = 'upload', meetingId: explicitMeetingId },
  { onProgress } = {}
) => {
  if (!inputPath) {
    throw new Error('inputPath is required to process a recording.');
  }

  const meetingId = explicitMeetingId ?? randomUUID();
  const emitProgress = (progress) => {
    if (!progress) return;
    onProgress?.({
      meetingId,
      ...progress,
    });
  };

  const meetingDir = resolveUserDataPath('meetings', meetingId);
  const audioDir = path.join(meetingDir, 'audio');
  ensureDirSync(audioDir);

  emitProgress({
    stage: 'init',
    percent: 10,
    message: 'Preparing audio pipeline...',
  });

  const { outputFile } = await extractAudio({
    inputPath,
    outputDir: audioDir,
  });

  emitProgress({
    stage: 'transcribe',
    percent: 45,
    message: 'Audio extracted. Starting Whisper.cpp transcription...',
  });

  const transcription = await transcribeWithWhisper({
    audioPath: outputFile,
    language,
    outputDir: meetingDir,
    onProgress: emitProgress,
  });

  const persistedTranscriptPath = await persistTranscriptArtifacts(meetingDir, transcription.artifacts);
  const transcriptText = transcription.transcript.trim();

  emitProgress({
    stage: 'transcribe',
    percent: 95,
    message: 'Transcription ready. Finalising meeting record...',
  });

  const meetingRecord = {
    id: meetingId,
    title: normalizeTitle(inputPath, title),
    created_at: Date.now(),
    duration: transcription.duration ?? null,
    summary: '',
    action_items: '',
    decisions: '',
    transcript: transcriptText,
    transcription_model: transcription.model,
    summarization_model: null,
    audio_path: outputFile,
    metadata: {
      source,
      source_path: inputPath,
      transcript_path: persistedTranscriptPath,
      segments: transcription.segments,
    },
  };

  return meetingRecord;
};

export const transcribeSnippet = async ({ buffer, extension = 'webm', language = 'en' }) => {
  if (!buffer) {
    throw new Error('buffer is required to transcribe a snippet.');
  }

  const tempDir = resolveUserDataPath('snippets');
  ensureDirSync(tempDir);
  const sanitizedExtension = String(extension).replace(/^\./, '') || 'webm';
  const tempFile = path.join(tempDir, `${randomUUID()}.${sanitizedExtension}`);
  const nodeBuffer = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  await fs.writeFile(tempFile, nodeBuffer);

  let audioFile = tempFile;

  try {
    // Convert to WAV if needed (Whisper.cpp requires WAV format)
    if (sanitizedExtension !== 'wav') {
      const { outputFile } = await extractAudio({
        inputPath: tempFile,
        outputDir: tempDir,
        format: 'wav',
      });
      audioFile = outputFile;
    }

    const transcription = await transcribeWithWhisper({
      audioPath: audioFile,
      language,
      outputDir: tempDir,
    });

    if (transcription?.artifacts?.txtPath) {
      await fs.rm(transcription.artifacts.txtPath, { force: true });
    }
    if (transcription?.artifacts?.jsonPath) {
      await fs.rm(transcription.artifacts.jsonPath, { force: true });
    }

    return transcription.transcript.trim();
  } finally {
    // Clean up both original and converted files
    await fs.rm(tempFile, { force: true });
    if (audioFile !== tempFile) {
      await fs.rm(audioFile, { force: true }).catch(() => {
        // Ignore errors if file was already deleted
      });
    }
  }
};


