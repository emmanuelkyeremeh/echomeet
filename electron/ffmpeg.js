import { spawn } from 'node:child_process';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { ensureDirSync } from '../shared/fs.js';

const ffmpegBinary = process.env.FFMPEG_PATH || 'ffmpeg';

export const extractAudio = ({ inputPath, outputDir, format = 'wav' }) => {
  return new Promise((resolve, reject) => {
    const targetDir = outputDir ?? path.join(process.cwd(), 'tmp');
    ensureDirSync(targetDir);
    const outputFile = path.join(targetDir, `${randomUUID()}.${format}`);

    const args = ['-i', inputPath, '-vn', '-acodec', 'pcm_s16le', '-ar', '16000', '-ac', '1', outputFile];
    const ffmpegProcess = spawn(ffmpegBinary, args);

    ffmpegProcess.stderr.on('data', (data) => {
      process.stdout.write(data);
    });

    ffmpegProcess.on('close', (code) => {
      if (code === 0) {
        resolve({ outputFile });
      } else {
        reject(new Error(`FFmpeg exited with code ${code}`));
      }
    });

    ffmpegProcess.on('error', (err) => {
      reject(err);
    });
  });
};
