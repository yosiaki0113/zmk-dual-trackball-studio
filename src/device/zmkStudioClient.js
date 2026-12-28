/**
 * ZMK Studio RPC Client (Web Serial)
 * Connects directly to ZMK Studio-enabled keyboards (CONFIG_ZMK_STUDIO=y),
 * reads layers/bindings/behaviors, and saves modified parts back to Flash (NVS).
 */

import { L } from '../i18n.js';
import {
  FrameDecoder,
  LOCK_STATE,
  META_ERROR_NAMES,
  decodeStudioResponse,
  encodeFrame,
  encodeStudioRequest
} from './zmkProto.js';
import {
  RIP_SUBSYSTEM_ID,
  RIP_WRITE_MODE,
  decodeRipNotification,
  decodeRipResponse,
  encodeRipRequest
} from './ripProto.js';
import {
  RT_COMBOS_SUBSYSTEM_ID,
  RT_HOLDTAP_SUBSYSTEM_ID,
  RT_MACROS_SUBSYSTEM_ID,
  decodeRtCombosResponse,
  decodeRtHoldTapResponse,
  decodeRtMacrosResponse,
  encodeRtCombosRequest,
  encodeRtHoldTapRequest,
  encodeRtMacrosRequest
} from './runtimeConfigProto.js';
import {
  CS_WRITE_MODE,
  CUSTOM_SETTINGS_SUBSYSTEM_ID,
  PYURON_COMBOS_SUBSYSTEM_ID,
  PYURON_COMBO_SLOTS,
  PYURON_DZ_SUBSYSTEM_ID,
  PYURON_GEST_SUBSYSTEM_ID,
  PYURON_LED_SUBSYSTEM_ID,
  PYURON_TBPROF_SUBSYSTEM_ID,
  decodeCustomSettingsResponse,
  decodeGestureBlob,
  decodeGestureExtBlob,
  decodePyuronComboBlob,
  decodeTrackballProfileBlob,
  encodeCustomSettingsRequest,
  encodeGestureBlob,
  encodeGestureExtBlob,
  encodePyuronComboBlob,
  encodeTrackballProfileBlob
} from './customSettingsProto.js';
import {
  appBindingToDeviceBinding,
  buildBehaviorRoleMap,
  deviceBindingToAppBinding
} from '../keymap/hidUsage.js';
import { formatBindingZmk } from '../keymap/keycodes.js';
import { layoutForKeyCount } from '../keymap/layout.js';

// ZMK Studio BLE GATT Service & RPC Characteristic UUIDs
export const ZMK_STUDIO_SERVICE_UUID = '00000000-0196-6107-c967-c5cfb1c2482a';
export const ZMK_STUDIO_CHAR_UUID = '00000001-0196-6107-c967-c5cfb1c2482a';
export const BATTERY_SERVICE_UUID = 0x180f;

// Firmware add-on (zmk-config src/battery_studio_rpc.c) that answers battery
// levels over Studio RPC over USB or BLE.
export const PYURON_BATT_SUBSYSTEM_ID = 'pyuron_batt';
const RPC_BATTERY_POLL_MS = 10000;
let skipPermittedBleOnce = false;

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('timeout')), ms);
    })
  ]).finally(() => clearTimeout(timer));
}

/**
 * Decodes the "pyuron_batt" payload:
 *   [version=1, central %, n, peripheral 0 %, ..., optional chg_mask]
 * where chg_mask bit 0 = central charging, bit 1+i = peripheral i charging.
 * Returns null for unknown formats.
 */
export function decodePyuronBatteryPayload(bytes) {
  if (!bytes || bytes.length < 3 || bytes[0] !== 1) return null;
  const n = bytes[2];
  const hasChgMask = bytes.length >= 4 + n;
  const chgMask = hasChgMask ? bytes[3 + n] : 0;
  const centralEntry = { label: '', level: bytes[1] };
  if (hasChgMask) centralEntry.charging = (chgMask & 1) !== 0;
  const entries = [centralEntry];
  for (let i = 0; i < n && 3 + i < bytes.length; i++) {
    const pEntry = { label: `Peripheral ${i}`, level: bytes[3 + i] };
    if (hasChgMask) pEntry.charging = (chgMask & (1 << (1 + i))) !== 0;
    entries.push(pEntry);
  }
  return entries;
}

/**
 * Sorts battery level readings ({ label, level, charging? } in GATT order) into the
 * central half and the split peripherals. Readings labelled "Peripheral <n>"
 * go to peripheral n; the first unlabelled one is the central half.
 * A peripheral that reports 0 has not sent a level yet, so it is unknown (null).
 */
export function classifyBatteryLevels(entries) {
  const result = { central: null, peripherals: [] };
  const hasCharging = (entries || []).some((e) => e && e.charging !== undefined);
  if (hasCharging) {
    result.centralCharging = false;
    result.peripheralsCharging = [];
  }
  const unlabelled = [];
  for (const e of entries || []) {
    const raw = Number(e?.level);
    const level = Number.isFinite(raw) ? Math.max(0, Math.min(100, Math.round(raw))) : null;
    const chg = Boolean(e?.charging);
    const m = /peripheral\s*(\d+)/i.exec(String(e?.label || ''));
    if (m) {
      const idx = Number(m[1]);
      result.peripherals[idx] = level === 0 ? null : level;
      if (hasCharging) result.peripheralsCharging[idx] = level === 0 ? false : chg;
    } else {
      unlabelled.push({ level, chg });
    }
  }
  if (unlabelled.length > 0) {
    const first = unlabelled.shift();
    result.central = first.level;
    if (hasCharging) result.centralCharging = first.chg;
  }
  // Without descriptors (some stacks hide them), extra levels are peripherals in order.
  for (const item of unlabelled) {
    let idx = 0;
    while (result.peripherals[idx] !== undefined) idx++;
    result.peripherals[idx] = item.level;
    if (hasCharging) result.peripheralsCharging[idx] = item.chg;
  }
  for (let i = 0; i < result.peripherals.length; i++) {
    if (result.peripherals[i] === undefined) result.peripherals[i] = null;
    if (hasCharging && result.peripheralsCharging[i] === undefined) result.peripheralsCharging[i] = false;
  }
  return result;
}

export function checkTransportSupport() {
  const isSecure = typeof window !== 'undefined' ? window.isSecureContext : false;
  const hasSerial = typeof navigator !== 'undefined' && 'serial' in navigator;
  const hasBle = typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  return { isSecure, hasSerial, hasBle };
}

const WIN_BLE_BRIDGE_ORIGIN = 'http://127.0.0.1:3456';

function resolveWinBleBaseUrl() {
  if (typeof window === 'undefined' || !window.location) return '';
  const { hostname, protocol } = window.location;
  if (protocol === 'http:' && (hostname === '127.0.0.1' || hostname === 'localhost')) return '';
  if (protocol === 'https:' || protocol === 'http:') return WIN_BLE_BRIDGE_ORIGIN;
  return '';
}

export async function checkWinBleBridge() {
  const base = resolveWinBleBaseUrl();
  if (typeof window !== 'undefined' && window.location?.protocol === 'file:') {
    return { available: false, baseUrl: '' };
  }
  try {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = ctrl ? setTimeout(() => ctrl.abort(), 900) : null;
    const res = await fetch(`${base}/api/ble/status`, { cache: 'no-store', signal: ctrl?.signal });
    if (t) clearTimeout(t);
    if (!res.ok) return { available: false, baseUrl: '' };
    const data = await res.json();
    return { available: Boolean(data?.available), baseUrl: base };
  } catch {
    return { available: false, baseUrl: '' };
  }
}

