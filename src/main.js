const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, dialog, screen, nativeImage, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const readline = require('readline');
const updater = require('./updater');
const APP_VERSION = require('../package.json').version || '1.0.0';

// Enforce single instance so launching again simply toggles the shrine
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}
app.setAppUserModelId('com.kid1419.cybershrine');

const ROOT_DIR = path.resolve(__dirname, '..');
const BRIDGE_EXE = app.isPackaged
  ? path.join(process.resourcesPath, 'desktop-bridge', 'DesktopBridge.exe')
  : path.join(ROOT_DIR, 'desktop-bridge', 'bin', 'Release', 'net6.0-windows', 'DesktopBridge.exe');
const TRAY_ICON_PATH = path.join(ROOT_DIR, 'assets', 'tray-icon.png');
const STATE_PATH = path.join(app.getPath('userData'), 'state.json');
const CUSTOM_DEITIES_DIR = path.join(app.getPath('userData'), 'custom-deities');

const DEFAULT_STATE = {
  selectedDeity: 'caishen',
  customDeities: [],
  plaqueOverrides: {},
  burnDurationMinutes: 60,
  soundEnabled: true,
  soundVolume: 0.7,
  hideIcons: true,
  hideTaskbar: true,
  hideWindows: true,
  highVfx: true,
  incenseByDeity: {}
};

let state = { ...DEFAULT_STATE, incenseByDeity: {} };
let mainWindow = null;
let tray = null;
let bridgeProc = null;
let bridgeReady = false;
let bridgeSeq = 1;
const bridgePending = new Map();

let shrineActive = false;
let isTransitioning = false;
let exitFallbackTimer = null;
let bridgeClosedCleanly = false;

// --- Persistent state ---
function getActiveIncense(deityId = state.selectedDeity) {
  const map = state.incenseByDeity;
  if (!map || typeof map !== 'object') return null;
  const entry = map[deityId];
  return (entry && entry.active) ? entry : null;
}

function loadState() {
  try {
    if (fs.existsSync(STATE_PATH)) {
      const raw = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
      const incenseByDeity = (raw.incenseByDeity && typeof raw.incenseByDeity === 'object' && !Array.isArray(raw.incenseByDeity))
        ? { ...raw.incenseByDeity }
        : {};
      const selectedDeity = raw.selectedDeity || DEFAULT_STATE.selectedDeity;

      // Migrate legacy single-slot raw.incense into incenseByDeity
      if (raw.incense && raw.incense.active) {
        const legacyDeityId = raw.incense.deityId || selectedDeity;
        if (!incenseByDeity[legacyDeityId]) {
          incenseByDeity[legacyDeityId] = { ...raw.incense, deityId: legacyDeityId };
        }
      }

      state = {
        ...DEFAULT_STATE,
        ...raw,
        selectedDeity,
        customDeities: Array.isArray(raw.customDeities) ? raw.customDeities : [],
        plaqueOverrides: (raw.plaqueOverrides && typeof raw.plaqueOverrides === 'object' && !Array.isArray(raw.plaqueOverrides))
          ? raw.plaqueOverrides
          : {},
        incenseByDeity
      };
      delete state.incense;
    }
  } catch (err) {
    console.error('[state] Failed to load state.json:', err.message);
    state = { ...DEFAULT_STATE, incenseByDeity: {} };
  }
}

function saveState() {
  try {
    fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
    fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.error('[state] Failed to save state.json:', err.message);
  }
}

function buildPublicState() {
  return {
    ...state,
    incenseByDeity: { ...state.incenseByDeity },
    incense: getActiveIncense(state.selectedDeity),
    appVersion: APP_VERSION,
    repoUrl: updater.REPO_URL,
    serverNow: Date.now()
  };
}

// --- DesktopBridge child process ---
function startBridge() {
  if (!fs.existsSync(BRIDGE_EXE)) {
    console.error('[bridge] Missing DesktopBridge.exe at:', BRIDGE_EXE);
    return;
  }

  bridgeProc = spawn(BRIDGE_EXE, [], {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true
  });
  bridgeReady = true;

  const rl = readline.createInterface({ input: bridgeProc.stdout });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    try {
      const msg = JSON.parse(line);
      const resolver = bridgePending.get(msg.id);
      if (resolver) {
        bridgePending.delete(msg.id);
        resolver(msg);
      }
    } catch (err) {
      console.error('[bridge] Bad JSON response:', line, err.message);
    }
  });

  bridgeProc.stderr.on('data', (chunk) => {
    console.error('[bridge stderr]', chunk.toString('utf8').trim());
  });

  bridgeProc.on('exit', (code) => {
    bridgeReady = false;
    for (const [id, resolver] of bridgePending.entries()) {
      resolver({ id, ok: false, error: `Bridge exited (${code})` });
    }
    bridgePending.clear();
  });
}

