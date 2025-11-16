import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { ensureDirSync } from '../../shared/fs.js';

const DEFAULT_THREADS = Math.max(os.cpus().length - 1, 1);

const resolveBinary = () => {
  const configured = process.env.WHISPER_CPP_BIN;
  if (configured?.trim()) {
    return configured.trim();
  }
  // Try common binary names in order of preference
  const possibleBinaries = ['whisper-cli', 'whisper-cpp', 'main', 'whisper'];
  for (const bin of possibleBinaries) {
    try {
      execSync(`which ${bin}`, { stdio: 'ignore' });
      return bin;
    } catch {
      // Binary not found, try next
    }
  }
  // Fallback to whisper-cli (Homebrew default)
  return 'whisper-cli';
};

const resolveModelPath = () => {
  const configured = process.env.WHISPER_CPP_MODEL;
  if (!configured?.trim()) {
    throw new Error(
      'Whisper.cpp model path missing.\n\n' +
      'Please set the WHISPER_CPP_MODEL environment variable to point to your Whisper.cpp model file.\n\n' +
      'Example:\n' +
      '  export WHISPER_CPP_MODEL=/path/to/ggml-base.en.bin\n\n' +
      'You can download models from: https://huggingface.co/ggerganov/whisper.cpp\n' +
      'Common models: ggml-tiny.en.bin, ggml-base.en.bin, ggml-small.en.bin, ggml-medium.en.bin\n\n' +
      'Also ensure WHISPER_CPP_BIN points to your whisper.cpp binary (or add it to PATH).'
    );
  }
  return configured.trim();
};

const parseSegmentsFromJson = async (jsonPath) => {
  try {
    const buffer = await fs.readFile(jsonPath, 'utf8');
    const payload = JSON.parse(buffer);
    if (!payload?.segments) return { segments: [], duration: null };
    const segments = payload.segments.map((segment) => ({
      id: segment?.id ?? randomUUID(),
      text: segment?.text?.trim?.() ?? '',
      start: segment?.start ?? 0,
      end: segment?.end ?? segment?.start ?? 0,
    }));
    const duration = segments.length ? Math.round(segments[segments.length - 1].end) : null;
    return { segments, duration };
  } catch (error) {
    console.warn('Failed to parse Whisper JSON output', error);
    return { segments: [], duration: null };
  }
};

export const transcribeWithWhisper = async ({
  audioPath,
  language = 'en',
  outputDir,
  onProgress,
  whisperOptions = {},
}) => {
  if (!audioPath) {
    throw new Error('audioPath is required for Whisper transcription.');
  }

  const binary = resolveBinary();
  const modelPath = resolveModelPath();

  const workDir = outputDir ?? path.join(path.dirname(audioPath), 'whisper');
  ensureDirSync(workDir);

  const prefix = path.join(workDir, `whisper-${randomUUID()}`);
  const txtPath = `${prefix}.txt`;
  const jsonPath = `${prefix}.json`;

  const args = [
    '-m',
    modelPath,
    '-f',
    audioPath,
    '-l',
    language,
    '-otxt',
    '-oj',
    '-of',
    prefix,
  ];

  if (whisperOptions?.threads) {
    args.push('-t', String(whisperOptions.threads));
  } else {
    args.push('-t', String(DEFAULT_THREADS));
  }

  if (whisperOptions?.beamSize) {
    args.push('-bs', String(whisperOptions.beamSize));
  }

  onProgress?.({
    stage: 'transcribe',
    percent: 65,
    message: 'Running Whisper.cpp locally...',
  });

  let stderrOutput = '';

  await new Promise((resolve, reject) => {
    const child = spawn(binary, args, {
      cwd: path.dirname(modelPath),
    });

    child.stdout.on('data', (chunk) => {
      const text = chunk.toString();
      if (text.trim()) {
        onProgress?.({
          stage: 'transcribe',
          message: text.trim(),
        });
      }
    });

    child.stderr.on('data', (chunk) => {
      const text = chunk.toString();
      stderrOutput += text;
      if (text.trim()) {
        onProgress?.({
          stage: 'transcribe',
          message: text.trim(),
        });
      }
    });

    child.on('error', (error) => {
      reject(new Error(`Failed to spawn Whisper.cpp: ${error.message}\nBinary: ${binary}\nArgs: ${args.join(' ')}`));
    });

    child.on('close', async (code) => {
      if (code === 0) {
        // Verify output file exists before proceeding
        try {
          await fs.access(txtPath);
          resolve();
        } catch (error) {
          reject(new Error(
            `Whisper.cpp completed but output file not found: ${txtPath}\n` +
            `Stderr: ${stderrOutput || '(no stderr output)'}\n` +
            `This usually means Whisper.cpp failed silently. Check your audio file format and Whisper.cpp installation.`
          ));
        }
      } else {
        reject(new Error(
          `Whisper.cpp exited with code ${code}\n` +
          `Stderr: ${stderrOutput || '(no stderr output)'}\n` +
          `Binary: ${binary}\n` +
          `Audio file: ${audioPath}\n` +
          `Model: ${modelPath}`
        ));
      }
    });
  });

  const transcript = await fs.readFile(txtPath, 'utf8');
  const { segments, duration } = await parseSegmentsFromJson(jsonPath);

  onProgress?.({
    stage: 'transcribe',
    percent: 90,
    message: 'Transcription complete.',
  });

  return {
    transcript,
    segments,
    duration,
    model: path.basename(modelPath),
    artifacts: {
      txtPath,
      jsonPath,
    },
  };
};


