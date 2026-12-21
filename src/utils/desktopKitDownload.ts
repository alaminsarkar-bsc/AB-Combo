// Pure TypeScript PKZIP (STORE) generator & Node.js Desktop (.exe) / Windows Launcher downloader

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let j = 0; j < 8; j++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipEntryInput {
  name: string;
  content: string | Uint8Array;
}

export function buildZipBlob(entries: ZipEntryInput[]): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes =
      typeof entry.content === 'string' ? encoder.encode(entry.content) : entry.content;
    const checksum = crc32(dataBytes);
    const size = dataBytes.length;

    // Local File Header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Signature
    lv.setUint16(4, 20, true); // Version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // Compression: STORE (0)
    lv.setUint16(10, 0, true); // Mod time
    lv.setUint16(12, 0x5421, true); // Mod date
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // Extra length
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalParts: BlobPart[] = [...localParts, ...centralParts, eocd].map(
    (u8) => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer
  );
  return new Blob(totalParts, { type: 'application/zip' });
}

function triggerFileDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadWindowsLauncherBat(appUrl: string) {
  const safeUrl = appUrl.replace(/[^a-zA-Z0-9:/._-]/g, '');
  const bat = [
    '@echo off',
    'title HishabDesk Desktop App - RahelITbd',
    `set "APP_URL=${safeUrl}"`,
    'if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" (',
    '  start "" "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" --app=%APP_URL%',
    '  exit /b',
    ')',
    'if exist "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" (',
    '  start "" "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" --app=%APP_URL%',
    '  exit /b',
    ')',
    'if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" (',
    '  start "" "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" --app=%APP_URL%',
    '  exit /b',
    ')',
    'start "" "%APP_URL%"',
    '',
  ].join('\r\n');

  triggerFileDownload(new Blob([bat], { type: 'text/plain;charset=utf-8' }), 'HishabDesk-Desktop-Launcher.bat');
}