function sendBridgeCommand(payload, timeoutMs = 4000) {
  return new Promise((resolve) => {
    if (!bridgeProc || !bridgeReady || !bridgeProc.stdin.writable) {
      resolve({ ok: false, error: 'Bridge not running' });
      return;
    }
    const id = bridgeSeq++;
    const packet = { id, ...payload };
    const timer = setTimeout(() => {
      if (bridgePending.has(id)) {
        bridgePending.delete(id);
        resolve({ id, ok: false, error: 'Bridge timeout' });
      }
    }, timeoutMs);

    bridgePending.set(id, (res) => {
      clearTimeout(timer);
      resolve(res);
    });

    try {
      bridgeProc.stdin.write(JSON.stringify(packet) + '\n');
    } catch (err) {
      clearTimeout(timer);
      bridgePending.delete(id);
      resolve({ id, ok: false, error: err.message });
    }
  });
}

function createIncenseBundle(deityId = state.selectedDeity) {
  const durationMinutes = Math.max(0.2, Number(state.burnDurationMinutes) || 60);
  const durationMs = Math.round(durationMinutes * 60 * 1000);
  return {
    active: true,
    litAt: Date.now(),
    durationMs,
    deityId,
    sticks: [
      { xOffset: -14, angle: -0.068, lengthFactor: 0.96, seed: Math.floor(Math.random() * 10000) },
      { xOffset: 0, angle: 0.005, lengthFactor: 1.0, seed: Math.floor(Math.random() * 10000) },
      { xOffset: 14, angle: 0.072, lengthFactor: 0.975, seed: Math.floor(Math.random() * 10000) }
    ]
  };
}

// --- Overlay Window ---
function createOverlayWindow() {
  const primary = screen.getPrimaryDisplay().bounds;

  // CRITICAL Windows 11 transparency rule:
  // NEVER combine fullscreen: true with transparent: true.
  mainWindow = new BrowserWindow({
    x: primary.x,
    y: primary.y,
    width: primary.width,
    height: primary.height,
    transparent: true,
    frame: false,
    fullscreen: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    backgroundColor: '#00000000',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Prevent accidental window destruction; clicking X/Alt+F4 gracefully exits Shrine Mode
  mainWindow.on('close', (e) => {
    if (!app.isQuitting) {
      e.preventDefault();
      if (shrineActive) {
        requestCloseShrine();
      }
    }
  });
}

async function enterShrineMode(options = {}) {
  if (!mainWindow || isTransitioning) return;
  if (shrineActive) {
    if (options.openSettings) {
      mainWindow.webContents.send('shrine:open-settings');
    }
    mainWindow.focus();
    return;
  }

  isTransitioning = true;
  try {
    await sendBridgeCommand({
      cmd: 'hide',
      excludePid: process.pid,
      hideIcons: Boolean(state.hideIcons),
      hideTaskbar: Boolean(state.hideTaskbar),
      hideWindows: Boolean(state.hideWindows)
    });

    // Give DWM & taskbar ~120ms to clear smoothly before revealing shrine ceremony
    await new Promise((r) => setTimeout(r, 120));

    const bounds = screen.getPrimaryDisplay().bounds;
    mainWindow.setBounds(bounds);
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
    mainWindow.show();
    mainWindow.focus();

    shrineActive = true;
    updateTrayMenu();

    mainWindow.webContents.send('shrine:enter', {
      state: buildPublicState(),
      openSettings: Boolean(options.openSettings)
    });
  } finally {
    isTransitioning = false;
  }
}

async function finalizeExitShrine() {
  if (exitFallbackTimer) {
    clearTimeout(exitFallbackTimer);
    exitFallbackTimer = null;
  }
  if (mainWindow && mainWindow.isVisible()) {
    mainWindow.hide();
  }
  await sendBridgeCommand({ cmd: 'restore' });
  shrineActive = false;
  isTransitioning = false;
  updateTrayMenu();
}

function requestCloseShrine(immediate = false) {
  if (!shrineActive) {
    if (immediate) {
      sendBridgeCommand({ cmd: 'force_restore' });
    }
    return;
  }
  if (immediate || !mainWindow) {
    finalizeExitShrine();
    return;
  }
  if (isTransitioning) return;
  isTransitioning = true;

  try {
    mainWindow.webContents.send('shrine:exit');
  } catch {
    finalizeExitShrine();
    return;
  }

  // Safety fallback in case renderer animation event never arrives
  exitFallbackTimer = setTimeout(() => {
    finalizeExitShrine();
  }, 900);
}

function toggleShrineMode() {
  if (shrineActive) {
    requestCloseShrine(false);
  } else {
    enterShrineMode();
  }
}

// --- System Tray ---
function createTray() {
  const icon = fs.existsSync(TRAY_ICON_PATH)
    ? nativeImage.createFromBuffer(fs.readFileSync(TRAY_ICON_PATH))
    : nativeImage.createEmpty();
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon);
  tray.setToolTip(`赛博电子神龛 v${APP_VERSION}（左键开关 / Ctrl+Alt+S）`);

  tray.on('click', () => {
    toggleShrineMode();
  });

  updateTrayMenu();
}

function updateTrayMenu() {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    {
      label: shrineActive ? '关闭神龛并恢复桌面 (Esc)' : '开启神龛 (Ctrl+Alt+S)',
      click: () => toggleShrineMode()
    },
    {
      label: '神龛设置',
      click: () => enterShrineMode({ openSettings: true })
    },
    {
      label: `检查更新 (v${APP_VERSION})`,
      click: async () => {
        await enterShrineMode({ openSettings: true });
        if (mainWindow && !mainWindow.isDestroyed()) {
          setTimeout(() => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('shrine:check-update');
            }
          }, 300);
        }
      }
    },
    {
      label: '重新加载神龛素材与界面',
      click: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.reloadIgnoringCache();
        }
      }
    },
    {
      label: '紧急恢复桌面（显示图标/任务栏）',
      click: async () => {
        if (mainWindow && mainWindow.isVisible()) mainWindow.hide();
        shrineActive = false;
        isTransitioning = false;
        await sendBridgeCommand({ cmd: 'force_restore' });
        updateTrayMenu();
      }
    },
    { type: 'separator' },
    {
      label: '退出赛博神龛',
      click: async () => {
        app.isQuitting = true;
        if (mainWindow && mainWindow.isVisible()) mainWindow.hide();
        await sendBridgeCommand({ cmd: 'exit' });
        app.quit();
      }
    }
  ]);
  tray.setContextMenu(menu);
}

