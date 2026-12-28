const path = require('path');

async function loadRcedit() {
  try {
    const mod = require('rcedit');
    if (typeof mod === 'function') return mod;
    if (mod && typeof mod.rcedit === 'function') return mod.rcedit;
    if (mod && typeof mod.default === 'function') return mod.default;
  } catch (err) {
    if (err && err.code !== 'ERR_REQUIRE_ESM') throw err;
  }
  const mod = await import('rcedit');
  if (typeof mod === 'function') return mod;
  if (mod && typeof mod.rcedit === 'function') return mod.rcedit;
  if (mod && typeof mod.default === 'function') return mod.default;
  throw new Error('Unable to resolve rcedit function export');
}

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const rcedit = await loadRcedit();
  const appInfo = context.packager.appInfo;
  const exePath = path.join(context.appOutDir, `${appInfo.productFilename}.exe`);
  const iconPath = path.resolve(__dirname, '..', 'assets', 'app-icon.ico');
  const version = appInfo.version;

  await rcedit(exePath, {
    icon: iconPath,
    'file-version': version,
    'product-version': version,
    'version-string': {
      ProductName: '赛博电子神龛',
      FileDescription: '赛博电子神龛 - Windows 桌面互动神龛',
      CompanyName: 'kid1419',
      OriginalFilename: 'CyberShrine.exe'
    }
  });
  console.log(`[afterPack] Stamped icon & version ${version} onto ${exePath}`);
};
