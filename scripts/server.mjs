import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(__dirname, '..', 'src');
const bridgeCsPath = path.join(__dirname, 'winBleBridge.cs');
const port = Number(process.env.PORT || 3456);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

// === Windows Native WinRT BLE Bridge ===
const CSC_PATH = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';
const NET_DIR = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319';
const WINMD_DIR = 'C:\\Windows\\System32\\WinMetadata';

function isWinBleBridgeAvailable() {
  return (
    process.platform === 'win32' &&
    fs.existsSync(bridgeCsPath) &&
    fs.existsSync(CSC_PATH) &&
    fs.existsSync(path.join(WINMD_DIR, 'Windows.Devices.winmd')) &&
    fs.existsSync(path.join(WINMD_DIR, 'Windows.Foundation.winmd')) &&
    fs.existsSync(path.join(WINMD_DIR, 'Windows.Storage.winmd'))
  );
}

let compiledExePromise = null;

function ensureWinBleBridgeExe() {
  if (!isWinBleBridgeAvailable()) {
    return Promise.reject(new Error('Windows WinRT BLE ブリッジはこの環境では利用できません。'));
  }
  if (compiledExePromise) return compiledExePromise;

  compiledExePromise = new Promise((resolve, reject) => {
    try {
      const source = fs.readFileSync(bridgeCsPath, 'utf8');
      const hash = crypto.createHash('sha256').update(source).digest('hex').slice(0, 12);
      const exePath = path.join(os.tmpdir(), `zmk_win_ble_bridge_${hash}.exe`);
      if (fs.existsSync(exePath)) {
        resolve(exePath);
        return;
      }

      const args = [
        '/nologo',
        '/target:exe',
        `/out:${exePath}`,
        `/r:${path.join(NET_DIR, 'System.Runtime.dll')}`,
        `/r:${path.join(NET_DIR, 'System.Runtime.InteropServices.WindowsRuntime.dll')}`,
        `/r:${path.join(WINMD_DIR, 'Windows.Devices.winmd')}`,
        `/r:${path.join(WINMD_DIR, 'Windows.Foundation.winmd')}`,
        `/r:${path.join(WINMD_DIR, 'Windows.Storage.winmd')}`,
        bridgeCsPath
      ];

      execFile(CSC_PATH, args, { windowsHide: true, timeout: 30000 }, (err, stdout, stderr) => {
        if (err) {
          compiledExePromise = null;
          reject(new Error(`WinRT BLE ブリッジのビルドに失敗しました: ${stderr || stdout || err.message}`));
          return;
        }
        resolve(exePath);
      });
    } catch (e) {
      compiledExePromise = null;
      reject(e);
    }
  });

  return compiledExePromise;
}

// Active BLE sessions (at most one active keyboard connection at a time)
const bleSessions = new Map();

function closeBleSession(sessionId, sendDisconnectCmd = true) {
  const session = bleSessions.get(sessionId);
  if (!session) return;
  bleSessions.delete(sessionId);

  if (session.keepAliveTimer) {
    clearInterval(session.keepAliveTimer);
    session.keepAliveTimer = null;
  }

  for (const [, pending] of session.pendingWrites) {
    clearTimeout(pending.timer);
    pending.reject(new Error('BLEセッションが切断されました。'));
  }
  session.pendingWrites.clear();

  if (session.sseRes && !session.sseRes.writableEnded) {
    try {
      session.sseRes.end();
    } catch {}
    session.sseRes = null;
  }

  if (session.proc && !session.proc.killed) {
    if (sendDisconnectCmd && session.proc.stdin && !session.proc.stdin.destroyed) {
      try {
        session.proc.stdin.write('{"cmd":"disconnect"}\n');
        session.proc.stdin.end();
      } catch {}
    }
    const p = session.proc;
    setTimeout(() => {
      try {
        if (!p.killed) p.kill();
      } catch {}
    }, 800);
  }
}

function closeAllBleSessions() {
  for (const id of Array.from(bleSessions.keys())) {
    closeBleSession(id, true);
  }
}

process.on('SIGINT', () => {
  closeAllBleSessions();
  process.exit(0);
});
process.on('SIGTERM', () => {
  closeAllBleSessions();
  process.exit(0);
});
process.on('exit', () => {
  closeAllBleSessions();
});

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 1024 * 1024) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch (e) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Private-Network': 'true'
};

