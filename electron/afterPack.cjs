const fs = require('fs');
const path = require('path');

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;

  const exeName = `${context.packager.appInfo.productFilename}.exe`;
  const exePath = path.join(context.appOutDir, exeName);
  const iconCandidates = [
    path.resolve(__dirname, '..', 'public', 'icon.ico'),
    path.resolve(__dirname, '..', 'build', 'icon.ico'),
    path.resolve(__dirname, 'icon.ico'),
  ];
  const iconPath = iconCandidates.find((p) => fs.existsSync(p));

  if (!fs.existsSync(exePath) || !iconPath) {
    console.warn('[afterPack] Skipped icon patch:', { exePath, iconPath });
    return;
  }

  try {
    const rcedit = require('rcedit');
    await rcedit(exePath, { icon: iconPath });
    console.log(`[afterPack] Stamped icon onto ${exeName}`);
  } catch (err) {
    console.warn('[afterPack] rcedit warning (installer.nsh will still set shortcut icon):', err.message || err);
  }
};
