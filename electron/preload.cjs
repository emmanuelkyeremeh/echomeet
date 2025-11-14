const { contextBridge, ipcRenderer } = require('electron');

const exposeIpc = (channel) => {
  return async (payload) => ipcRenderer.invoke(channel, payload);
};

contextBridge.exposeInMainWorld('electronAPI', {
  listMeetings: () => ipcRenderer.invoke('db:list-meetings'),
  getMeeting: (id) => ipcRenderer.invoke('db:get-meeting', id),
  saveMeeting: (meeting) => ipcRenderer.invoke('db:save-meeting', meeting),
  deleteMeeting: (id) => ipcRenderer.invoke('db:delete-meeting', id),
  processRecording: (payload) => ipcRenderer.invoke('pipeline:process-recording', payload),
  processRecordingBuffer: async ({ arrayBuffer, extension, language, title }) => {
    if (!arrayBuffer) {
      throw new Error('arrayBuffer is required when processing buffered audio.');
    }
    const buffer = Buffer.from(arrayBuffer);
    return ipcRenderer.invoke('pipeline:process-buffer', {
      buffer,
      extension,
      language,
      title,
    });
  },
  transcribeSnippet: async ({ arrayBuffer, extension, language }) => {
    if (!arrayBuffer) {
      throw new Error('arrayBuffer is required when transcribing audio snippet.');
    }
    const buffer = Buffer.from(arrayBuffer);
    return ipcRenderer.invoke('pipeline:transcribe-snippet', {
      buffer,
      extension,
      language,
    });
  },
  onTranscriptionProgress: (callback) => {
    if (typeof callback !== 'function') return () => undefined;
    const listener = (_event, progress) => callback(progress);
    ipcRenderer.on('transcription:progress', listener);
    return () => {
      ipcRenderer.removeListener('transcription:progress', listener);
    };
  },
  showOpenFileDialog: (options) => ipcRenderer.invoke('dialog:show-open-file', options),
});

