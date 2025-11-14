import { app, BrowserWindow, ipcMain, nativeTheme, dialog } from 'electron';
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db } from '../db/index.js';
import { ensureDirSync, resolveUserDataPath } from '../shared/fs.js';
import { processRecording, transcribeSnippet } from './pipeline/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isDev = !app.isPackaged;

const createWindow = () => {
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1100,
    minHeight: 720,
    title: 'EchoMeet',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#09090B' : '#FFFFFF',
    webPreferences: {
      preload: path.resolve(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    const rendererPath = path.join(app.getAppPath(), 'dist', 'index.html');
    mainWindow.loadFile(rendererPath);
  }
};

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

ipcMain.handle('db:list-meetings', () => db.listMeetings());
ipcMain.handle('db:get-meeting', (_event, id) => db.getMeeting(id));
ipcMain.handle('db:save-meeting', (_event, meeting) => db.saveMeeting(meeting));
ipcMain.handle('db:delete-meeting', async (_event, id) => {
  // Get meeting to find its directory
  const meeting = db.getMeeting(id);
  if (!meeting) return false;
  
  // Delete from database
  db.deleteMeeting(id);
  
  // Delete meeting folder and files
  const meetingDir = resolveUserDataPath('meetings', id);
  try {
    await fs.rm(meetingDir, { recursive: true, force: true });
  } catch (error) {
    console.error('Failed to delete meeting directory:', error);
  }
  
  return true;
});

ipcMain.handle('dialog:show-open-file', async (event, options = {}) => {
  const mainWindow = BrowserWindow.fromWebContents(event.sender);
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Select a meeting recording',
    filters: [
      { name: 'Audio/Video Files', extensions: ['mp4', 'webm', 'wav', 'm4a'] },
      { name: 'All Files', extensions: ['*'] },
    ],
    properties: ['openFile'],
    ...options,
  });
  return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle('pipeline:process-recording', async (event, payload) => {
  return processRecording(payload, {
    onProgress: (progress) => {
      if (!progress) return;
      event.sender?.send('transcription:progress', progress);
    },
  });
});

ipcMain.handle('pipeline:process-buffer', async (event, payload) => {
  const { buffer, extension = 'webm', language = 'en', title } = payload ?? {};
  if (!buffer) {
    throw new Error('buffer is required to process live capture audio.');
  }

  const meetingId = randomUUID();
  const tempDir = resolveUserDataPath('live-captures');
  ensureDirSync(tempDir);
  const sanitizedExtension = String(extension).replace(/^\./, '') || 'webm';
  const tempFilePath = path.join(tempDir, `${meetingId}.${sanitizedExtension}`);

  const nodeBuffer = Buffer.from(buffer);
  await fs.writeFile(tempFilePath, nodeBuffer);

  return processRecording(
    {
      inputPath: tempFilePath,
      language,
      title,
      source: 'live-capture',
      meetingId,
    },
    {
      onProgress: (progress) => {
        if (!progress) return;
        event.sender?.send('transcription:progress', progress);
      },
    }
  );
});

ipcMain.handle('pipeline:transcribe-snippet', async (_event, payload) => {
  const { buffer, extension = 'webm', language = 'en' } = payload ?? {};
  if (!buffer) {
    throw new Error('buffer is required to transcribe snippet audio.');
  }

  return transcribeSnippet({
    buffer,
    extension,
    language,
  });
});