export async function listWinBleDevices() {
  const base = resolveWinBleBaseUrl();
  const res = await fetch(`${base}/api/ble/devices`, { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok || !data?.ok) {
    throw new ZmkRpcError(data?.error || L('Windows Bluetoothデバイスの取得に失敗しました。', 'Failed to list Windows Bluetooth devices.'), 'WIN_BLE_LIST_FAIL');
  }
  return Array.isArray(data.devices) ? data.devices : [];
}

function bytesToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function checkLocalFirmwareRepo() {
  if (typeof window === 'undefined' || !window.location || window.location.protocol === 'file:') {
    return { available: false };
  }
  try {
    const res = await fetch('/api/firmware/status', { cache: 'no-store' });
    if (!res.ok) return { available: false };
    return await res.json();
  } catch {
    return { available: false };
  }
}

export async function loadLocalFirmwareRepo() {
  const res = await fetch('/api/firmware/read', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok || !data?.ok) {
    throw new ZmkRpcError(data?.error || L('ファームウェアリポジトリの読み込みに失敗しました。', 'Failed to read the firmware repository.'), 'FW_READ_ERROR');
  }
  return data;
}

export async function writeLocalFirmwareComboPositions(combos) {
  const res = await fetch('/api/firmware/update-combos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ combos })
  });
  const data = await res.json();
  if (!res.ok || !data?.ok) {
    throw new ZmkRpcError(data?.error || L('ファームウェアリポジトリの更新に失敗しました。', 'Failed to update the firmware repository.'), 'FW_WRITE_ERROR');
  }
  return data;
}

export class ZmkRpcError extends Error {
  constructor(message, code = 'RPC_ERROR') {
    super(message);
    this.code = code;
  }
}

export class ZmkStudioClient {
  constructor(callbacks = {}) {
    this.onNotification = callbacks.onNotification || (() => {});
    this.onDisconnect = callbacks.onDisconnect || (() => {});
    this.onBattery = callbacks.onBattery || (() => {});
    this._internalNotifListeners = new Set();

    // { central, peripherals[] } in percent, or null until a level is read.
    this.battery = null;
    this.batteryError = '';
    this._batteryStop = null;

    this.transportType = null; // 'serial'
    this.label = '';
    this.connected = false;
    this._writeFn = null;
    this._closeFn = null;
    this._decoder = new FrameDecoder();
    this._nextRequestId = 1;
    this._pending = new Map();
    this._rpcQueue = Promise.resolve();
  }