// --- IPC Handlers ---
ipcMain.handle('state:get', () => buildPublicState());

ipcMain.handle('state:update', (_evt, patch = {}) => {
  const allowed = [
    'selectedDeity',
    'burnDurationMinutes',
    'soundEnabled',
    'soundVolume',
    'hideIcons',
    'hideTaskbar',
    'hideWindows',
    'highVfx'
  ];
  for (const key of allowed) {
    if (patch[key] !== undefined) {
      state[key] = patch[key];
    }
  }
  saveState();
  return buildPublicState();
});

ipcMain.handle('incense:light', () => {
  const deityId = state.selectedDeity;
  if (!state.incenseByDeity || typeof state.incenseByDeity !== 'object') {
    state.incenseByDeity = {};
  }
  state.incenseByDeity[deityId] = createIncenseBundle(deityId);
  saveState();
  return buildPublicState();
});

ipcMain.handle('incense:clear', () => {
  const deityId = state.selectedDeity;
  if (state.incenseByDeity && state.incenseByDeity[deityId]) {
    delete state.incenseByDeity[deityId];
  }
  saveState();
  return buildPublicState();
});

ipcMain.handle('incense:fast-forward', (_evt, fraction = 0.2) => {
  const deityId = state.selectedDeity;
  if (!state.incenseByDeity || typeof state.incenseByDeity !== 'object') {
    state.incenseByDeity = {};
  }
  if (!state.incenseByDeity[deityId] || !state.incenseByDeity[deityId].active) {
    state.incenseByDeity[deityId] = createIncenseBundle(deityId);
  }
  const entry = state.incenseByDeity[deityId];
  const shiftMs = Math.round(entry.durationMs * Math.max(0.01, Math.min(1, Number(fraction) || 0.2)));
  entry.litAt -= shiftMs;
  saveState();
  return buildPublicState();
});

function sanitizeHex(val, fallback) {
  return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim()) ? val.trim().toUpperCase() : fallback;
}

function buildCustomBlessings(name) {
  return [
    `${name}显圣：所求皆所愿，所行皆坦途`,
    `心诚则灵，${name}佑你万事胜意`,
    `一炷清香上云端，好运马上到身边`
  ];
}

