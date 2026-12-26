import { app, BrowserWindow, dialog, ipcMain, Menu, screen, shell } from 'electron';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import {
  APP_NAME,
  PROJECT_FILE_EXTENSION,
  SUPPORTED_AUDIO_EXTENSIONS,
} from '../shared/constants';
import type {
  AudioOpenResult,
  DemoProjectSummary,
  DirectoryDialogArgs,
  FileDialogArgs,
  LoadedLocale,
  SaveDialogArgs,
  SinglePathResult,
} from '../shared/types';

const isDev = !app.isPackaged && Boolean(process.env.VITE_DEV_SERVER_URL);
const allowedAudioExtensions = new Set<string>(SUPPORTED_AUDIO_EXTENSIONS);
const allowedReadExtensions = new Set<string>([
  ...SUPPORTED_AUDIO_EXTENSIONS,
  PROJECT_FILE_EXTENSION,
  'wasm',
]);
const MAX_READ_BYTES = 1024 * 1024 * 1024;

let mainWindow: BrowserWindow | null = null;
let forceClose = false;
let rendererReady = false;

function localesDirectory(): string {
  const packagedLocales = path.join(process.resourcesPath, 'locales');
  if (app.isPackaged && existsSync(packagedLocales)) {
    return packagedLocales;
  }
  return path.join(app.getAppPath(), 'locales');
}

function demosDirectory(): string {
  const packagedDemos = path.join(process.resourcesPath, 'demos');
  if (app.isPackaged && existsSync(packagedDemos)) {
    return packagedDemos;
  }
  return path.join(app.getAppPath(), 'resources', 'demos');
}

async function listDemoProjects(): Promise<DemoProjectSummary[]> {
  const directory = demosDirectory();
  try {
    const raw = JSON.parse(
      await fs.readFile(path.join(directory, 'index.json'), 'utf8'),
    ) as { demos?: unknown };
    if (!Array.isArray(raw.demos)) return [];
    const demos: DemoProjectSummary[] = [];
    for (const item of raw.demos) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Record<string, unknown>;
      const file = typeof entry.file === 'string' ? path.basename(entry.file) : '';
      if (!file.endsWith(`.${PROJECT_FILE_EXTENSION}`)) continue;
      const filePath = path.join(directory, file);
      if (!existsSync(filePath)) continue;
      const timeSignature =
        entry.timeSignature === '3/4' || entry.timeSignature === '6/8'
          ? entry.timeSignature
          : '4/4';
      const number = (value: unknown, fallback: number): number =>
        typeof value === 'number' && Number.isFinite(value) ? value : fallback;
      const text = (value: unknown, fallback: string): string =>
        typeof value === 'string' && value.length > 0 ? value : fallback;
      demos.push({
        id: text(entry.id, file.slice(0, -`.${PROJECT_FILE_EXTENSION}`.length)),
        name: text(entry.name, 'Loopi demo'),
        path: filePath,
        bpm: number(entry.bpm, 120),
        timeSignature,
        swing: number(entry.swing, 0),
        sourceCount: Math.max(0, Math.round(number(entry.sourceCount, 0))),
        loopCount: Math.max(0, Math.round(number(entry.loopCount, 0))),
        clipCount: Math.max(0, Math.round(number(entry.clipCount, 0))),
        favoriteCount: Math.max(0, Math.round(number(entry.favoriteCount, 0))),
        descriptionKey: text(entry.descriptionKey, 'tour.demoFallbackDescription'),
      });
    }
    return demos;
  } catch {
    return [];
  }
}

function iconPath(): string {
  const packagedIcon = path.join(process.resourcesPath, 'icon.png');
  if (app.isPackaged && existsSync(packagedIcon)) {
    return packagedIcon;
  }
  return path.join(app.getAppPath(), 'build', 'icon.png');
}

function directoryOf(filePath: string): string {
  return path.dirname(filePath);
}

function serializeError(error: unknown): never {
  throw new Error(error instanceof Error ? error.message : String(error));
}

function validatePathInput(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.includes('\0')) {
    throw new Error('Invalid file path.');
  }
  return value;
}

