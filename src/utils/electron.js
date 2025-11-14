const noop = async () => {
  throw new Error('Electron API is unavailable in this context.');
};

const defaultAPI = {
  listMeetings: async () => [],
  getMeeting: async () => null,
  saveMeeting: noop,
  deleteMeeting: noop,
  processRecording: noop,
  processRecordingBuffer: noop,
  transcribeSnippet: noop,
  onTranscriptionProgress: () => () => undefined,
  showOpenFileDialog: noop,
};

export const electronAPI = typeof window !== 'undefined' && window.electronAPI ? window.electronAPI : defaultAPI;