  async connectSerial() {
    const { hasSerial } = checkTransportSupport();
    if (!hasSerial) {
      throw new ZmkRpcError(
        L('このブラウザは Web Serial API に非対応です（Chrome / Edge を使用し、http://127.0.0.1:3456 または https:// で開いてください）。', 'This browser does not support the Web Serial API. Use Chrome / Edge and open the page at http://127.0.0.1:3456 or https://.'),
        'UNSUPPORTED'
      );
    }

    const port = await navigator.serial.requestPort({});
    await port.open({ baudRate: 12500 }).catch((e) => {
      if (e?.name === 'NetworkError') {
        throw new ZmkRpcError(
          L('シリアルポートを開けませんでした。他のアプリ（ZMK Studio等）が接続中ではないか確認してください。', 'Could not open the serial port. Check that no other app (such as ZMK Studio) is connected.'),
          'PORT_BUSY'
        );
      }
      throw e;
    });

    const info = port.getInfo();
    this.label = info.usbVendorId
      ? `USB (${info.usbVendorId.toString(16)}:${(info.usbProductId || 0).toString(16)})`
      : 'USB Serial';
    this.transportType = 'serial';
    this.connected = true;
    this._decoder = new FrameDecoder();

    const writer = port.writable.getWriter();
    const reader = port.readable.getReader();
    let closed = false;

    this._writeFn = async (bytes) => {
      await writer.write(bytes);
    };

    this._closeFn = async () => {
      if (closed) return;
      closed = true;
      try { await reader.cancel(); } catch {}
      try { reader.releaseLock(); } catch {}
      try { writer.releaseLock(); } catch {}
      try { await port.close(); } catch {}
    };

    // Start read loop
    (async () => {
      try {
        while (!closed) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value && value.length > 0) {
            this._handleIncomingBytes(value);
          }
        }
      } catch {
        // port disconnected
      } finally {
        if (!closed) {
          this.connected = false;
          this._rejectAllPending(L('キーボードとのUSB接続が切断されました。', 'The USB connection to the keyboard was lost.'));
          this._stopBatteryMonitor();
          this.onDisconnect();
        }
      }
    })();

    return this.label;
  }

  async _findPermittedBleDevice() {
    if (typeof navigator === 'undefined' || !navigator.bluetooth || typeof navigator.bluetooth.getDevices !== 'function') {
      return { device: null, tried: false };
    }
    let devices = [];
    try { devices = await navigator.bluetooth.getDevices(); } catch { return { device: null, tried: false }; }
    let tried = false;
    for (const d of devices) {
      if (!d?.gatt) continue;
      tried = true;
      try {
        await withTimeout(d.gatt.connect(), 8000);
        await withTimeout(d.gatt.getPrimaryService(ZMK_STUDIO_SERVICE_UUID), 5000);
        return { device: d, tried };
      } catch {
        try { if (d.gatt.connected) d.gatt.disconnect(); } catch {}
      }
    }
    return { device: null, tried };
  }

  async connectBle(options = {}) {
    const { isSecure, hasBle } = checkTransportSupport();
    if (!isSecure || !hasBle) {
      throw new ZmkRpcError(
        L('Web Bluetooth は Chrome / Edge のセキュアコンテキスト（https:// または http://127.0.0.1:3456）でのみ利用できます。', 'Web Bluetooth only works in Chrome / Edge in a secure context (https:// or http://127.0.0.1:3456).'),
        'UNSUPPORTED'
      );
    }

    const requestOpts = options.acceptAll
      ? {
          acceptAllDevices: true,
          optionalServices: [ZMK_STUDIO_SERVICE_UUID, BATTERY_SERVICE_UUID]
        }
      : {
          filters: [{ services: [ZMK_STUDIO_SERVICE_UUID] }],
          optionalServices: [ZMK_STUDIO_SERVICE_UUID, BATTERY_SERVICE_UUID]
        };

    let dev = null;
    if (!options.acceptAll && !skipPermittedBleOnce) {
      const found = await this._findPermittedBleDevice();
      if (found.device) {
        dev = found.device;
      } else if (found.tried) {
        skipPermittedBleOnce = true;
        throw new ZmkRpcError(
          L('前回接続したキーボードに再接続できませんでした。電源とBluetoothプロファイルを確認し、もう一度「Bluetooth接続」を押すとデバイス一覧が開きます。', 'Could not reconnect to the last keyboard. Check power and Bluetooth profile, then click Bluetooth again to open the device list.'),
          'RECONNECT_FAILED'
        );
      }
    }
    skipPermittedBleOnce = false;
    if (!dev) {
      dev = await navigator.bluetooth.requestDevice(requestOpts);
    }

    if (!dev.gatt) {
      throw new ZmkRpcError(L('GATT サーバーが利用できません。', 'The GATT server is not available.'), 'NO_GATT');
    }
    if (!dev.gatt.connected) {
      await dev.gatt.connect();
    }

    const svc = await dev.gatt.getPrimaryService(ZMK_STUDIO_SERVICE_UUID);
    const char = await svc.getCharacteristic(ZMK_STUDIO_CHAR_UUID);

    try { await char.stopNotifications(); } catch {}
    await char.startNotifications();

    this.label = dev.name || 'BLE ZMK Keyboard';
    this.transportType = 'ble';
    this.connected = true;
    this._decoder = new FrameDecoder();

    const onValue = (ev) => {
      const buf = ev.target?.value?.buffer;
      if (buf) this._handleIncomingBytes(new Uint8Array(buf));
    };
    const onGattDisc = () => {
      this._stopBatteryMonitor();
      char.removeEventListener('characteristicvaluechanged', onValue);
      dev.removeEventListener('gattserverdisconnected', onGattDisc);
      this.connected = false;
      this._rejectAllPending(L('Bluetooth接続が切断されました。', 'The Bluetooth connection was lost.'));
      this.onDisconnect();
    };

    char.addEventListener('characteristicvaluechanged', onValue);
    dev.addEventListener('gattserverdisconnected', onGattDisc);

    // Serialize BLE GATT writes in 20-byte chunks (minimum BLE ATT MTU)
    let writeQueue = Promise.resolve();
    this._writeFn = (bytes) => {
      const run = async () => {
        const CHUNK = 20;
        for (let off = 0; off < bytes.length; off += CHUNK) {
          const slice = bytes.subarray(off, Math.min(off + CHUNK, bytes.length));
          if (typeof char.writeValueWithoutResponse === 'function' && char.properties?.writeWithoutResponse) {
            await char.writeValueWithoutResponse(slice);
          } else if (typeof char.writeValueWithResponse === 'function') {
            await char.writeValueWithResponse(slice);
          } else {
            await char.writeValue(slice);
          }
        }
      };
      writeQueue = writeQueue.then(run, run);
      return writeQueue;
    };

    this._closeFn = async () => {
      char.removeEventListener('characteristicvaluechanged', onValue);
      dev.removeEventListener('gattserverdisconnected', onGattDisc);
      try { await char.stopNotifications(); } catch {}
      try { if (dev.gatt?.connected) dev.gatt.disconnect(); } catch {}
    };

    return this.label;
  }

  async connectWinBle(deviceId, fallbackName = 'BLE ZMK Keyboard') {
    const base = resolveWinBleBaseUrl();
    const res = await fetch(`${base}/api/ble/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok || !data?.sessionId) {
      throw new ZmkRpcError(data?.error || L('Windows Bluetoothブリッジ接続に失敗しました。', 'Failed to connect via Windows Bluetooth bridge.'), 'WIN_BLE_CONNECT_FAIL');
    }

    const sessionId = data.sessionId;
    this.label = data.name || fallbackName;
    this.transportType = 'ble';
    this.connected = true;
    this._decoder = new FrameDecoder();

    const es = new EventSource(`${base}/api/ble/events?sessionId=${encodeURIComponent(sessionId)}`);
    let closed = false;

    es.addEventListener('data', (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg?.b64) this._handleIncomingBytes(base64ToBytes(msg.b64));
      } catch { /* ignore */ }
    });

    es.addEventListener('disconnect', () => {
      if (closed) return;
      closed = true;
      try { es.close(); } catch {}
      this._stopBatteryMonitor();
      this.connected = false;
      this._rejectAllPending(L('Bluetooth接続が切断されました。', 'The Bluetooth connection was lost.'));
      this.onDisconnect();
    });

    let writeQueue = Promise.resolve();
    this._writeFn = (bytes) => {
      const run = async () => {
        const wRes = await fetch(`${base}/api/ble/write`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, b64: bytesToBase64(bytes) })
        });
        if (!wRes.ok) {
          const wData = await wRes.json().catch(() => ({}));
          throw new ZmkRpcError(wData?.error || 'BLE write failed', 'WIN_BLE_WRITE_FAIL');
        }
      };
      writeQueue = writeQueue.then(run, run);
      return writeQueue;
    };

    this._closeFn = async () => {
      if (closed) return;
      closed = true;
      try { es.close(); } catch {}
      try {
        await fetch(`${base}/api/ble/disconnect`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId })
        });
      } catch {}
    };

    return this.label;
  }

  _setBatteryEntries(entries) {
    const next = classifyBatteryLevels(entries);
    if (next.central === null && next.peripherals.length === 0) return;
    const prev = this.battery;
    this.battery = next;
    if (JSON.stringify(prev) !== JSON.stringify(next)) this.onBattery(next);
  }

  /**
   * Starts polling battery levels via the firmware's "pyuron_batt" Studio RPC
   * subsystem over USB.
   */
  async startBatteryMonitor() {
    if (!this.connected || this._batteryStop) return;
    await this._startRpcBatteryMonitor();
  }

  // Works on every transport when the firmware has the "pyuron_batt" subsystem.
  async _startRpcBatteryMonitor() {
    const subsystems = await this.listCustomSubsystems();
    const sub = subsystems.find((x) => x.identifier === PYURON_BATT_SUBSYSTEM_ID);
    if (!sub) return false;
    const readOnce = async () => {
      const bytes = await this.callCustomSubsystem(sub.index, new Uint8Array([1]), 3000);
      const entries = decodePyuronBatteryPayload(bytes);
      if (!entries) throw new Error('unknown battery payload');
      this.batteryError = '';
      this._setBatteryEntries(entries);
    };
    try {
      await readOnce();
    } catch {
      return false;
    }
    let stopped = false;
    const timer = setInterval(() => {
      if (!stopped && this.connected) readOnce().catch(() => {});
    }, RPC_BATTERY_POLL_MS);
    this._batteryStop = () => {
      stopped = true;
      clearInterval(timer);
    };
    return true;
  }

  _stopBatteryMonitor() {
    if (this._batteryStop) {
      this._batteryStop();
      this._batteryStop = null;
    }
  }

  async disconnect() {
    this._stopBatteryMonitor();
    this.connected = false;
    this._rejectAllPending(L('切断しました。', 'Disconnected.'));
    if (this._closeFn) {
      await this._closeFn();
      this._closeFn = null;
    }
    this._writeFn = null;
  }

  _rejectAllPending(reason) {
    for (const [, p] of this._pending) {
      clearTimeout(p.timer);
      p.reject(new ZmkRpcError(reason, 'DISCONNECTED'));
    }
    this._pending.clear();
  }

  _handleIncomingBytes(chunk) {
    const frames = this._decoder.push(chunk);
    for (const frame of frames) {
      let decoded;
      try {
        decoded = decodeStudioResponse(frame);
      } catch {
        continue;
      }
      if (decoded.notification) {
        for (const fn of this._internalNotifListeners) {
          try { fn(decoded.notification); } catch { /* ignore internal listener error */ }
        }
        this.onNotification(decoded.notification);
      }
      if (decoded.requestResponse) {
        const rr = decoded.requestResponse;
        const entry = this._pending.get(rr.requestId);
        if (entry) {
          this._pending.delete(rr.requestId);
          clearTimeout(entry.timer);
          if (rr.meta?.noResponse) {
            entry.reject(new ZmkRpcError(L('デバイスから応答がありません', 'No response from the device'), 'NO_RESPONSE'));
          } else if (rr.meta?.simpleError !== undefined) {
            const errName = META_ERROR_NAMES[rr.meta.simpleError] || `ERR_${rr.meta.simpleError}`;
            entry.reject(new ZmkRpcError(L(`ZMK Studio エラー: ${errName}`, `ZMK Studio error: ${errName}`), errName));
          } else {
            entry.resolve(rr);
          }
        }
      }
    }
  }

  callRpc(reqPayload, timeoutMs = 8000) {
    const run = async () => {
      if (!this.connected || !this._writeFn) {
        throw new ZmkRpcError(L('キーボードに接続されていません。', 'Not connected to a keyboard.'), 'NOT_CONNECTED');
      }
      const requestId = this._nextRequestId++;
      const payload = encodeStudioRequest({ ...reqPayload, requestId });
      const framed = encodeFrame(payload);

      return await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          this._pending.delete(requestId);
          reject(new ZmkRpcError(L('通信がタイムアウトしました。', 'The request timed out.'), 'TIMEOUT'));
        }, timeoutMs);

        this._pending.set(requestId, { resolve, reject, timer });
        this._writeFn(framed).catch((err) => {
          this._pending.delete(requestId);
          clearTimeout(timer);
          reject(err);
        });
      });
    };

    const next = this._rpcQueue.then(run, run);
    this._rpcQueue = next.catch(() => {});
    return next;
  }

  async getDeviceInfo() {
    const res = await this.callRpc({ core: { getDeviceInfo: true } });
    const info = res.core?.getDeviceInfo || { name: this.label, serialNumber: new Uint8Array(0) };
    const serialHex = Array.from(info.serialNumber || [])
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return { name: info.name || this.label, serialHex };
  }

  async getLockState() {
    const res = await this.callRpc({ core: { getLockState: true } });
    return res.core?.getLockState ?? LOCK_STATE.LOCKED;
  }

  async fetchBehaviorCatalog() {
    const listRes = await this.callRpc({ behaviors: { listAllBehaviors: true } });
    const ids = listRes.behaviors?.listAllBehaviors?.behaviors || [];
    const detailsList = [];
    for (const id of ids) {
      const detRes = await this.callRpc({ behaviors: { getBehaviorDetails: { behaviorId: id } } });
      if (detRes.behaviors?.getBehaviorDetails) {
        detailsList.push(detRes.behaviors.getBehaviorDetails);
      }
    }
    return {
      list: detailsList,
      ...buildBehaviorRoleMap(detailsList)
    };
  }

  async getPhysicalLayouts() {
    const res = await this.callRpc({ keymap: { getPhysicalLayouts: true } });
    return res.keymap?.getPhysicalLayouts || { activeLayoutIndex: 0, layouts: [] };
  }

  async getKeymap() {
    const res = await this.callRpc({ keymap: { getKeymap: true } });
    return res.keymap?.getKeymap || { layers: [], availableLayers: 0, maxLayerNameLength: 16 };
  }

  async checkUnsavedChanges() {
    const res = await this.callRpc({ keymap: { checkUnsavedChanges: true } });
    return Boolean(res.keymap?.checkUnsavedChanges);
  }

  async setLayerBinding(layerId, keyPosition, binding) {
    const res = await this.callRpc({
      keymap: { setLayerBinding: { layerId, keyPosition, binding } }
    });
    const code = res.keymap?.setLayerBinding ?? 0;
    if (code !== 0) {
      throw new ZmkRpcError(L(`キー設定の反映に失敗しました (code=${code})`, `Failed to apply the key setting (code=${code})`), `SET_BINDING_${code}`);
    }
    return true;
  }

  async setLayerProps(layerId, name) {
    const res = await this.callRpc({
      keymap: { setLayerProps: { layerId, name } }
    });
    const code = res.keymap?.setLayerProps ?? 0;
    if (code !== 0) {
      throw new ZmkRpcError(L(`レイヤー名の変更に失敗しました (code=${code})`, `Failed to rename the layer (code=${code})`), `SET_LAYER_PROPS_${code}`);
    }
    return true;
  }

  async addLayer() {
    const res = await this.callRpc({ keymap: { addLayer: {} } });
    if (res.keymap?.addLayer?.err) {
      throw new ZmkRpcError(L(`レイヤー追加に失敗しました (err=${res.keymap.addLayer.err})`, `Failed to add the layer (err=${res.keymap.addLayer.err})`));
    }
    return res.keymap?.addLayer?.ok;
  }

  async removeLayer(layerIndex) {
    const res = await this.callRpc({ keymap: { removeLayer: { layerIndex } } });
    if (res.keymap?.removeLayer?.err) {
      throw new ZmkRpcError(L(`レイヤー削除に失敗しました (err=${res.keymap.removeLayer.err})`, `Failed to remove the layer (err=${res.keymap.removeLayer.err})`));
    }
    return true;
  }

  async saveChanges() {
    const res = await this.callRpc({ keymap: { saveChanges: true } }, 15000);
    const sc = res.keymap?.saveChanges;
    if (sc?.err) {
      throw new ZmkRpcError(L(`フラッシュ保存に失敗しました (err=${sc.err})`, `Failed to save to flash (err=${sc.err})`), `SAVE_${sc.err}`);
    }
    return Boolean(sc?.ok ?? true);
  }

  async discardChanges() {
    const res = await this.callRpc({ keymap: { discardChanges: true } });
    return Boolean(res.keymap?.discardChanges);
  }

  // --- ZMK Custom RPC Subsystems (e.g. cormoran_rip Runtime Input Processor) ---

  async listCustomSubsystems() {
    try {
      const res = await this.callRpc({ custom: { listCustomSubsystems: {} } }, 3000);
      return res.custom?.listCustomSubsystems?.subsystems || [];
    } catch {
      // Standard mainline ZMK without custom RPC returns RPC_NOT_FOUND
      return [];
    }
  }

  async callCustomSubsystem(subsystemIndex, payloadBytes, timeoutMs = 8000) {
    const res = await this.callRpc({
      custom: { call: { subsystemIndex, payload: payloadBytes } }
    }, timeoutMs);
    return res.custom?.call?.payload || new Uint8Array(0);
  }

  async detectCustomSubsystems() {
    const subsystems = await this.listCustomSubsystems();
    const find = (id) => subsystems.find((s) => s.identifier === id) || null;
    const rip = find(RIP_SUBSYSTEM_ID);
    const combos = find(RT_COMBOS_SUBSYSTEM_ID);
    const macros = find(RT_MACROS_SUBSYSTEM_ID);
    const holdtap = find(RT_HOLDTAP_SUBSYSTEM_ID);
    const customSettings = find(CUSTOM_SETTINGS_SUBSYSTEM_ID);
    const pyuronLed = find(PYURON_LED_SUBSYSTEM_ID);
    const pyuronDz = find(PYURON_DZ_SUBSYSTEM_ID);
    const pyuronTbProf = find(PYURON_TBPROF_SUBSYSTEM_ID);
    const pyuronGest = find(PYURON_GEST_SUBSYSTEM_ID);
    const pyuronCombos = find(PYURON_COMBOS_SUBSYSTEM_ID);
    return {
      rip: { supported: Boolean(rip), subsystemIndex: rip ? rip.index : null },
      combos: { supported: Boolean(combos), subsystemIndex: combos ? combos.index : null },
      pyuronCombos: {
        supported: Boolean(customSettings && pyuronCombos),
        csSubsystemIndex: customSettings ? customSettings.index : null,
        combosSubsystemIndex: pyuronCombos ? pyuronCombos.index : null
      },
      macros: { supported: Boolean(macros), subsystemIndex: macros ? macros.index : null },
      holdtap: { supported: Boolean(holdtap), subsystemIndex: holdtap ? holdtap.index : null },
      layerLed: {
        supported: Boolean(customSettings && pyuronLed),
        csSubsystemIndex: customSettings ? customSettings.index : null,
        ledSubsystemIndex: pyuronLed ? pyuronLed.index : null
      },
      deadzone: {
        supported: Boolean(customSettings && pyuronDz),
        csSubsystemIndex: customSettings ? customSettings.index : null,
        dzSubsystemIndex: pyuronDz ? pyuronDz.index : null
      },
      tbProf: {
        supported: Boolean(customSettings && pyuronTbProf),
        csSubsystemIndex: customSettings ? customSettings.index : null,
        profSubsystemIndex: pyuronTbProf ? pyuronTbProf.index : null
      },
      gestures: {
        supported: Boolean(customSettings && pyuronGest),
        csSubsystemIndex: customSettings ? customSettings.index : null,
        gestSubsystemIndex: pyuronGest ? pyuronGest.index : null
      },
      allSubsystems: subsystems
    };
  }

  async detectRipSubsystem() {
    const det = await this.detectCustomSubsystems();
    return {
      supported: det.rip.supported,
      subsystemIndex: det.rip.subsystemIndex,
      allSubsystems: det.allSubsystems
    };
  }

  async callRip(subsystemIndex, ripReq, timeoutMs = 8000) {
    const reqBytes = encodeRipRequest(ripReq);
    const respBytes = await this.callCustomSubsystem(subsystemIndex, reqBytes, timeoutMs);
    const decoded = decodeRipResponse(respBytes);
    if (decoded.error) {
      throw new ZmkRpcError(decoded.error.message || 'RIP RPC Error', 'RIP_ERROR');
    }
    return decoded;
  }

  async fetchRipProcessors(subsystemIndex, maxCount = 16) {
    const processors = [];
    for (let id = 0; id < maxCount; id++) {
      try {
        const res = await this.callRip(subsystemIndex, { getInputProcessor: { id } }, 3000);
        if (res.getInputProcessor?.processor) {
          processors.push(res.getInputProcessor.processor);
        } else {
          break;
        }
      } catch {
        break;
      }
    }

    // Workaround for upstream cormoran_rip: handle_get_input_processor omits
    // xy_to_scroll_enabled and xy_swap_enabled, whereas list_input_processors
    // emits InputProcessorChangedNotification via input_processor_listener with
    // all persistent fields populated (the true mode when no key is pressed).
    if (processors.length > 0) {
      const byId = new Map(processors.map((p) => [p.id, p]));
      const seen = new Set();
      let resolveDone;
      const donePromise = new Promise((resolve) => { resolveDone = resolve; });
      const listener = (notif) => {
        const cn = notif?.custom?.customNotification;
        if (!cn || cn.subsystemIndex !== subsystemIndex) return;
        try {
          const ripNotif = decodeRipNotification(cn.payload);
          const proc = ripNotif.inputProcessorChanged?.processor;
          if (!proc) return;
          if (byId.has(proc.id)) {
            Object.assign(byId.get(proc.id), proc);
          } else {
            byId.set(proc.id, proc);
            processors.push(proc);
          }
          seen.add(proc.id);
          if (seen.size >= byId.size) resolveDone();
        } catch {
          // ignore malformed custom notification
        }
      };

      this._internalNotifListeners.add(listener);
      let timer = null;
      try {
        await this.callRip(subsystemIndex, { listInputProcessors: {} }, 3000);
        await Promise.race([
          donePromise,
          new Promise((resolve) => { timer = setTimeout(resolve, 800); })
        ]);
      } catch {
        // Fallback to getInputProcessor results if listInputProcessors fails
      } finally {
        if (timer) clearTimeout(timer);
        this._internalNotifListeners.delete(listener);
      }
      processors.sort((a, b) => a.id - b.id);
    }

    return processors;
  }

  async ripSetField(subsystemIndex, ripReq) {
    return await this.callRip(subsystemIndex, ripReq);
  }

  async ripSaveAll(subsystemIndex) {
    return await this.callRip(subsystemIndex, { saveAllSettings: {} }, 15000);
  }

  async ripDiscardAll(subsystemIndex) {
    return await this.callRip(subsystemIndex, { discardAllSettings: {} });
  }

  async ripResetProcessor(subsystemIndex, id) {
    return await this.callRip(subsystemIndex, { resetInputProcessor: { id } });
  }

  async ripResetAll(subsystemIndex) {
    return await this.callRip(subsystemIndex, { resetAllSettings: {} });
  }

  // --- ZMK Runtime Combos (zmk__combos) ---

  async callRtCombos(subsystemIndex, req, timeoutMs = 8000) {
    const respBytes = await this.callCustomSubsystem(subsystemIndex, encodeRtCombosRequest(req), timeoutMs);
    return decodeRtCombosResponse(respBytes);
  }

  async fetchRtCombos(subsystemIndex) {
    const cntRes = await this.callRtCombos(subsystemIndex, { count: true }, 4000);
    const count = cntRes.count?.count || 0;
    const combos = [];
    for (let i = 0; i < count; i++) {
      const g = await this.callRtCombos(subsystemIndex, { get: { index: i } }, 4000);
      if (g.get?.info?.found) {
        combos.push(g.get.info);
      }
    }
    return combos;
  }

  async setRtComboField(subsystemIndex, index, patch) {
    const res = await this.callRtCombos(subsystemIndex, { set: { index, ...patch } });
    if (res.set && !res.set.ok) {
      throw new ZmkRpcError(L(`コンボ #${index} の実機書き込みに失敗しました`, `Failed to write combo #${index} to the keyboard`), 'RT_COMBO_SET_FAIL');
    }
    return true;
  }

  async resetRtCombo(subsystemIndex, index) {
    const res = await this.callRtCombos(subsystemIndex, { reset: { index } });
    if (res.reset && !res.reset.ok) {
      throw new ZmkRpcError(L(`コンボ #${index} のリセットに失敗しました`, `Failed to reset combo #${index}`), 'RT_COMBO_RESET_FAIL');
    }
    return true;
  }

  // --- ZMK Runtime Macros (zmk__macros) ---

  async callRtMacros(subsystemIndex, req, timeoutMs = 8000) {
    const respBytes = await this.callCustomSubsystem(subsystemIndex, encodeRtMacrosRequest(req), timeoutMs);
    return decodeRtMacrosResponse(respBytes);
  }

  async fetchRtMacros(subsystemIndex, maxSlots = 16) {
    const slots = [];
    for (let slot = 0; slot < maxSlots; slot++) {
      const res = await this.callRtMacros(subsystemIndex, { getMacro: { slot } }, 4000);
      // Invalid slot returns fallback setMacro { ok: false, error: EINVAL }
      if (res.setMacro && !res.setMacro.ok) {
        break;
      }
      if (res.getMacro) {
        slots.push({ slot, steps: res.getMacro.steps || [] });
      } else {
        break;
      }
    }
    return slots;
  }

  async setRtMacro(subsystemIndex, slot, steps) {
    const res = await this.callRtMacros(subsystemIndex, { setMacro: { slot, steps } });
    if (!res.setMacro?.ok) {
      throw new ZmkRpcError(L(`マクロ Slot ${slot} の保存に失敗しました (err=${res.setMacro?.error ?? '?'})`, `Failed to save macro slot ${slot} (err=${res.setMacro?.error ?? '?'})`), 'RT_MACRO_SET_FAIL');
    }
    return true;
  }

  // --- ZMK Runtime Hold-Tap (zmk__holdtap) ---

  async callRtHoldTap(subsystemIndex, req, timeoutMs = 8000) {
    const respBytes = await this.callCustomSubsystem(subsystemIndex, encodeRtHoldTapRequest(req), timeoutMs);
    return decodeRtHoldTapResponse(respBytes);
  }

  async fetchRtHoldTaps(subsystemIndex) {
    const cntRes = await this.callRtHoldTap(subsystemIndex, { count: true }, 4000);
    const count = cntRes.count?.count || 0;
    const list = [];
    for (let slot = 0; slot < count; slot++) {
      const g = await this.callRtHoldTap(subsystemIndex, { get: { slot } }, 4000);
      if (g.get?.found) {
        list.push(g.get);
      }
    }
    return list;
  }

  async setRtHoldTap(subsystemIndex, slot, timing) {
    const res = await this.callRtHoldTap(subsystemIndex, {
      set: {
        slot,
        tappingTermMs: timing.tappingTermMs,
        quickTapMs: timing.quickTapMs,
        requirePriorIdleMs: timing.requirePriorIdleMs,
        flavor: timing.flavor
      }
    });
    if (!res.set?.ok) {
      throw new ZmkRpcError(L(`Hold-Tap Slot ${slot} の保存に失敗しました`, `Failed to save Hold-Tap slot ${slot}`), 'RT_HOLDTAP_SET_FAIL');
    }
    return true;
  }

  // --- Pyuron Runtime Layer LED (pyuron_led via cormoran_custom_settings) ---

  async callCustomSettings(csSubsystemIndex, req, timeoutMs = 8000) {
    const respBytes = await this.callCustomSubsystem(
      csSubsystemIndex,
      encodeCustomSettingsRequest(req),
      timeoutMs
    );
    const decoded = decodeCustomSettingsResponse(respBytes);
    if (decoded.error) {
      throw new ZmkRpcError(decoded.error.message || 'Custom Settings RPC Error', 'CS_ERROR');
    }
    return decoded;
  }

  async fetchLayerLedConfig(csSubsystemIndex, ledSubsystemIndex) {
    const getOne = async (key) => {
      const res = await this.callCustomSettings(csSubsystemIndex, {
        getSetting: { setting: { customSubsystemIndex: ledSubsystemIndex, key } }
      }, 4000);
      return res.getSetting?.setting || null;
    };
    const [modeS, blinkS, colorsS] = await Promise.all([
      getOne('mode'),
      getOne('blink_ms'),
      getOne('layer_colors')
    ]);
    const rawBytes = colorsS?.value?.bytesValue;
    const colors = [0, 1, 2, 3, 4, 5, 6, 7];
    if (rawBytes && rawBytes.length > 0) {
      for (let i = 0; i < Math.min(rawBytes.length, 16); i++) {
        colors[i] = rawBytes[i] & 0x07;
      }
    }
    return {
      mode: modeS?.value?.int32Value ?? 1,
      blinkMs: blinkS?.value?.int32Value ?? 250,
      colors,
      dirty: Boolean(modeS?.hasUnsavedValue || blinkS?.hasUnsavedValue || colorsS?.hasUnsavedValue)
    };
  }

  async writeLayerLedSetting(csSubsystemIndex, ledSubsystemIndex, key, value, mode = CS_WRITE_MODE.MEMORY) {
    return await this.callCustomSettings(csSubsystemIndex, {
      writeSetting: {
        setting: { customSubsystemIndex: ledSubsystemIndex, key },
        value,
        mode
      }
    }, 6000);
  }

  async saveLayerLedConfig(csSubsystemIndex, ledSubsystemIndex) {
    return await this.callCustomSettings(csSubsystemIndex, {
      saveSettings: { scope: { customSubsystemIndex: ledSubsystemIndex } }
    }, 15000);
  }

  async discardLayerLedConfig(csSubsystemIndex, ledSubsystemIndex) {
    return await this.callCustomSettings(csSubsystemIndex, {
      discardSettings: { scope: { customSubsystemIndex: ledSubsystemIndex } }
    }, 8000);
  }

  async resetLayerLedConfig(csSubsystemIndex, ledSubsystemIndex) {
    return await this.callCustomSettings(csSubsystemIndex, {
      resetSettings: { scope: { customSubsystemIndex: ledSubsystemIndex } }
    }, 10000);
  }

  async fetchDeadzoneConfig(csSubsystemIndex, dzSubsystemIndex) {
    const getOne = async (key) => {
      try {
        const res = await this.callCustomSettings(csSubsystemIndex, {
          getSetting: { setting: { customSubsystemIndex: dzSubsystemIndex, key } }
        }, 4000);
        return res.getSetting?.setting || null;
      } catch {
        return null;
      }
    };
    const [leftS, rightS, accelLS, accelRS, acurveLS, acurveRS] = await Promise.all([
      getOne('dz_l'),
      getOne('dz_r'),
      getOne('accel_l'),
      getOne('accel_r'),
      getOne('acurve_l'),
      getOne('acurve_r')
    ]);
    const unpackCurve = (packed, legacyAccel) => {
      const p = Number(packed ?? 0) | 0;
      if (p > 0) {
        return [
          Math.max(0, Math.min(100, p & 0x7F)),
          Math.max(0, Math.min(100, (p >> 7) & 0x7F)),
          Math.max(0, Math.min(100, (p >> 14) & 0x7F))
        ];
      }
      const a = Math.max(0, Math.min(100, Number(legacyAccel ?? 0)));
      if (a > 0) {
        return [Math.round(a * 7 / 40), Math.round(a * 21 / 40), a];
      }
      return [0, 0, 0];
    };
    const accelLeft = Math.max(0, Math.min(100, Number(accelLS?.value?.int32Value ?? 0)));
    const accelRight = Math.max(0, Math.min(100, Number(accelRS?.value?.int32Value ?? 0)));
    return {
      left: Math.max(0, Math.min(200, Number(leftS?.value?.int32Value ?? 0))),
      right: Math.max(0, Math.min(200, Number(rightS?.value?.int32Value ?? 0))),
      accelLeft,
      accelRight,
      curveSupported: Boolean(acurveLS || acurveRS),
      accelCurveLeft: unpackCurve(acurveLS?.value?.int32Value, accelLeft),
      accelCurveRight: unpackCurve(acurveRS?.value?.int32Value, accelRight),
      dirty: Boolean(
        leftS?.hasUnsavedValue || rightS?.hasUnsavedValue ||
        accelLS?.hasUnsavedValue || accelRS?.hasUnsavedValue ||
        acurveLS?.hasUnsavedValue || acurveRS?.hasUnsavedValue
      )
    };
  }

  async writeDeadzoneSetting(csSubsystemIndex, dzSubsystemIndex, key, value, mode = CS_WRITE_MODE.MEMORY) {
    const maxVal = key.startsWith('acurve_') ? 0x1FFFFF : 200;
    return await this.callCustomSettings(csSubsystemIndex, {
      writeSetting: {
        setting: { customSubsystemIndex: dzSubsystemIndex, key },
        value: { int32Value: Math.max(0, Math.min(maxVal, Math.round(Number(value) || 0))) },
        mode
      }
    }, 6000);
  }

  async saveDeadzoneConfig(csSubsystemIndex, dzSubsystemIndex) {
    return await this.callCustomSettings(csSubsystemIndex, {
      saveSettings: { scope: { customSubsystemIndex: dzSubsystemIndex } }
    }, 15000);
  }

  async fetchTrackballProfiles(csSubsystemIndex, profSubsystemIndex) {
    const getOne = async (key) => {
      const res = await this.callCustomSettings(csSubsystemIndex, {
        getSetting: { setting: { customSubsystemIndex: profSubsystemIndex, key } }
      }, 4000);
      return res.getSetting?.setting || null;
    };
    const [leftS, rightS] = await Promise.all([getOne('prof_l'), getOne('prof_r')]);
    return {
      left: decodeTrackballProfileBlob(leftS?.value?.bytesValue, true),
      right: decodeTrackballProfileBlob(rightS?.value?.bytesValue, false),
      dirty: Boolean(leftS?.hasUnsavedValue || rightS?.hasUnsavedValue)
    };
  }

  async writeTrackballProfile(csSubsystemIndex, profSubsystemIndex, side, prof, mode = CS_WRITE_MODE.MEMORY) {
    const key = side === 'left' ? 'prof_l' : 'prof_r';
    return await this.callCustomSettings(csSubsystemIndex, {
      writeSetting: {
        setting: { customSubsystemIndex: profSubsystemIndex, key },
        value: { bytesValue: encodeTrackballProfileBlob(prof) },
        mode
      }
    }, 6000);
  }

  async saveTrackballProfiles(csSubsystemIndex, profSubsystemIndex) {
    return await this.callCustomSettings(csSubsystemIndex, {
      saveSettings: { scope: { customSubsystemIndex: profSubsystemIndex } }
    }, 15000);
  }

  async fetchTrackballGestures(csSubsystemIndex, gestSubsystemIndex) {
    const getOne = async (key) => {
      try {
        const res = await this.callCustomSettings(csSubsystemIndex, {
          getSetting: { setting: { customSubsystemIndex: gestSubsystemIndex, key } }
        }, 4000);
        return res.getSetting?.setting || null;
      } catch {
        return null;
      }
    };
    const [leftS, rightS, leftExtS, rightExtS, threshS, defModeS, stopMsS] = await Promise.all([
      getOne('gest_l'),
      getOne('gest_r'),
      getOne('gest_l2'),
      getOne('gest_r2'),
      getOne('thresh'),
      getOne('def_mode'),
      getOne('stop_ms')
    ]);
    return {
      left: [...decodeGestureBlob(leftS?.value?.bytesValue), ...decodeGestureExtBlob(leftExtS?.value?.bytesValue)],
      right: [...decodeGestureBlob(rightS?.value?.bytesValue), ...decodeGestureExtBlob(rightExtS?.value?.bytesValue)],
      threshold: Math.max(10, Math.min(200, Number(threshS?.value?.int32Value ?? 40))),
      defaultMask: (Number(defModeS?.value?.int32Value ?? 0) & 3),
      stopDelayMs: Math.max(30, Math.min(1000, Number(stopMsS?.value?.int32Value ?? 140))),
      dirty: Boolean(leftS?.hasUnsavedValue || rightS?.hasUnsavedValue || leftExtS?.hasUnsavedValue || rightExtS?.hasUnsavedValue || threshS?.hasUnsavedValue || defModeS?.hasUnsavedValue || stopMsS?.hasUnsavedValue)
    };
  }

  async writeTrackballGestureStopDelay(csSubsystemIndex, gestSubsystemIndex, stopDelayMs, mode = CS_WRITE_MODE.MEMORY) {
    const val = Math.max(30, Math.min(1000, Math.round(Number(stopDelayMs) || 140)));
    return await this.callCustomSettings(csSubsystemIndex, {
      writeSetting: {
        setting: { customSubsystemIndex: gestSubsystemIndex, key: 'stop_ms' },
        value: { int32Value: val },
        mode
      }
    }, 6000);
  }

  async writeTrackballGestureDefaultMask(csSubsystemIndex, gestSubsystemIndex, mask, mode = CS_WRITE_MODE.MEMORY) {
    return await this.callCustomSettings(csSubsystemIndex, {
      writeSetting: {
        setting: { customSubsystemIndex: gestSubsystemIndex, key: 'def_mode' },
        value: { int32Value: (Number(mask) || 0) & 3 },
        mode
      }
    }, 6000);
  }

  async writeTrackballGestureList(csSubsystemIndex, gestSubsystemIndex, side, usages, mode = CS_WRITE_MODE.MEMORY) {
    const key = side === 'left' ? 'gest_l' : 'gest_r';
    const extKey = side === 'left' ? 'gest_l2' : 'gest_r2';
    const res = await this.callCustomSettings(csSubsystemIndex, {
      writeSetting: {
        setting: { customSubsystemIndex: gestSubsystemIndex, key },
        value: { bytesValue: encodeGestureBlob(usages) },
        mode
      }
    }, 6000);
    try {
      await this.callCustomSettings(csSubsystemIndex, {
        writeSetting: {
          setting: { customSubsystemIndex: gestSubsystemIndex, key: extKey },
          value: { bytesValue: encodeGestureExtBlob(usages) },
          mode
        }
      }, 6000);
    } catch {
      // Older firmware without gest_l2/gest_r2 still saves the base 8 slots cleanly
    }
    return res;
  }

  async writeTrackballGestureThreshold(csSubsystemIndex, gestSubsystemIndex, threshold, mode = CS_WRITE_MODE.MEMORY) {
    return await this.callCustomSettings(csSubsystemIndex, {
      writeSetting: {
        setting: { customSubsystemIndex: gestSubsystemIndex, key: 'thresh' },
        value: { int32Value: Math.max(10, Math.min(200, Math.round(Number(threshold) || 40))) },
        mode
      }
    }, 6000);
  }

  async saveTrackballGestures(csSubsystemIndex, gestSubsystemIndex) {
    return await this.callCustomSettings(csSubsystemIndex, {
      saveSettings: { scope: { customSubsystemIndex: gestSubsystemIndex } }
    }, 15000);
  }

  async fetchPyuronCombos(csSubsystemIndex, combosSubsystemIndex) {
    const items = [];
    for (let i = 0; i < PYURON_COMBO_SLOTS; i++) {
      const res = await this.callCustomSettings(csSubsystemIndex, {
        getSetting: { setting: { customSubsystemIndex: combosSubsystemIndex, key: `c${i}` } }
      }, 4000);
      const setting = res.getSetting?.setting || null;
      items.push(decodePyuronComboBlob(setting?.value?.bytesValue, i));
    }
    return items;
  }

  async writePyuronCombo(csSubsystemIndex, combosSubsystemIndex, index, slot, mode = CS_WRITE_MODE.PERSIST) {
    return await this.callCustomSettings(csSubsystemIndex, {
      writeSetting: {
        setting: { customSubsystemIndex: combosSubsystemIndex, key: `c${index}` },
        value: { bytesValue: encodePyuronComboBlob(slot) },
        mode
      }
    }, 8000);
  }

  async resetPyuronCombo(csSubsystemIndex, combosSubsystemIndex, index) {
    await this.callCustomSettings(csSubsystemIndex, {
      resetSetting: { setting: { customSubsystemIndex: combosSubsystemIndex, key: `c${index}` } }
    }, 6000);
    return await this.callCustomSettings(csSubsystemIndex, {
      saveSettings: { scope: { customSubsystemIndex: combosSubsystemIndex } }
    }, 15000);
  }

  async resetRtHoldTap(subsystemIndex, slot) {
    const res = await this.callRtHoldTap(subsystemIndex, { reset: { slot } });
    if (!res.reset?.ok) {
      throw new ZmkRpcError(L(`Hold-Tap Slot ${slot} のリセットに失敗しました`, `Failed to reset Hold-Tap slot ${slot}`), 'RT_HOLDTAP_RESET_FAIL');
    }
    return true;
  }
}