function copyAndCreateCustomDeity({ srcPath, name, plaque, auraPrimary, auraSecondary }) {
  if (!srcPath || !fs.existsSync(srcPath)) {
    return { ok: false, error: '找不到选中的图片文件' };
  }
  fs.mkdirSync(CUSTOM_DEITIES_DIR, { recursive: true });
  const ext = path.extname(srcPath).toLowerCase() || '.png';
  const fallbackName = path.basename(srcPath, ext).slice(0, 12) || '自定义神像';
  const cleanName = Array.from(String(name ?? '').trim()).slice(0, 12).join('') || fallbackName;
  const cleanPlaque = Array.from(String(plaque ?? '').trim()).slice(0, 8).join('') || '心诚则灵';
  const id = `custom_${Date.now()}`;
  const destPath = path.join(CUSTOM_DEITIES_DIR, `${id}${ext}`);
  fs.copyFileSync(srcPath, destPath);

  const customEntry = {
    id,
    name: cleanName,
    tag: '自定义供奉',
    plaque: cleanPlaque,
    auraPrimary: sanitizeHex(auraPrimary, '#FFD15C'),
    auraSecondary: sanitizeHex(auraSecondary, '#FF7043'),
    assetPath: `file:///${destPath.replace(/\\/g, '/')}`,
    isCustom: true,
    blessings: buildCustomBlessings(cleanName)
  };

  state.customDeities.push(customEntry);
  state.selectedDeity = id;
  saveState();

  return { ok: true, canceled: false, deity: customEntry, state: buildPublicState() };
}

ipcMain.handle('deity:pick-image', async () => {
  const result = await dialog.showOpenDialog(mainWindow || undefined, {
    title: '选择自定义神像图片（推荐透明底 PNG / SVG / WebP）',
    properties: ['openFile'],
    filters: [{ name: '图片文件', extensions: ['png', 'svg', 'webp', 'jpg', 'jpeg'] }]
  });

  if (result.canceled || !result.filePaths.length) {
    return { canceled: true };
  }

  const srcPath = result.filePaths[0];
  const ext = path.extname(srcPath).toLowerCase() || '.png';
  const suggestedName = Array.from(path.basename(srcPath, ext).trim()).slice(0, 12).join('') || '自定义神像';
  return {
    canceled: false,
    srcPath,
    suggestedName,
    previewUrl: `file:///${srcPath.replace(/\\/g, '/')}`
  };
});

