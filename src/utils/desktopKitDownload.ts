// Pure TypeScript PKZIP (STORE) generator & Node.js Desktop (.exe) / Windows Launcher downloader
import { APP_VERSION_SEMVER } from '../config/appVersion';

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
    'title HishabDesk Desktop App - RaheeliTbd',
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
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    // Guard against SPA HTML fallback returning 200 OK instead of a real icon file.
    if (contentType.includes('text/html')) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength < 32) return null;
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

async function buildIcoFromPngBytes(pngBytes: Uint8Array): Promise<Uint8Array | null> {
  try {
    const sizes = [256, 128, 64, 48, 32, 16];
    const safeBuf = pngBytes.buffer.slice(
      pngBytes.byteOffset,
      pngBytes.byteOffset + pngBytes.byteLength
    ) as ArrayBuffer;
    const blob = new Blob([safeBuf], { type: 'image/png' });
    const imgUrl = URL.createObjectURL(blob);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed'));
      el.src = imgUrl;
    });
    URL.revokeObjectURL(imgUrl);

    const frames: Array<{ size: number; bytes: Uint8Array }> = [];
    for (const size of sizes) {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, size, size);
      const frameBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );
      if (!frameBlob) continue;
      const frameBuf = await frameBlob.arrayBuffer();
      frames.push({ size, bytes: new Uint8Array(frameBuf) });
    }

    if (frames.length === 0) return null;

    const headerSize = 6 + frames.length * 16;
    const totalBytes = headerSize + frames.reduce((sum, f) => sum + f.bytes.length, 0);
    const out = new Uint8Array(totalBytes);
    const view = new DataView(out.buffer);
    view.setUint16(0, 0, true); // Reserved
    view.setUint16(2, 1, true); // Type: 1 = ICO
    view.setUint16(4, frames.length, true); // Image count

    let dataOffset = headerSize;
    frames.forEach((frame, idx) => {
      const entryOffset = 6 + idx * 16;
      out[entryOffset] = frame.size >= 256 ? 0 : frame.size;
      out[entryOffset + 1] = frame.size >= 256 ? 0 : frame.size;
      out[entryOffset + 2] = 0; // Color palette
      out[entryOffset + 3] = 0; // Reserved
      view.setUint16(entryOffset + 4, 1, true); // Color planes
      view.setUint16(entryOffset + 6, 32, true); // Bits per pixel
      view.setUint32(entryOffset + 8, frame.bytes.length, true);
      view.setUint32(entryOffset + 12, dataOffset, true);
      out.set(frame.bytes, dataOffset);
      dataOffset += frame.bytes.length;
    });

    return out;
  } catch {
    return null;
  }
}

function isValidIco(bytes: Uint8Array | null): bytes is Uint8Array {
  return Boolean(
    bytes && bytes.length >= 22 && bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 0
  );
}