/**
 * Converts a ZMK Studio Keymap response into editor layer objects.
 */
export function convertDeviceKeymapToLayers(deviceKeymap, behaviorCatalog) {
  const palette = ['#7c6eff', '#38bdf8', '#34d399', '#fbbf24', '#f472b6', '#a78bfa', '#fb7185', '#2dd4bf'];
  const rawLayers = deviceKeymap?.layers || [];
  // First create skeleton layers with deviceLayerId so layer refs resolve properly
  const skeleton = rawLayers.map((l, idx) => ({
    deviceLayerId: l.id,
    name: (l.name || `LAYER_${idx}`).toUpperCase(),
    short: (l.name || `L${idx}`).toUpperCase().replace(/^LAYER_(\d+)$/i, 'L$1').slice(0, 6),
    color: palette[idx % palette.length],
    bindings: []
  }));

  rawLayers.forEach((l, idx) => {
    const bindings = [];
    const keyCount = layoutForKeyCount(l.bindings?.length || 0).keys.length;
    for (let pos = 0; pos < keyCount; pos++) {
      bindings.push(deviceBindingToAppBinding(l.bindings?.[pos], behaviorCatalog, skeleton));
    }
    skeleton[idx].bindings = bindings;
  });

  return skeleton;
}

/**
 * Diffs editor layers against the last keyboard snapshot so only changed parts
 * are sent to the device.
 */