function sendJson(res, status, obj) {
  res.writeHead(status, {
    ...CORS_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(obj));
}

async function handleBleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;

  if (req.method === 'GET' && pathname === '/api/ble/status') {
    sendJson(res, 200, {
      available: isWinBleBridgeAvailable(),
      platform: process.platform
    });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/ble/devices') {
    try {
      const exePath = await ensureWinBleBridgeExe();
      const output = await new Promise((resolve, reject) => {
        execFile(
          exePath,
          ['list'],
          { windowsHide: true, timeout: 15000, maxBuffer: 2 * 1024 * 1024 },
          (err, stdout, stderr) => {
            if (err && !stdout) {
              reject(new Error(stderr || err.message));
              return;
            }
            resolve(stdout.trim());
          }
        );
      });
      const parsed = JSON.parse(output);
      sendJson(res, 200, parsed);
    } catch (e) {
      sendJson(res, 500, { ok: false, error: e?.message || String(e) });
    }
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/ble/connect') {
    try {
      const body = await readJsonBody(req);
      const deviceId = String(body.deviceId || '').trim();
      if (!deviceId || !deviceId.startsWith('BluetoothLE#')) {
        sendJson(res, 400, { ok: false, error: '有効な Bluetooth LE デバイスIDを指定してください。' });
        return true;
      }

      const exePath = await ensureWinBleBridgeExe();
      // Close any existing session so the GATT characteristic is cleanly released
      closeAllBleSessions();

      const sessionId = crypto.randomBytes(12).toString('hex');
      const proc = spawn(exePath, ['connect', deviceId], {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe']
      });

      const session = {
        id: sessionId,
        proc,
        sseRes: null,
        queue: [],
        nextWriteId: 1,
        pendingWrites: new Map(),
        keepAliveTimer: null,
        closed: false
      };

      const pushSse = (event, dataObj) => {
        const frame = `event: ${event}\ndata: ${JSON.stringify(dataObj)}\n\n`;
        if (session.sseRes && !session.sseRes.writableEnded) {
          session.sseRes.write(frame);
        } else if (session.queue.length < 512) {
          session.queue.push(frame);
        }
      };

      let lineBuf = '';
      let readyResolved = false;

      const readyPromise = new Promise((resolve, reject) => {
        const readyTimer = setTimeout(() => {
          if (!readyResolved) {
            readyResolved = true;
            closeBleSession(sessionId, true);
            reject(new Error('Bluetooth接続がタイムアウトしました。キーボードが接続済み・起動中か確認してください。'));
          }
        }, 25000); // bridge retries GATT discovery for a few seconds before giving up

        proc.stdout.setEncoding('utf8');
        proc.stdout.on('data', (chunk) => {
          lineBuf += chunk;
          let nl;
          while ((nl = lineBuf.indexOf('\n')) >= 0) {
            const line = lineBuf.slice(0, nl).trim();
            lineBuf = lineBuf.slice(nl + 1);
            if (!line) continue;
            let msg;
            try {
              msg = JSON.parse(line);
            } catch {
              continue;
            }
            if (msg.type === 'ready') {
              if (!readyResolved) {
                readyResolved = true;
                clearTimeout(readyTimer);
                resolve(msg);
              }
            } else if (msg.type === 'error') {
              if (!readyResolved) {
                readyResolved = true;
                clearTimeout(readyTimer);
                reject(new Error(msg.error || 'Bluetooth接続エラー'));
              } else {
                pushSse('disconnected', { reason: msg.error || 'Bluetoothエラー' });
              }
            } else if (msg.type === 'data') {
              pushSse('data', { b64: msg.b64 });
            } else if (msg.type === 'battery') {
              pushSse('battery', { levels: Array.isArray(msg.levels) ? msg.levels : [] });
            } else if (msg.type === 'writeAck') {
              const pending = session.pendingWrites.get(msg.id);
              if (pending) {
                session.pendingWrites.delete(msg.id);
                clearTimeout(pending.timer);
                if (msg.ok) pending.resolve();
                else pending.reject(new Error(msg.error || 'BLE書き込み失敗'));
              }
            } else if (msg.type === 'disconnected') {
              pushSse('disconnected', { reason: msg.reason || 'Bluetooth接続が切断されました。' });
              closeBleSession(sessionId, false);
            }
          }
        });

        proc.on('exit', () => {
          if (!readyResolved) {
            readyResolved = true;
            clearTimeout(readyTimer);
            reject(new Error('Bluetoothブリッジプロセスが予期せず終了しました。'));
          } else if (bleSessions.has(sessionId)) {
            pushSse('disconnected', { reason: 'Bluetooth接続が切断されました。' });
            closeBleSession(sessionId, false);
          }
        });

        proc.on('error', (err) => {
          if (!readyResolved) {
            readyResolved = true;
            clearTimeout(readyTimer);
            reject(err);
          }
        });
      });

      bleSessions.set(sessionId, session);
      const readyMsg = await readyPromise;
      sendJson(res, 200, {
        ok: true,
        sessionId,
        name: readyMsg.name || 'BLE ZMK Keyboard',
        maxPayload: readyMsg.maxPayload || 20,
        writeMode: readyMsg.writeMode || 'withResponse'
      });
    } catch (e) {
      sendJson(res, 500, { ok: false, error: e?.message || String(e) });
    }
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/ble/events') {
    const sessionId = urlObj.searchParams.get('sessionId') || '';
    const session = bleSessions.get(sessionId);
    if (!session) {
      sendJson(res, 404, { ok: false, error: 'BLEセッションが見つかりません。' });
      return true;
    }

    res.writeHead(200, {
      ...CORS_HEADERS,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive'
    });
    res.write(': connected\n\n');

    session.sseRes = res;
    while (session.queue.length > 0) {
      res.write(session.queue.shift());
    }

    if (session.keepAliveTimer) clearInterval(session.keepAliveTimer);
    session.keepAliveTimer = setInterval(() => {
      if (session.sseRes && !session.sseRes.writableEnded) {
        session.sseRes.write(': ping\n\n');
      }
    }, 15000);

    req.on('close', () => {
      if (session.sseRes === res) {
        session.sseRes = null;
      }
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/ble/write') {
    try {
      const body = await readJsonBody(req);
      const session = bleSessions.get(String(body.sessionId || ''));
      if (!session || !session.proc || session.proc.killed || session.proc.stdin.destroyed) {
        sendJson(res, 404, { ok: false, error: 'BLEセッションが切断されています。' });
        return true;
      }
      const b64 = String(body.b64 || '');
      const writeId = session.nextWriteId++;

      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          session.pendingWrites.delete(writeId);
          reject(new Error('BLE書き込みがタイムアウトしました。'));
        }, 8000);
        session.pendingWrites.set(writeId, { resolve, reject, timer });
        session.proc.stdin.write(JSON.stringify({ cmd: 'write', id: writeId, b64 }) + '\n');
      });

      sendJson(res, 200, { ok: true });
    } catch (e) {
      sendJson(res, 500, { ok: false, error: e?.message || String(e) });
    }
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/ble/disconnect') {
    try {
      const body = await readJsonBody(req);
      closeBleSession(String(body.sessionId || ''), true);
      sendJson(res, 200, { ok: true });
    } catch (e) {
      sendJson(res, 500, { ok: false, error: e?.message || String(e) });
    }
    return true;
  }

  return false;
}

