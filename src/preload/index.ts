import { contextBridge, ipcRenderer } from 'electron';

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('api', {
  // Renderer to Main (one-way)
  sendAudioChunk: (chunk: ArrayBuffer) => {
    ipcRenderer.send('audio-chunk', chunk);
  },

  // Renderer to Main (two-way)
  generateNotes: (fullTranscript: string): Promise<string> => {
    return ipcRenderer.invoke('generate-notes', fullTranscript);
  },
  saveSession: (sessionData: any): Promise<boolean> => {
      return ipcRenderer.invoke('save-session', sessionData);
  },
  loadSession: (sessionId: string): Promise<any> => {
      return ipcRenderer.invoke('load-session', sessionId);
  },

  // Main to Renderer (listening)
  onTranscriptUpdate: (callback: (transcriptSegment: string) => void) => {
    const handler = (event: Electron.IpcRendererEvent, transcriptSegment: string) => callback(transcriptSegment);
    ipcRenderer.on('transcript-update', handler);
    // Return a cleanup function
    return () => {
        ipcRenderer.removeListener('transcript-update', handler);
    };
  },
  // Example removal function if needed elsewhere
  removeAllTranscriptListeners: () => {
      ipcRenderer.removeAllListeners('transcript-update');
  }
});

console.log('Preload script loaded.'); // Verify preload is running 