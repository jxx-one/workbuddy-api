'use strict';

const { app, BrowserWindow, Menu, dialog } = require('electron');
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');

const APP_TITLE = 'WorkBuddy Gateway';
const APP_VERSION = '2.2.0';

// Fixed, stable per-user data directory. This keeps gateway data and the
// Electron profile out of the (possibly read-only) installation directory.
const DATA_BASE = path.join(
  process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'),
  'WorkBuddyGateway'
);
app.setPath('userData', DATA_BASE);

const DATA_DIR = path.join(DATA_BASE, 'data');
const DIRS = {
  accounts: path.join(DATA_DIR, 'accounts'),
  usage: path.join(DATA_DIR, 'usage'),
  catalog: path.join(DATA_DIR, 'catalog'),
  media: path.join(DATA_DIR, 'media'),
  subbridge: path.join(DATA_DIR, 'subbridge'),
  logs: path.join(DATA_BASE, 'logs')
};
const LOG_FILE = path.join(DIRS.logs, 'gateway.log');

let mainWindow = null;
let gatewayChild = null;
let gatewayPort = 0;
let shuttingDown = false;
let logFd = null;
let gatewayReady = false;
let gatewaySpawnError = null;
const recentLines = [];

const ICON_PATH = path.join(__dirname, 'assets', 'icon.ico');
const gotLock = app.requestSingleInstanceLock();

if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.on('web-contents-created', (_event, contents) => {
    setupWebContents(contents);
  });

  app.whenReady().then(bootstrap).catch((error) => {
    reportFatal(error);
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('before-quit', () => {
    shuttingDown = true;
  });

  app.on('will-quit', () => {
    shutdownGatewaySync();
    closeLog();
  });
}

function timestamp() {
  const d = new Date();
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
    ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) +
    '.' + pad(d.getMilliseconds(), 3);
}

function writeLog(tag, text) {
  const clean = String(text || '');
  if (!clean) return;
  if (logFd !== null) {
    try {
      fs.writeSync(logFd, '[' + timestamp() + '] [' + tag + '] ' + clean);
    } catch (_) { /* logging must never break startup */ }
  }
  for (const line of clean.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    recentLines.push(trimmed);
    if (recentLines.length > 80) recentLines.shift();
  }
}

function recentText() {
  return recentLines.slice(-25).join('\n');
}

function closeLog() {
  if (logFd !== null) {
    try { fs.closeSync(logFd); } catch (_) { /* ignore */ }
    logFd = null;
  }
}

function prepareDirsAndLog() {
  for (const dir of Object.values(DIRS)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  try {
    const stat = fs.statSync(LOG_FILE);
    if (stat.size > 5 * 1024 * 1024) {
      try { fs.renameSync(LOG_FILE, LOG_FILE + '.old'); } catch (_) { /* ignore */ }
    }
  } catch (_) { /* no log yet */ }
  logFd = fs.openSync(LOG_FILE, 'a');
}

// ---------------------------------------------------------------------------
// Window + navigation policy
// ---------------------------------------------------------------------------

function childWindowOptions() {
  return {
    width: 1120,
    height: 800,
    minWidth: 720,
    minHeight: 500,
    autoHideMenuBar: true,
    backgroundColor: '#0b1220',
    icon: ICON_PATH,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  };
}

function isGatewayOrigin(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') &&
      Number(parsed.port) === gatewayPort;
  } catch (_) {
    return false;
  }
}

function isWebUrl(url) {
  return /^https?:\/\//i.test(String(url || ''));
}

function setupWebContents(contents) {
  contents.setWindowOpenHandler(({ url }) => {
    // Dashboard log windows and account authorization pages stay inside the
    // app. External web links also open in a child app window rather than the
    // user's system browser, so the program remains self-contained.
    if (isGatewayOrigin(url) || isWebUrl(url) || url === 'about:blank') {
      return { action: 'allow', overrideBrowserWindowOptions: childWindowOptions() };
    }
    return { action: 'deny' };
  });

  contents.on('will-navigate', (event, url) => {
    if (mainWindow && !mainWindow.isDestroyed() &&
        contents.id === mainWindow.webContents.id) {
      if (!isGatewayOrigin(url) && url !== 'about:blank') {
        event.preventDefault();
      }
    }
  });

  contents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });
}

