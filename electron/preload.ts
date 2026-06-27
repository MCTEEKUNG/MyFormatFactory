import { contextBridge } from 'electron';

// Expose safe platform info to the renderer (no Node.js access)
contextBridge.exposeInMainWorld('electron', {
  platform: process.platform as 'win32' | 'darwin' | 'linux',
  isElectron: true,
});