export function computeKeymapDiff(currentLayers, snapshotLayers) {
  const diffs = {
    addedLayers: [],
    removedLayerIndices: [],
    renamedLayers: [],
    changedBindings: [],
    totalChanges: 0
  };

  if (!snapshotLayers) return diffs;

  const minLen = Math.min(currentLayers.length, snapshotLayers.length);

  for (let lIdx = 0; lIdx < minLen; lIdx++) {
    const cur = currentLayers[lIdx];
    const snap = snapshotLayers[lIdx];
    if ((cur.name || '') !== (snap.name || '')) {
      diffs.renamedLayers.push({
        layerIndex: lIdx,
        layerId: cur.deviceLayerId ?? snap.deviceLayerId ?? lIdx,
        from: snap.name,
        to: cur.name
      });
    }
    const maxKeys = Math.min(cur.bindings.length, snap.bindings.length);
    for (let pos = 0; pos < maxKeys; pos++) {
      const curStr = formatBindingZmk(cur.bindings[pos]);
      const snapStr = formatBindingZmk(snap.bindings[pos]);
      if (curStr !== snapStr) {
        diffs.changedBindings.push({
          layerIndex: lIdx,
          layerId: cur.deviceLayerId ?? snap.deviceLayerId ?? lIdx,
          keyPosition: pos,
          from: snapStr,
          to: curStr,
          binding: cur.bindings[pos]
        });
      }
    }
  }

  for (let lIdx = minLen; lIdx < currentLayers.length; lIdx++) {
    diffs.addedLayers.push({ layerIndex: lIdx, layer: currentLayers[lIdx] });
  }
  for (let lIdx = currentLayers.length; lIdx < snapshotLayers.length; lIdx++) {
    diffs.removedLayerIndices.push(lIdx);
  }

  diffs.totalChanges =
    diffs.addedLayers.length +
    diffs.removedLayerIndices.length +
    diffs.renamedLayers.length +
    diffs.changedBindings.length;

  return diffs;
}