// === Local Pyuron Firmware Repository Integration ===
const DEFAULT_PYURON_REPO = path.resolve(__dirname, '..', '..', 'zmk-config-Pyuron', 'zmk-config-mypyu');

function resolveFirmwareRepoPaths() {
  const repoDir = process.env.ZMK_CONFIG_REPO
    ? path.resolve(process.env.ZMK_CONFIG_REPO)
    : DEFAULT_PYURON_REPO;
  const keymapPath = path.join(repoDir, 'config', 'Pyuron.keymap');
  const confPath = path.join(repoDir, 'config', 'boards', 'shields', 'Pyuron', 'Pyuron_R.conf');
  return {
    available: fs.existsSync(keymapPath),
    repoDir,
    keymapPath,
    confPath
  };
}

function replaceCombosBlockInKeymap(keymapText, combosDtsBlock) {
  const re = /\bcombos\s*\{/;
  const m = re.exec(keymapText);
  if (!m) {
    throw new Error('Pyuron.keymap 内に combos { ... }; ブロックが見つかりませんでした。');
  }
  const openIdx = keymapText.indexOf('{', m.index);
  let depth = 0;
  let inStr = false;
  let closeIdx = -1;
  for (let i = openIdx; i < keymapText.length; i++) {
    const ch = keymapText[i];
    if (ch === '"' && keymapText[i - 1] !== '\\') {
      inStr = !inStr;
      continue;
    }
    if (inStr) continue;
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        closeIdx = i;
        break;
      }
    }
  }
  if (closeIdx === -1) {
    throw new Error('Pyuron.keymap 内の combos ブロックの閉じ括弧が見つかりませんでした。');
  }
  let endIdx = closeIdx + 1;
  while (endIdx < keymapText.length && /[ \t]/.test(keymapText[endIdx])) endIdx++;
  if (keymapText[endIdx] === ';') endIdx++;
  return keymapText.slice(0, m.index) + combosDtsBlock + keymapText.slice(endIdx);
}

