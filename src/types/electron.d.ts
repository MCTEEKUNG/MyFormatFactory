interface Window {
  electron?: {
    platform: 'win32' | 'darwin' | 'linux';
    isElectron: true;
  };
}
