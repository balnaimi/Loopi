import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { LoopiApi, LoadedLocale } from '../shared/types';

const api: LoopiApi = {
  openAudioDialog: (args) => ipcRenderer.invoke('dialog:open-audio', args),
  openProjectDialog: (args) => ipcRenderer.invoke('dialog:open-project', args),
  chooseDirectory: (args) => ipcRenderer.invoke('dialog:choose-directory', args),
  showSaveDialog: (args) => ipcRenderer.invoke('dialog:save', args),
  readFile: (path) => ipcRenderer.invoke('file:read', path),
  readTextFile: (path) => ipcRenderer.invoke('file:read-text', path),
  writeFile: (path, data) => ipcRenderer.invoke('file:write', path, data),
  fileExists: (path) => ipcRenderer.invoke('file:exists', path),
  showItemInFolder: (path) => ipcRenderer.invoke('file:show-in-folder', path),
  loadLocales: () => ipcRenderer.invoke('i18n:load') as Promise<LoadedLocale[]>,
  listDemoProjects: () => ipcRenderer.invoke('app:list-demos'),
  onCloseRequested: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('app:close-requested', listener);
    return () => ipcRenderer.removeListener('app:close-requested', listener);
  },
  confirmClose: () => {
    ipcRenderer.send('app:confirm-close');
  },
  getPathForFile: (file) => webUtils.getPathForFile(file),
  getVersion: () => ipcRenderer.invoke('app:get-version'),
};

contextBridge.exposeInMainWorld('loopi', api);