async function fetchBinaryAsset(relativePath: string): Promise<Uint8Array | null> {
  try {
    const base = import.meta.env.BASE_URL || './';
    const normalizedBase = base.endsWith('/') ? base : `${base}/`;
    const url = `${normalizedBase}${relativePath.replace(/^\/+/, '')}`;
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

export async function downloadNodeDesktopExeKit(appUrl: string): Promise<void> {
  const safeUrl = appUrl.replace(/[^a-zA-Z0-9:/._-]/g, '');

  const [iconIcoBytes, iconPngBytes] = await Promise.all([
    fetchBinaryAsset('icon.ico'),
    fetchBinaryAsset('pwa-512x512.png'),
  ]);

  const hasIco = Boolean(iconIcoBytes && iconIcoBytes.length > 0);
  const hasPng = Boolean(iconPngBytes && iconPngBytes.length > 0);

  const mainCjs = `const { app, BrowserWindow, shell } = require('electron');
const path = require('path');

const APP_URL = '${safeUrl}';

if (process.platform === 'win32') {
  app.setAppUserModelId('com.rahelitbd.hishabdesk');
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    title: 'HishabDesk — RahelITbd',
    icon: path.join(__dirname, ${hasPng ? "'icon.png'" : "'build/icon.ico'"}),
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (
      url.startsWith('https://accounts.google.com') ||
      url.includes('firebaseapp.com/__/auth') ||
      url.startsWith(APP_URL)
    ) {
      return { action: 'allow' };
    }
    shell.openExternal(url);
    return { action: 'deny' };
  });

  win.loadURL(APP_URL);
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
`;

  const winIconPath = hasIco ? 'build/icon.ico' : hasPng ? 'icon.png' : undefined;

  const pkgJson = JSON.stringify(
    {
      name: 'hishabdesk-desktop',
      version: '1.0.0',
      description: 'HishabDesk Desktop App by RahelITbd (Al Amin Hardware Academy)',
      main: 'main.cjs',
      author: 'Al Amin Hardware Academy',
      scripts: {
        start: 'electron .',
        'build:exe': 'electron-builder --win --x64',
      },
      devDependencies: {
        electron: '^33.2.1',
        'electron-builder': '^25.1.8',
      },
      build: {
        appId: 'com.rahelitbd.hishabdesk',
        productName: 'HishabDesk',
        copyright: '© Al Amin Hardware Academy · Software by RahelITbd',
        directories: { output: 'output' },
        files: [
          'main.cjs',
          'package.json',
          ...(hasPng ? ['icon.png'] : []),
          ...(hasIco ? ['build/icon.ico'] : []),
        ],
        win: {
          target: ['nsis'],
          ...(winIconPath ? { icon: winIconPath } : {}),
          artifactName: 'HishabDesk-Setup-${version}.${ext}',
        },
        nsis: {
          oneClick: false,
          perMachine: false,
          allowToChangeInstallationDirectory: true,
          createDesktopShortcut: true,
          createStartMenuShortcut: true,
          shortcutName: 'HishabDesk',
          ...(hasIco
            ? {
                installerIcon: 'build/icon.ico',
                uninstallerIcon: 'build/icon.ico',
                installerHeaderIcon: 'build/icon.ico',
              }
            : {}),
        },
      },
    },
    null,
    2
  );

  const buildBat = [
    '@echo off',
    'echo ============================================',
    'echo   HishabDesk Windows Setup (.exe) Builder',
    'echo   Software by RahelITbd',
    'echo   Developer: Al Amin Hardware Academy',
    'echo ============================================',
    'echo.',
    'where node >nul 2>nul',
    'if %errorlevel% neq 0 (',
    '  echo [ERROR] Node.js not found! Please install Node.js LTS from https://nodejs.org',
    '  pause',
    '  exit /b 1',
    ')',
    'echo [1/2] Installing Electron & Builder...',
    'call npm install',
    'if %errorlevel% neq 0 (',
    '  pause',
    '  exit /b 1',
    ')',
    'echo [2/2] Building HishabDesk-Setup-1.0.0.exe (Installer with Icon)...',
    'call npm run build:exe',
    'echo.',
    'echo Done! Double-click "output\\HishabDesk-Setup-1.0.0.exe" to install on any Windows PC!',
    'explorer output',
    'pause',
    '',
  ].join('\r\n');

  const readmeTxt = [
    'HishabDesk — Node.js Windows Setup Installer (.exe) Guide',
    'Developer & Copyright: Al Amin Hardware Academy',
    'Software Company: RahelITbd',
    '================================================',
    '',
    'Included Icons:',
    '- build/icon.ico (Multi-size Windows EXE, Installer & Desktop Shortcut icon)',
    '- icon.png (Taskbar & Window Title Bar icon)',
    '',
    'Requirements:',
    '1. Install Node.js LTS (https://nodejs.org) on your Windows PC.',
    '',
    'Option A (1-Click Build):',
    '- Extract this ZIP folder.',
    '- Double-click "BUILD-EXE.bat".',
    '- Wait 1-2 minutes; "output\\HishabDesk-Setup-1.0.0.exe" (Full Installer) will be created!',
    '',
    'Option B (Terminal Commands):',
    '  npm install',
    '  npm run build:exe',
    '',
    'TIP: If Windows still shows an old cached icon after rebuilding,',
    'rename the .exe or run: ie4uinit.exe -show',
    '',
  ].join('\r\n');

  const entries: ZipEntryInput[] = [
    { name: 'HishabDesk-Desktop/main.cjs', content: mainCjs },
    { name: 'HishabDesk-Desktop/package.json', content: pkgJson },
    { name: 'HishabDesk-Desktop/BUILD-EXE.bat', content: buildBat },
    { name: 'HishabDesk-Desktop/README.txt', content: readmeTxt },
  ];

  if (iconIcoBytes) {
    entries.push({ name: 'HishabDesk-Desktop/build/icon.ico', content: iconIcoBytes });
  }
  if (iconPngBytes) {
    entries.push({ name: 'HishabDesk-Desktop/icon.png', content: iconPngBytes });
  }

  const zip = buildZipBlob(entries);

  triggerFileDownload(zip, 'HishabDesk-NodeJS-Desktop-EXE-Kit.zip');
}