function extensionOf(filePath: string): string {
  const extension = path.extname(filePath).slice(1).toLowerCase();
  return extension;
}

async function loadLocalesFromDisk(): Promise<LoadedLocale[]> {
  const directory = localesDirectory();
  let entries: string[];
  try {
    entries = await fs.readdir(directory);
  } catch {
    return [];
  }
  const locales: LoadedLocale[] = [];
  for (const entry of entries) {
    if (!entry.toLowerCase().endsWith('.json')) continue;
    try {
      const text = await fs.readFile(path.join(directory, entry), 'utf8');
      const messages = JSON.parse(text) as Record<string, unknown>;
      if (!messages || typeof messages !== 'object' || Array.isArray(messages)) continue;
      locales.push({ code: entry.slice(0, -5), messages });
    } catch {
      // A malformed translation file should never prevent the app from loading.
    }
  }
  locales.sort((a, b) => {
    if (a.code === 'en') return -1;
    if (b.code === 'en') return 1;
    return a.code.localeCompare(b.code);
  });
  return locales;
}

function createWindow(): void {
  const workArea = screen.getPrimaryDisplay().workAreaSize;
  const width = Math.min(1480, Math.max(1080, workArea.width - 80));
  const height = Math.min(960, Math.max(700, workArea.height - 80));
  const window = new BrowserWindow({
    width,
    height,
    minWidth: 1080,
    minHeight: 700,
    show: true,
    backgroundColor: '#0a0f14',
    title: APP_NAME,
    icon: iconPath(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  mainWindow = window;
  rendererReady = false;
  forceClose = false;

  window.webContents.on('render-process-gone', (_event, details) => {
    console.error('[loopi] renderer gone', details);
  });
  window.webContents.on('did-fail-load', (_event, code, description) => {
    console.error('[loopi] load failed', code, description);
  });

  window.webContents.on('did-finish-load', () => {
    rendererReady = true;
  });

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    if (url !== window.webContents.getURL()) {
      event.preventDefault();
    }
  });

  window.on('close', (event) => {
    if (forceClose || !rendererReady) {
      return;
    }
    event.preventDefault();
    window.webContents.send('app:close-requested');
  });

  window.on('closed', () => {
    if (mainWindow === window) {
      mainWindow = null;
    }
  });

  if (isDev) {
    void window.loadURL(process.env.VITE_DEV_SERVER_URL as string);
  } else {
    void window.loadFile(path.join(__dirname, '..', 'dist', 'renderer', 'index.html'));
  }
}

function registerIpc(): void {
  ipcMain.handle('dialog:open-audio', async (event, args: FileDialogArgs = {}): Promise<AudioOpenResult> => {
    const owner = BrowserWindow.fromWebContents(event.sender) ?? mainWindow ?? undefined;
    const options: Electron.OpenDialogOptions = {
      title: args.title,
      defaultPath: args.defaultDir,
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: args.filterName ?? 'Audio files',
          extensions: [...SUPPORTED_AUDIO_EXTENSIONS],
        },
      ],
    };
    const result = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) {
      return { paths: [], dir: null };
    }
    return {
      paths: result.filePaths,
      dir: directoryOf(result.filePaths[0] ?? ''),
    };
  });

  ipcMain.handle('dialog:open-project', async (event, args: FileDialogArgs = {}): Promise<SinglePathResult> => {
    const owner = BrowserWindow.fromWebContents(event.sender) ?? mainWindow ?? undefined;
    const options: Electron.OpenDialogOptions = {
      title: args.title,
      defaultPath: args.defaultDir,
      properties: ['openFile'],
      filters: [
        {
          name: args.filterName ?? 'Loopi project',
          extensions: [PROJECT_FILE_EXTENSION],
        },
      ],
    };
    const result = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) {
      return { path: null, dir: null };
    }
    const selected = result.filePaths[0] ?? null;
    return { path: selected, dir: selected ? directoryOf(selected) : null };
  });

  ipcMain.handle('dialog:save', async (event, args: SaveDialogArgs): Promise<SinglePathResult> => {
    const owner = BrowserWindow.fromWebContents(event.sender) ?? mainWindow ?? undefined;
    const baseDirectory =
      args.defaultDir ??
      (args.purpose === 'audio' ? app.getPath('music') : app.getPath('documents'));
    const options: Electron.SaveDialogOptions = {
      title: args.title,
      defaultPath: path.join(baseDirectory, args.defaultName),
      filters: [
        {
          name: args.filterName ?? 'Files',
          extensions: args.extensions,
        },
      ],
      properties: ['createDirectory', 'showOverwriteConfirmation'],
    };
    const result = owner
      ? await dialog.showSaveDialog(owner, options)
      : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) {
      return { path: null, dir: null };
    }
    return { path: result.filePath, dir: directoryOf(result.filePath) };
  });

  ipcMain.handle(
    'dialog:choose-directory',
    async (event, args: DirectoryDialogArgs = {}): Promise<SinglePathResult> => {
      const owner = BrowserWindow.fromWebContents(event.sender) ?? mainWindow ?? undefined;
      const options: Electron.OpenDialogOptions = {
        title: args.title,
        defaultPath: args.defaultDir,
        properties: ['openDirectory', 'createDirectory'],
      };
      const result = owner
        ? await dialog.showOpenDialog(owner, options)
        : await dialog.showOpenDialog(options);
      if (result.canceled || result.filePaths.length === 0) {
        return { path: null, dir: null };
      }
      const selected = result.filePaths[0] ?? null;
      return { path: selected, dir: selected };
    },
  );

  ipcMain.handle('file:read', async (_event, rawPath: unknown): Promise<Uint8Array> => {
    const filePath = validatePathInput(rawPath);
    if (!allowedReadExtensions.has(extensionOf(filePath))) {
      throw new Error('Unsupported file type.');
    }
    const info = await fs.stat(filePath).catch(() => serializeError(new Error('File not found.')));
    if (!info.isFile()) {
      throw new Error('The selected path is not a file.');
    }
    if (info.size > MAX_READ_BYTES) {
      throw new Error('The file is too large to open.');
    }
    const data = await fs.readFile(filePath);
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  });

  ipcMain.handle('file:read-text', async (_event, rawPath: unknown): Promise<string> => {
    const filePath = validatePathInput(rawPath);
    if (extensionOf(filePath) !== PROJECT_FILE_EXTENSION) {
      throw new Error('Unsupported project file type.');
    }
    return fs.readFile(filePath, 'utf8');
  });

  ipcMain.handle('file:exists', async (_event, rawPath: unknown): Promise<boolean> => {
    const filePath = validatePathInput(rawPath);
    try {
      await fs.access(filePath);
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle(
    'file:write',
    async (_event, rawPath: unknown, data: Uint8Array): Promise<SinglePathResult> => {
      const filePath = validatePathInput(rawPath);
      if (!(data instanceof Uint8Array)) {
        throw new Error('Invalid file data.');
      }
      await fs.writeFile(filePath, data);
      return { path: filePath, dir: directoryOf(filePath) };
    },
  );

  ipcMain.handle('file:show-in-folder', async (_event, rawPath: unknown): Promise<void> => {
    const filePath = validatePathInput(rawPath);
    if (existsSync(filePath)) {
      shell.showItemInFolder(filePath);
    }
  });

  ipcMain.handle('i18n:load', async (): Promise<LoadedLocale[]> => loadLocalesFromDisk());
  ipcMain.handle('app:list-demos', async (): Promise<DemoProjectSummary[]> => listDemoProjects());

  ipcMain.handle('app:get-version', async (): Promise<string> => app.getVersion());

  ipcMain.on('app:confirm-close', () => {
    forceClose = true;
    mainWindow?.close();
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

  app.whenReady().then(() => {
    app.setName(APP_NAME);
    Menu.setApplicationMenu(null);
    registerIpc();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    app.quit();
  });
}

// Re-exported for tests and tooling that import the main module as a library.
export { allowedAudioExtensions };
