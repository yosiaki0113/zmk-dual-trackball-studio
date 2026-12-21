import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(__dirname, '..', 'src');
const port = Number(process.env.PORT || 3456);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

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

function sendJson(res, status, obj) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(obj));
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
  if (shouldOpenBrowser) {
    openBrowserUrl(url);
  }
});
