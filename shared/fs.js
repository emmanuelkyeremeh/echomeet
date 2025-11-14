import fs from 'node:fs';
import path from 'node:path';

export const ensureDirSync = (dir) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
};

export const resolveUserDataPath = (...segments) => {
  const baseDir = process.env.ECHOMEET_DATA_DIR || process.cwd();
  return path.join(baseDir, ...segments);
};