ipcMain.handle('deity:create-custom', (_evt, payload = {}) => {
  try {
    return copyAndCreateCustomDeity(payload);
  } catch (err) {
    console.error('[deity] create-custom failed:', err.message);
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('deity:update-meta', (_evt, payload = {}) => {
  const deityId = String(payload.deityId || '').trim();
  if (!deityId) return { ok: false, error: 'Missing deityId' };
  const rawPlaque = payload.plaque !== undefined ? Array.from(String(payload.plaque).trim()).slice(0, 8).join('') : undefined;
  const rawName = payload.name !== undefined ? Array.from(String(payload.name).trim()).slice(0, 12).join('') : undefined;

  const custom = state.customDeities.find((d) => d.id === deityId);
  if (custom) {
    if (rawName) {
      custom.name = rawName;
      custom.blessings = buildCustomBlessings(rawName);
    }
    if (rawPlaque !== undefined) {
      custom.plaque = rawPlaque || '心诚则灵';
    }
    if (state.plaqueOverrides && state.plaqueOverrides[deityId]) {
      delete state.plaqueOverrides[deityId];
    }
  } else {
    if (!state.plaqueOverrides || typeof state.plaqueOverrides !== 'object') {
      state.plaqueOverrides = {};
    }
    if (rawPlaque) {
      state.plaqueOverrides[deityId] = rawPlaque;
    } else {
      delete state.plaqueOverrides[deityId];
    }
  }
  saveState();
  return { ok: true, state: buildPublicState() };
});

ipcMain.handle('deity:delete-custom', (_evt, deityId) => {
  const id = String(deityId || '').trim();
  const idx = state.customDeities.findIndex((d) => d.id === id);
  if (idx === -1) return { ok: false, error: '未找到自定义神像' };
  const [removed] = state.customDeities.splice(idx, 1);
  if (state.plaqueOverrides && state.plaqueOverrides[id]) {
    delete state.plaqueOverrides[id];
  }
  if (state.incenseByDeity && state.incenseByDeity[id]) {
    delete state.incenseByDeity[id];
  }
  if (removed && typeof removed.assetPath === 'string' && removed.assetPath.startsWith('file:///')) {
    try {
      const localPath = decodeURIComponent(removed.assetPath.replace(/^file:\/\/\//, ''));
      const resolvedCustom = path.resolve(CUSTOM_DEITIES_DIR);
      const resolvedTarget = path.resolve(localPath);
      if (resolvedTarget.startsWith(resolvedCustom) && fs.existsSync(resolvedTarget)) {
        fs.unlinkSync(resolvedTarget);
      }
    } catch {}
  }
  if (state.selectedDeity === id) {
    state.selectedDeity = 'caishen';
  }
  saveState();
  return { ok: true, state: buildPublicState() };
});

ipcMain.handle('deity:import-custom', async () => {
  const result = await dialog.showOpenDialog(mainWindow || undefined, {
    title: '选择自定义神像图片（推荐透明底 PNG / SVG / WebP）',
    properties: ['openFile'],
    filters: [{ name: '图片文件', extensions: ['png', 'svg', 'webp', 'jpg', 'jpeg'] }]
  });

  if (result.canceled || !result.filePaths.length) {
    return { canceled: true };
  }

  return copyAndCreateCustomDeity({ srcPath: result.filePaths[0] });
});

ipcMain.handle('shrine:request-close', (_evt, immediate = false) => {
  requestCloseShrine(Boolean(immediate));
  return { ok: true };
});

ipcMain.handle('shrine:exit-done', () => {
  finalizeExitShrine();
  return { ok: true };
});

ipcMain.handle('shrine:force-restore', async () => {
  if (mainWindow && mainWindow.isVisible()) mainWindow.hide();
  shrineActive = false;
  isTransitioning = false;
  const res = await sendBridgeCommand({ cmd: 'force_restore' });
  updateTrayMenu();
  return res;
});

ipcMain.handle('app:check-update', async () => {
  return updater.checkForUpdates(APP_VERSION);
});

ipcMain.handle('app:apply-update', async () => {
  if (app.isPackaged) {
    let targetUrl = updater.RELEASES_PAGE;
    try {
      const info = await updater.checkForUpdates(APP_VERSION);
      if (info && (info.downloadUrl || info.releaseUrl)) {
        targetUrl = info.downloadUrl || info.releaseUrl;
      }
    } catch {}
    await shell.openExternal(targetUrl);
    return {
      ok: true,
      updated: false,
      openedDownload: true,
      releaseUrl: targetUrl,
      message: '已在浏览器打开最新版 EXE 下载页，下载覆盖运行即可。'
    };
  }

  const res = await updater.applyOnlineUpdate(ROOT_DIR);
  if (res && res.needsManualDownload && res.releaseUrl) {
    try { await shell.openExternal(res.releaseUrl); } catch {}
  }
  if (res && res.ok && res.updated) {
    setTimeout(async () => {
      app.isQuitting = true;
      try {
        if (mainWindow && mainWindow.isVisible()) mainWindow.hide();
        await sendBridgeCommand({ cmd: 'exit' }, 2000);
      } catch {}
      app.relaunch();
      app.exit(0);
    }, 1200);
  }
  return res;
});

ipcMain.handle('app:open-external', async (_evt, url) => {
  if (typeof url === 'string' && url.startsWith(updater.REPO_URL)) {
    await shell.openExternal(url);
    return { ok: true };
  }
  return { ok: false, error: 'URL not allowed' };
});

// --- App lifecycle ---
app.on('second-instance', () => {
  toggleShrineMode();
});

app.whenReady().then(() => {
  loadState();
  startBridge();
  createOverlayWindow();
  createTray();

  try {
    globalShortcut.register('CommandOrControl+Alt+S', () => {
      toggleShrineMode();
    });
  } catch (err) {
    console.warn('[shortcut] Failed to register Ctrl+Alt+S:', err.message);
  }

  const startInTray = process.argv.includes('--tray');
  mainWindow.webContents.once('did-finish-load', () => {
    if (!startInTray) {
      enterShrineMode();
    }
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('before-quit', async (e) => {
  app.isQuitting = true;
  if (!bridgeClosedCleanly && bridgeProc && bridgeReady && bridgeProc.stdin.writable) {
    e.preventDefault();
    bridgeClosedCleanly = true;
    try {
      await sendBridgeCommand({ cmd: 'exit' }, 2000);
    } catch {}
    app.exit(0);
  }
});

app.on('window-all-closed', (e) => {
  // Keep running in system tray
  if (!app.isQuitting) {
    e.preventDefault();
  }
});