function createMainWindow() {
  Menu.setApplicationMenu(null);
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 1000,
    minHeight: 640,
    show: false,
    backgroundColor: '#0b1220',
    title: APP_TITLE,
    icon: ICON_PATH,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });
  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
    if (!shuttingDown) app.quit();
  });
  mainWindow.on('page-title-updated', (event) => {
    event.preventDefault();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setTitle(APP_TITLE);
    }
  });
  return mainWindow;
}

// ---------------------------------------------------------------------------
// Gateway process
// ---------------------------------------------------------------------------

function gatewayRoot() {
  if (process.env.WB_GATEWAY_ROOT) return process.env.WB_GATEWAY_ROOT;
  return app.isPackaged
    ? path.join(process.resourcesPath, 'gateway')
    : path.join(__dirname, 'gateway');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pickFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = address && address.port;
      server.close(() => resolve(port));
    });
  });
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => {
      server.close(() => resolve(true));
    });
  });
}

async function pickFreePortForGateway() {
  // Keep a stable local API endpoint for client configuration. Only fall back
  // to a random free port when 8788 is occupied by another program.
  const preferred = Number(process.env.WB_DESKTOP_PORT || 8788);
  if (Number.isInteger(preferred) && preferred >= 1024 && preferred <= 65535 &&
      await isPortFree(preferred)) {
    return preferred;
  }
  const fallback = await pickFreePort();
  writeLog('app', 'preferred port ' + preferred + ' unavailable; using free port ' + fallback);
  return fallback;
}

