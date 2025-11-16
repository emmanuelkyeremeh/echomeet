import { spawn } from 'node:child_process';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { ensureDirSync } from '../shared/fs.js';

const ffmpegBinary = process.env.FFMPEG_PATH || 'ffmpeg';

export const extractAudio = ({ inputPath, outputDir, format = 'wav' }) => {
  return new Promise((resolve, reject) => {
    const targetDir = outputDir ?? path.join(process.cwd(), 'tmp');
    ensureDirSync(targetDir);
    const outputFile = path.join(targetDir, `${randomUUID()}.${format}`);

    const args = ['-i', inputPath, '-vn', '-acodec', 'pcm_s16le', '-ar', '16000', '-ac', '1', '-y', outputFile];
    const ffmpegProcess = spawn(ffmpegBinary, args);

    // FFmpeg writes all output to stderr, including normal progress
    // We'll suppress it unless there's an actual error
    let stderrOutput = '';

    ffmpegProcess.stderr.on('data', (data) => {
      const text = data.toString();
      stderrOutput += text;
      // Only log actual errors, not warnings about incomplete files (common with WebM chunks)
      const lowerText = text.toLowerCase();
      if ((lowerText.includes('error') || lowerText.includes('failed')) && 
          !lowerText.includes('invalid data') && 
          !lowerText.includes('end of file')) {
        console.warn('[FFmpeg]', text.trim());
      }
    });

    ffmpegProcess.on('close', async (code) => {
      // Check if output file exists - FFmpeg can exit with non-zero codes
      // even when conversion succeeds (warnings, etc.)
      try {
        await fs.access(outputFile);
        // File exists, conversion succeeded
        resolve({ outputFile });
      } catch (error) {
        // File doesn't exist, conversion failed
        reject(new Error(
          `FFmpeg failed to create output file: ${outputFile}\n` +
          `Exit code: ${code}\n` +
          `Stderr: ${stderrOutput || '(no output)'}`
        ));
      }
    });

    ffmpegProcess.on('error', (err) => {
      reject(new Error(`Failed to spawn FFmpeg: ${err.message}\nBinary: ${ffmpegBinary}`));
    });
  });
};