export async function downloadNodeDesktopExeKit(appUrl: string): Promise<void> {
  const safeUrl = appUrl.replace(/[^a-zA-Z0-9:/._-]/g, '');

  const [fetchedIco, iconPngBytes] = await Promise.all([
    fetchBinaryAsset('icon.ico'),
    fetchBinaryAsset('pwa-512x512.png'),
  ]);

  let iconIcoBytes: Uint8Array | null = isValidIco(fetchedIco) ? fetchedIco : null;
  if (!iconIcoBytes && iconPngBytes) {
    iconIcoBytes = await buildIcoFromPngBytes(iconPngBytes);
  }

  const hasIco = Boolean(iconIcoBytes && iconIcoBytes.length > 0);
  const hasPng = Boolean(iconPngBytes && iconPngBytes.length > 0);

  const mainCjs = `const { app, BrowserWindow, shell } = require('electron');
const fs = require('fs');
const path = require('path');

const APP_URL = '${safeUrl}';

if (process.platform === 'win32') {
  app.setAppUserModelId('com.raheelitbd.hishabdesk');
}

function resolveAppIcon() {
  const candidates = [
    path.join(process.resourcesPath || '', 'icon.ico'),
    path.join(process.resourcesPath || '', 'icon.png'),
    path.join(__dirname, 'build', 'icon.ico'),
    path.join(__dirname, 'icon.png'),
  ];
  return candidates.find((p) => p && fs.existsSync(p));
}

function createWindow() {
  const iconPath = resolveAppIcon();
  const win = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    title: 'HishabDesk — RaheeliTbd',
    ...(iconPath ? { icon: iconPath } : {}),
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

  const afterPackCjs = `const fs = require('fs');
const path = require('path');

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const exeName = context.packager.appInfo.productFilename + '.exe';
  const exePath = path.join(context.appOutDir, exeName);
  const iconPath = path.resolve(__dirname, 'build', 'icon.ico');
  if (!fs.existsSync(exePath) || !fs.existsSync(iconPath)) return;
  try {
    const rcedit = require('rcedit');
    await rcedit(exePath, { icon: iconPath });
    console.log('[afterPack] Custom icon embedded into ' + exeName);
  } catch (err) {
    console.warn('[afterPack] rcedit warning:', err.message || err);
  }
};
`;

  const installerNsh = [
    '!macro customInstall',
    '  Delete "$DESKTOP\\HishabDesk.lnk"',
    hasIco
      ? '  CreateShortCut "$DESKTOP\\HishabDesk.lnk" "$INSTDIR\\HishabDesk.exe" "" "$INSTDIR\\resources\\icon.ico" 0'
      : '  CreateShortCut "$DESKTOP\\HishabDesk.lnk" "$INSTDIR\\HishabDesk.exe" "" "$INSTDIR\\HishabDesk.exe" 0',
    '  System::Call \'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)\'',
    '!macroend',
    '!macro customUnInstall',
    '  Delete "$DESKTOP\\HishabDesk.lnk"',
    '!macroend',
    '',
  ].join('\r\n');

  const pkgJson = JSON.stringify(
    {
      name: 'hishabdesk-desktop',
      version: APP_VERSION_SEMVER,
      description: 'HishabDesk Desktop App by RaheeliTbd (Al Amin Hardware Academy)',
      main: 'main.cjs',
      author: 'Al Amin Hardware Academy',
      scripts: {
        start: 'electron .',
        'build:exe': 'electron-builder --win --x64',
      },
      devDependencies: {
        electron: '^33.2.1',
        'electron-builder': '^25.1.8',
        rcedit: '^3.1.0',
      },
      build: {
        appId: 'com.raheelitbd.hishabdesk',
        productName: 'HishabDesk',
        copyright: '© Al Amin Hardware Academy · Software by RaheeliTbd',
        directories: {
          output: 'output',
          buildResources: 'build',
        },
        afterPack: './afterPack.cjs',
        files: [
          'main.cjs',
          'package.json',
          ...(hasPng ? ['icon.png'] : []),
        ],
        extraResources: [
          ...(hasIco ? [{ from: 'build/icon.ico', to: 'icon.ico' }] : []),
          ...(hasPng ? [{ from: 'icon.png', to: 'icon.png' }] : []),
        ],
        win: {
          target: ['nsis'],
          signAndEditExecutable: true,
          ...(hasIco ? { icon: './build/icon.ico' } : hasPng ? { icon: './icon.png' } : {}),
          artifactName: 'HishabDesk-Setup-${version}.${ext}',
        },
        nsis: {
          oneClick: false,
          perMachine: false,
          allowToChangeInstallationDirectory: true,
          createDesktopShortcut: 'always',
          createStartMenuShortcut: true,
          shortcutName: 'HishabDesk',
          include: 'build/installer.nsh',
          ...(hasIco
            ? {
                installerIcon: './build/icon.ico',
                uninstallerIcon: './build/icon.ico',
                installerHeaderIcon: './build/icon.ico',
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
    'echo   Software by RaheeliTbd',
    'echo   Developer: Al Amin Hardware Academy',
    'echo ============================================',
    'echo.',
    'where node >nul 2>nul',
    'if %errorlevel% neq 0 (',
    '  echo [ERROR] Node.js not found! Please install Node.js LTS from https://nodejs.org',
    '  pause',
    '  exit /b 1',
    ')',
    'if not exist "build\\icon.ico" (',
    '  echo [ERROR] build\\icon.ico not found! Make sure you extracted the entire ZIP.',
    '  pause',
    '  exit /b 1',
    ')',
    'echo [1/3] Installing Electron, Builder & Icon Patcher...',
    'call npm install',
    'if %errorlevel% neq 0 (',
    '  pause',
    '  exit /b 1',
    ')',
    `echo [2/3] Building HishabDesk-Setup-${APP_VERSION_SEMVER}.exe (with Custom Shortcut Icon)...`,
    'call npm run build:exe',
    'if %errorlevel% neq 0 (',
    '  pause',
    '  exit /b 1',
    ')',
    'echo [3/3] Refreshing Windows Icon Cache...',
    'ie4uinit.exe -show >nul 2>nul',
    'echo.',
    `echo Done! First uninstall any old HishabDesk, then run "output\\HishabDesk-Setup-${APP_VERSION_SEMVER}.exe"!`,
    'explorer output',
    'pause',
    '',
  ].join('\r\n');

  const readmeTxt = [
    'HishabDesk — Node.js Windows Setup Installer (.exe) Guide',
    'Developer & Copyright: Al Amin Hardware Academy',
    'Software Company: RaheeliTbd',
    '================================================',
    '',
    'Included Icons & Shortcut Patch:',
    '- build/icon.ico (Multi-size 16-256px Windows EXE, Installer & Desktop Shortcut icon)',
    '- icon.png (Taskbar & Window Title Bar icon)',
    '- afterPack.cjs (Stamps build/icon.ico into HishabDesk.exe via rcedit)',
    '- build/installer.nsh (Forces Desktop Shortcut icon to resources\\icon.ico & refreshes Windows cache)',
    '',
    'Requirements:',
    '1. Install Node.js LTS (https://nodejs.org) on your Windows PC.',
    '',
    'Option A (1-Click Build):',
    '- Extract this ZIP folder completely (do NOT run from inside ZIP preview).',
    '- Double-click "BUILD-EXE.bat".',
    `- Uninstall any older HishabDesk version first, then install "output\\HishabDesk-Setup-${APP_VERSION_SEMVER}.exe"!`,
    '',
    'Option B (Terminal Commands):',
    '  npm install',
    '  npm run build:exe',
    '',
    'IMPORTANT (If Desktop Shortcut still shows old/default icon):',
    '1. Delete the old HishabDesk desktop shortcut.',
    '2. Uninstall old HishabDesk from Settings -> Apps.',
    `3. Run the NEW HishabDesk-Setup-${APP_VERSION_SEMVER}.exe.`,
    '4. If Windows still caches the old icon, run in CMD:  ie4uinit.exe -show',
    '',
  ].join('\r\n');

  const entries: ZipEntryInput[] = [
    { name: 'HishabDesk-Desktop/main.cjs', content: mainCjs },
    { name: 'HishabDesk-Desktop/afterPack.cjs', content: afterPackCjs },
    { name: 'HishabDesk-Desktop/build/installer.nsh', content: installerNsh },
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