function probeHealth(port) {
  return new Promise((resolve) => {
    const req = http.get({
      host: '127.0.0.1',
      port,
      path: '/health',
      timeout: 1200,
      headers: { Accept: 'application/json' }
    }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
      res.on('data', () => {});
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

function getPanelStatus(port) {
  return new Promise((resolve) => {
    const req = http.get({
      host: '127.0.0.1',
      port,
      path: '/panel/status',
      timeout: 2000,
      headers: { Accept: 'application/json' }
    }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { if (body.length < 65536) body += chunk; });
      res.on('end', () => {
        try {
          resolve(res.statusCode === 200 ? JSON.parse(body) : null);
        } catch (_) {
          resolve(null);
        }
      });
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
  });
}

async function waitForGateway(child, port, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (gatewaySpawnError) {
      throw new Error('无法启动内置 Python 运行时：' + gatewaySpawnError.message);
    }
    if (child.exitCode !== null || child.signalCode) {
      throw new Error('网关进程提前退出（退出码 ' + child.exitCode + '）\n' + recentText());
    }
    if (await probeHealth(port)) return;
    await sleep(250);
  }
  throw new Error('等待网关启动超时（' + Math.round(timeoutMs / 1000) + ' 秒）\n' + recentText());
}

async function startGateway() {
  const root = gatewayRoot();
  const pythonExe = path.join(root, 'python', 'python.exe');
  const script = path.join(root, 'wb_proxy.py');
  if (!fs.existsSync(pythonExe)) {
    throw new Error('找不到内置 Python 运行时：' + pythonExe);
  }
  if (!fs.existsSync(script)) {
    throw new Error('找不到网关程序：' + script);
  }

  gatewayPort = await pickFreePortForGateway();
  const env = { ...process.env };
  // Never let a Python installation on the host leak into the bundled one.
  for (const key of ['PYTHONHOME', 'PYTHONPATH', 'PYTHONSTARTUP', 'PYTHONEXECUTABLE', 'VIRTUAL_ENV']) {
    delete env[key];
  }
  Object.assign(env, {
    PYTHONDONTWRITEBYTECODE: '1',
    PYTHONUTF8: '1',
    PYTHONIOENCODING: 'utf-8',
    ACCOUNTS_DIR: DIRS.accounts,
    WB_PROXY_USAGE_DIR: DIRS.usage,
    WB_PROXY_CATALOG_DIR: DIRS.catalog,
    WB_MEDIA_DIR: DIRS.media,
    WB_SUBBRIDGE_DATA_DIR: DIRS.subbridge,
    WB_PRICING_DIR: DIRS.usage
  });

  const args = [
    '-X', 'utf8',
    script,
    '--host', '127.0.0.1',
    '--port', String(gatewayPort),
    '--accounts-dir', DIRS.accounts,
    '--usage-dir', DIRS.usage
  ];

  writeLog('app', 'starting gateway: ' + pythonExe + ' ' + args.join(' '));
  gatewayChild = spawn(pythonExe, args, {
    cwd: DATA_BASE,
    env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  gatewaySpawnError = null;
  gatewayReady = false;

  gatewayChild.on('error', (error) => {
    gatewaySpawnError = error;
    writeLog('spawn-error', error && error.stack ? error.stack : String(error));
  });

  gatewayChild.stdout.on('data', (chunk) => writeLog('stdout', chunk.toString('utf8')));
  gatewayChild.stderr.on('data', (chunk) => writeLog('stderr', chunk.toString('utf8')));

  gatewayChild.on('exit', (code, signal) => {
    writeLog('gateway-exit', 'code=' + code + ' signal=' + signal);
    if (shuttingDown) return;
    if (!gatewayReady) return; // startup failure is reported by waitForGateway
    gatewayReady = false;
    if (code === 0) {
      // Dashboard "shutdown gateway" is a clean exit, not a crash.
      app.quit();
      return;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      dialog.showMessageBox(mainWindow, {
        type: 'error',
        title: APP_TITLE,
        message: '网关服务已停止',
        detail: '网关进程意外退出（退出码 ' + (code === null ? '-' : code) + '）。\n\n日志文件：' + LOG_FILE,
        buttons: ['确定']
      }).finally(() => app.quit());
    } else {
      app.quit();
    }
  });

  await waitForGateway(gatewayChild, gatewayPort);
  if (gatewayChild.exitCode !== null || gatewayChild.signalCode) {
    throw new Error('网关进程在就绪后立即退出（退出码 ' + gatewayChild.exitCode + '）\n' + recentText());
  }
  gatewayReady = true;
  writeLog('app', 'gateway ready on port ' + gatewayPort);
  return gatewayPort;
}

function shutdownGatewaySync() {
  const child = gatewayChild;
  gatewayChild = null;
  if (!child || child.exitCode !== null) return;
  try {
    execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
      windowsHide: true,
      stdio: 'ignore'
    });
  } catch (_) {
    try { child.kill(); } catch (__) { /* ignore */ }
  }
}

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

function reportFatal(error) {
  const message = error && error.stack ? error.stack : String(error);
  writeLog('fatal', message);
  if (shuttingDown) return;
  try {
    dialog.showErrorBox(
      APP_TITLE + ' 启动失败',
      (error && error.message ? error.message : message) +
      '\n\n日志文件：' + LOG_FILE
    );
  } catch (_) { /* ignore */ }
  app.quit();
}

async function bootstrap() {
  prepareDirsAndLog();
  writeLog('app', APP_TITLE + ' ' + APP_VERSION + ' starting');

  const win = createMainWindow();
  const loadingPromise = win.loadFile(path.join(__dirname, 'loading.html')).catch(() => {});

  try {
    const port = await startGateway();
    await loadingPromise;
    if (!mainWindow || mainWindow.isDestroyed()) return;
    // A fresh install still has the built-in default panel password. Enter the
    // dashboard directly in that case; once the user sets a custom password,
    // the normal login gate is shown instead.
    const panelStatus = await getPanelStatus(port);
    const autoLogin = !!(panelStatus &&
      panelStatus.panel_password_is_default &&
      panelStatus.authenticated !== true &&
      panelStatus.crypto_ok !== false);
    if (autoLogin) writeLog('app', 'panel still uses default password; auto-entering dashboard');
    const startUrl = 'http://127.0.0.1:' + port + '/' + (autoLogin ? '?pwd=admin' : '');
    await mainWindow.loadURL(startUrl);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setTitle(APP_TITLE);
      mainWindow.show();
      mainWindow.focus();
    }
  } catch (error) {
    reportFatal(error);
  }
}