/**
 * Applies only changed layers/bindings to the connected ZMK device,
 * then calls saveChanges() to persist to NVS flash.
 */
export async function syncAndSaveChangesToDevice(client, currentLayers, snapshotLayers, behaviorCatalog) {
  const diffs = computeKeymapDiff(currentLayers, snapshotLayers);
  const warnings = [];
  const workingLayers = currentLayers.map((l) => ({ ...l }));

  // 1. Add extra layers on device if needed
  for (const added of diffs.addedLayers) {
    const ok = await client.addLayer();
    if (ok?.layer) {
      workingLayers[added.layerIndex].deviceLayerId = ok.layer.id;
    }
    if (added.layer.name) {
      const targetId = workingLayers[added.layerIndex].deviceLayerId ?? added.layerIndex;
      await client.setLayerProps(targetId, added.layer.name.slice(0, 16));
    }
    for (let pos = 0; pos < added.layer.bindings.length; pos++) {
      const b = added.layer.bindings[pos];
      if (b.type === 'trans') continue;
      const devB = appBindingToDeviceBinding(b, behaviorCatalog, workingLayers);
      if (devB) {
        const targetId = workingLayers[added.layerIndex].deviceLayerId ?? added.layerIndex;
        await client.setLayerBinding(targetId, pos, devB);
      } else {
        warnings.push(L(`Layer ${added.layerIndex} Key #${pos}: ${formatBindingZmk(b)} は実機ファームウェアに未対応です`, `Layer ${added.layerIndex} key #${pos}: ${formatBindingZmk(b)} is not supported by the keyboard firmware`));
      }
    }
  }

  // 2. Remove deleted layers from highest index down
  const removedDesc = [...diffs.removedLayerIndices].sort((a, b) => b - a);
  for (const idx of removedDesc) {
    await client.removeLayer(idx);
  }

  // 3. Rename modified layers
  for (const ren of diffs.renamedLayers) {
    await client.setLayerProps(ren.layerId, ren.to.slice(0, 16));
  }

  // 4. Update changed key bindings
  for (const ch of diffs.changedBindings) {
    const devB = appBindingToDeviceBinding(ch.binding, behaviorCatalog, workingLayers);
    if (!devB) {
      warnings.push(L(`Layer ${ch.layerIndex} Key #${ch.keyPosition}: ${ch.to} は実機ビヘイビア未検出のためスキップ`, `Layer ${ch.layerIndex} key #${ch.keyPosition}: skipped ${ch.to} because the keyboard does not have that behavior`));
      continue;
    }
    await client.setLayerBinding(ch.layerId, ch.keyPosition, devB);
  }

  // 5. Commit to Flash (NVS)
  await client.saveChanges();

  return { diffs, warnings };
}