async function handleFirmwareApi(req, res, urlObj) {
  const pathname = urlObj.pathname;
  const info = resolveFirmwareRepoPaths();

  if (req.method === 'GET' && pathname === '/api/firmware/status') {
    sendJson(res, 200, {
      available: info.available,
      repoDir: info.repoDir,
      keymapPath: info.keymapPath
    });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/firmware/read') {
    if (!info.available) {
      sendJson(res, 404, { ok: false, error: 'ファームウェアリポジトリが見つかりません。' });
      return true;
    }
    try {
      const keymapText = fs.readFileSync(info.keymapPath, 'utf8');
      const confText = fs.existsSync(info.confPath) ? fs.readFileSync(info.confPath, 'utf8') : '';
      sendJson(res, 200, {
        ok: true,
        filename: path.basename(info.keymapPath),
        keymapPath: info.keymapPath,
        keymapText,
        confText
      });
    } catch (e) {
      sendJson(res, 500, { ok: false, error: e?.message || String(e) });
    }
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/firmware/update-combos') {
    if (!info.available) {
      sendJson(res, 404, { ok: false, error: 'ファームウェアリポジトリが見つかりません。' });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const combos = Array.isArray(body.combos) ? body.combos.slice(0, 16) : [];
      const lines = [
        'combos {',
        '        compatible = "zmk,runtime-combos";'
      ];
      combos.forEach((c, idx) => {
        const rawName = String(c.name || `combo_${idx}`).replace(/[^a-zA-Z0-9_]/g, '_') || `combo_${idx}`;
        const safeName = /^[0-9]/.test(rawName) ? `c_${rawName}` : rawName;
        const positions = Array.isArray(c.positions)
          ? c.positions.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 0 && n < 40)
          : [];
        if (positions.length < 2) return;
        const timeoutMs = Math.max(10, Math.min(500, Number(c.timeoutMs) || 50));
        const bindingZmk = String(c.bindingZmk || '&kp ESCAPE').replace(/[<>]/g, '').trim();
        const enabled = c.enabled !== false;
        const layerList = !enabled
          ? [31]
          : Array.isArray(c.layers) && c.layers.length > 0
            ? c.layers.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 0 && n <= 30)
            : [];

        lines.push('');
        lines.push(`        ${safeName} {`);
        lines.push(`            timeout-ms = <${timeoutMs}>;`);
        lines.push(`            key-positions = <${positions.join(' ')}>;`);
        lines.push(`            bindings = <${bindingZmk}>;`);
        if (layerList.length > 0) {
          lines.push(`            layers = <${layerList.join(' ')}>;`);
        }
        if (c.slowRelease) {
          lines.push(`            slow-release;`);
        }
        if (Number(c.requirePriorIdleMs) >= 0) {
          lines.push(`            require-prior-idle-ms = <${Number(c.requirePriorIdleMs)}>;`);
        }
        lines.push(`        };`);
      });
      lines.push('    };');

      const currentText = fs.readFileSync(info.keymapPath, 'utf8');
      const nextText = replaceCombosBlockInKeymap(currentText, lines.join('\n'));
      fs.writeFileSync(info.keymapPath, nextText, 'utf8');
      sendJson(res, 200, { ok: true, keymapPath: info.keymapPath, count: combos.length });
    } catch (e) {
      sendJson(res, 500, { ok: false, error: e?.message || String(e) });
    }
    return true;
  }

  return false;
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || '/', `http://127.0.0.1:${port}`);
  if (req.method === 'OPTIONS' && (urlObj.pathname.startsWith('/api/ble/') || urlObj.pathname.startsWith('/api/firmware/'))) {
    res.writeHead(204, CORS_HEADERS);
    res.end();
    return;
  }
  if (urlObj.pathname.startsWith('/api/ble/')) {
    const handled = await handleBleApi(req, res, urlObj);
    if (handled) return;
  }
  if (urlObj.pathname.startsWith('/api/firmware/')) {
    const handled = await handleFirmwareApi(req, res, urlObj);
    if (handled) return;
  }

  const urlPath = urlObj.pathname;
  const relPath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const fullPath = path.resolve(srcDir, relPath);
  if (!fullPath.startsWith(srcDir)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(fullPath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(fullPath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
});

const shouldOpenBrowser = process.argv.includes('--open');

function openBrowserUrl(url) {
  if (process.platform === 'win32') {
    execFile('cmd.exe', ['/c', 'start', '', url], { windowsHide: true }, () => {});
  } else if (process.platform === 'darwin') {
    execFile('open', [url], () => {});
  } else {
    execFile('xdg-open', [url], () => {});
  }
}

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    const url = `http://127.0.0.1:${port}`;
    console.log(`Server is already running at ${url}`);
    if (shouldOpenBrowser) openBrowserUrl(url);
    process.exit(0);
  }
  console.error('Server error:', err);
  process.exit(1);
});

server.listen(port, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${port}`;
  console.log(`ZMK Dual-Trackball Studio running at ${url}`);
  console.log('Keep this window open while using the app. Press Ctrl+C to stop.');
  if (isWinBleBridgeAvailable()) {
    console.log('Windows native WinRT BLE bridge enabled (/api/ble/*)');
    // Warm up compiler cache asynchronously on startup
    ensureWinBleBridgeExe().catch(() => {});
  }
  if (shouldOpenBrowser) {
    openBrowserUrl(url);
  }
});
