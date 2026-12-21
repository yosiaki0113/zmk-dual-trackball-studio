/**
 * ZMK Studio RPC Client (Web Serial & Web Bluetooth)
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
  PYURON_LED_SUBSYSTEM_ID,
  decodeCustomSettingsResponse,
  encodeCustomSettingsRequest
} from './customSettingsProto.js';
import {
  appBindingToDeviceBinding,
  buildBehaviorRoleMap,
  deviceBindingToAppBinding
} from '../keymap/hidUsage.js';
import { formatBindingZmk } from '../keymap/keycodes.js';
import { KEY_COUNT } from '../keymap/layout.js';

export const ZMK_STUDIO_SERVICE_UUID = '00000000-0196-6107-c967-c5cfb1c2482a';
export const ZMK_STUDIO_CHAR_UUID = '00000001-0196-6107-c967-c5cfb1c2482a';

// Standard Bluetooth Battery Service. ZMK exposes the central half's level here,
// and with CONFIG_ZMK_SPLIT_BLE_CENTRAL_BATTERY_LEVEL_PROXY=y a second Battery
// Service whose levels carry the user description "Peripheral <n>".
export const BATTERY_SERVICE_UUID = 0x180f;
export const BATTERY_LEVEL_CHAR_UUID = 0x2a19;
const CUD_DESCRIPTOR_UUID = 0x2901;
const BATTERY_POLL_MS = 60000;
// Firmware add-on (zmk-config src/battery_studio_rpc.c) that answers battery
// levels over Studio RPC, so they can be read over USB too.
export const PYURON_BATT_SUBSYSTEM_ID = 'pyuron_batt';
const RPC_BATTERY_POLL_MS = 30000;

/**
 * Decodes the "pyuron_batt" payload: [version=1, central %, n, peripheral 0 %, ...]
 * into level entries for classifyBatteryLevels. Returns null for unknown formats.
 */
export function decodePyuronBatteryPayload(bytes) {
  if (!bytes || bytes.length < 3 || bytes[0] !== 1) return null;
  const entries = [{ label: '', level: bytes[1] }];
  const n = bytes[2];
  for (let i = 0; i < n && 3 + i < bytes.length; i++) {
    entries.push({ label: `Peripheral ${i}`, level: bytes[3 + i] });
  }
  return entries;
}

/**
 * Sorts battery level readings ({ label, level } in GATT order) into the
 * central half and the split peripherals. Readings labelled "Peripheral <n>"
 * go to peripheral n; the first unlabelled one is the central half.
 * A peripheral that reports 0 has not sent a level yet, so it is unknown (null).
 */
export function classifyBatteryLevels(entries) {
  const result = { central: null, peripherals: [] };
  const unlabelled = [];
  for (const e of entries || []) {
    const raw = Number(e?.level);
    const level = Number.isFinite(raw) ? Math.max(0, Math.min(100, Math.round(raw))) : null;
    const m = /peripheral\s*(\d+)/i.exec(String(e?.label || ''));
    if (m) {
      result.peripherals[Number(m[1])] = level === 0 ? null : level;
    } else {
      unlabelled.push(level);
    }
  }
  if (unlabelled.length > 0) result.central = unlabelled.shift();
  // Without descriptors (some stacks hide them), extra levels are peripherals in order.
  for (const level of unlabelled) {
    let idx = 0;
    while (result.peripherals[idx] !== undefined) idx++;
    result.peripherals[idx] = level === 0 ? null : level;
  }
  for (let i = 0; i < result.peripherals.length; i++) {
    if (result.peripherals[i] === undefined) result.peripherals[i] = null;
  }
  return result;
}

function bytesToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function checkTransportSupport() {
  const isSecure = typeof window !== 'undefined' ? window.isSecureContext : false;
  const hasSerial = typeof navigator !== 'undefined' && 'serial' in navigator;
  const hasBle = typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  return { isSecure, hasSerial, hasBle };
}

let skipPermittedBleOnce = false;

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), ms); })
  ]).finally(() => clearTimeout(timer));
}

export async function checkLocalBleBridge() {
  if (typeof window === 'undefined' || !window.location || window.location.protocol === 'file:') {
    return { available: false, platform: '' };
  }
  try {
    const res = await fetch('/api/ble/status', { cache: 'no-store' });
    if (!res.ok) return { available: false, platform: '' };
    const data = await res.json();
    return { available: Boolean(data?.available), platform: data?.platform || '' };
  } catch {
    return { available: false, platform: '' };
  }
}

export async function listLocalBleDevices() {
  const res = await fetch('/api/ble/devices', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok || !data?.ok) {
    throw new ZmkRpcError(data?.error || L('Windows Bluetooth デバイス一覧の取得に失敗しました。', 'Failed to get the Windows Bluetooth device list.'), 'BLE_LIST_ERROR');
  }
  return Array.isArray(data.devices) ? data.devices : [];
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

    // { central, peripherals[] } in percent, or null until a level is read.
    this.battery = null;
    // '' | 'unsupported' (no Battery Service) | 'permission' (site not allowed to read it)
    this.batteryError = '';
    this._bleDevice = null;
    this._batteryStop = null;

    this.transportType = null; // 'serial' | 'ble'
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

  async connectLocalBle(deviceId) {
    if (!deviceId) {
      throw new ZmkRpcError(L('接続するBluetoothデバイスを選択してください。', 'Choose a Bluetooth device to connect to.'), 'NO_DEVICE');
    }

    const connRes = await fetch('/api/ble/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId })
    });
    const connData = await connRes.json();
    if (!connRes.ok || !connData?.ok || !connData.sessionId) {
      throw new ZmkRpcError(
        connData?.error || L('Windows Bluetooth 接続に失敗しました。キーボードが接続済み・起動中か確認してください。', 'Windows Bluetooth connection failed. Check that the keyboard is on and connected.'),
        'BLE_CONNECT_ERROR'
      );
    }

    const sessionId = connData.sessionId;
    this.label = connData.name || 'BLE ZMK Keyboard';
    this.transportType = 'ble';
    this.connected = true;
    this._decoder = new FrameDecoder();

    let closed = false;
    const es = new EventSource(`/api/ble/events?sessionId=${encodeURIComponent(sessionId)}`);

    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        resolve();
      }, 1500);
      es.onopen = () => {
        clearTimeout(timer);
        resolve();
      };
      es.onerror = () => {
        if (es.readyState === EventSource.CLOSED) {
          clearTimeout(timer);
          reject(new ZmkRpcError(L('Bluetoothイベントストリームの確立に失敗しました。', 'Failed to open the Bluetooth event stream.'), 'BLE_STREAM_ERROR'));
        }
      };
    });

    es.addEventListener('data', (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg?.b64) {
          this._handleIncomingBytes(base64ToBytes(msg.b64));
        }
      } catch {
        // ignore malformed chunk
      }
    });

    es.addEventListener('battery', (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (Array.isArray(msg?.levels)) this._setBatteryEntries(msg.levels);
      } catch {
        // ignore malformed battery event
      }
    });

    es.addEventListener('disconnected', (ev) => {
      if (closed) return;
      closed = true;
      try { es.close(); } catch {}
      let reason = L('Bluetooth接続が切断されました。', 'The Bluetooth connection was lost.');
      try {
        const msg = JSON.parse(ev.data);
        if (msg?.reason) reason = msg.reason;
      } catch {}
      this.connected = false;
      this._rejectAllPending(reason);
      this._stopBatteryMonitor();
      this.onDisconnect();
    });

    this._writeFn = async (bytes) => {
      const res = await fetch('/api/ble/write', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, b64: bytesToBase64(bytes) })
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new ZmkRpcError(data?.error || L('Bluetooth書き込みに失敗しました。', 'Bluetooth write failed.'), 'BLE_WRITE_ERROR');
      }
    };

    this._closeFn = async () => {
      if (closed) return;
      closed = true;
      try { es.close(); } catch {}
      try {
        await fetch('/api/ble/disconnect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId })
        });
      } catch {}
    };

    return this.label;
  }

  async connectBle(options = {}) {
    const { isSecure, hasBle } = checkTransportSupport();
    if (!isSecure || !hasBle) {
      throw new ZmkRpcError(
        L('Web Bluetooth は Chrome / Edge のセキュアコンテキスト（http://127.0.0.1:3456 または https://）でのみ利用できます。', 'Web Bluetooth only works in Chrome / Edge in a secure context (http://127.0.0.1:3456 or https://).'),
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

    // A keyboard that is already connected to Windows stops advertising, so it
    // does not show up in Chrome's picker. Devices this site was allowed to use
    // before can still be reached through getDevices(), so try those first.
    // The picker needs a fresh click, so if reconnecting takes time and fails,
    // the next click goes straight to the picker.
    let dev = null;
    if (!options.acceptAll && !skipPermittedBleOnce) {
      const found = await this._findPermittedBleDevice();
      if (found.device) {
        dev = found.device;
      } else if (found.tried) {
        skipPermittedBleOnce = true;
        throw new ZmkRpcError(
          L('前回接続したキーボードに再接続できませんでした。キーボードの電源とBluetoothプロファイルを確認して、もう一度「Bluetooth接続」を押すとデバイス一覧が開きます。', 'Could not reconnect to the keyboard used last time. Check that it is on and on the right Bluetooth profile, then press Bluetooth again to open the device list.'),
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
    this._bleDevice = dev;

    const canWriteNoResp = Boolean(char.properties?.writeWithoutResponse) && typeof char.writeValueWithoutResponse === 'function';
    const canWriteWithResp = Boolean(char.properties?.write) && typeof char.writeValueWithResponse === 'function';

    this._writeFn = async (bytes) => {
      // BLE GATT characteristic writes may have MTU limits; chunk conservatively
      const maxChunk = 20;
      for (let i = 0; i < bytes.length; i += maxChunk) {
        const slice = bytes.subarray(i, i + maxChunk);
        if (canWriteNoResp) {
          await char.writeValueWithoutResponse(slice);
        } else if (canWriteWithResp) {
          await char.writeValueWithResponse(slice);
        } else {
          await char.writeValue(slice);
        }
      }
    };

    this._closeFn = async () => {
      char.removeEventListener('characteristicvaluechanged', onValue);
      dev.removeEventListener('gattserverdisconnected', onGattDisc);
      if (dev.gatt.connected) dev.gatt.disconnect();
    };

    return this.label;
  }

  async _findPermittedBleDevice() {
    if (typeof navigator.bluetooth.getDevices !== 'function') return { device: null, tried: false };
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

  _setBatteryEntries(entries) {
    const next = classifyBatteryLevels(entries);
    if (next.central === null && next.peripherals.length === 0) return;
    const prev = this.battery;
    this.battery = next;
    if (JSON.stringify(prev) !== JSON.stringify(next)) this.onBattery(next);
  }

  /**
   * Starts reading battery levels. Over the Windows bridge the levels arrive
   * as events on their own; over Web Bluetooth they are read from the Battery
   * Service, then followed by notifications and a slow poll. USB has no
   * battery channel. Call it after the initial Studio RPC load, so its GATT
   * reads do not compete with that traffic.
   */
  async startBatteryMonitor() {
    if (!this.connected || this._batteryStop) return;
    if (await this._startRpcBatteryMonitor()) return;
    if (!this._bleDevice) return;
    const dev = this._bleDevice;
    let services;
    try {
      services = await dev.gatt.getPrimaryServices(BATTERY_SERVICE_UUID);
    } catch (err) {
      this.batteryError = err?.name === 'SecurityError' ? 'permission' : 'unsupported';
      this.onBattery(this.battery);
      return;
    }

    const items = [];
    for (const svc of services) {
      let chars = [];
      try { chars = await svc.getCharacteristics(BATTERY_LEVEL_CHAR_UUID); } catch { chars = []; }
      for (const ch of chars) {
        let label = '';
        try {
          const desc = await ch.getDescriptor(CUD_DESCRIPTOR_UUID);
          const v = await desc.readValue();
          label = new TextDecoder().decode(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)).replace(/\0+$/, '');
        } catch {
          // no user description: classified by order
        }
        items.push({ ch, label, level: null });
      }
    }
    if (items.length === 0) {
      this.batteryError = 'unsupported';
      this.onBattery(this.battery);
      return;
    }
    this.batteryError = '';

    const publish = () => this._setBatteryEntries(items.map((it) => ({ label: it.label, level: it.level })));
    const readAll = async () => {
      for (const it of items) {
        try {
          const v = await it.ch.readValue();
          if (v.byteLength > 0) it.level = v.getUint8(0);
        } catch {
          // keep the last known level
        }
      }
      publish();
    };

    const listeners = [];
    let stopped = false;
    const timer = setInterval(() => { if (!stopped) readAll(); }, BATTERY_POLL_MS);
    this._batteryStop = () => {
      stopped = true;
      clearInterval(timer);
      for (const [ch, fn] of listeners) {
        try { ch.removeEventListener('characteristicvaluechanged', fn); } catch {}
      }
    };

    await readAll();
    for (const it of items) {
      if (stopped) break;
      const fn = (ev) => {
        const v = ev.target?.value;
        if (v && v.byteLength > 0) {
          it.level = v.getUint8(0);
          publish();
        }
      };
      try {
        await it.ch.startNotifications();
        it.ch.addEventListener('characteristicvaluechanged', fn);
        listeners.push([it.ch, fn]);
      } catch {
        // polling still covers this level
      }
    }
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
    this._bleDevice = null;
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
    return {
      rip: { supported: Boolean(rip), subsystemIndex: rip ? rip.index : null },
      combos: { supported: Boolean(combos), subsystemIndex: combos ? combos.index : null },
      macros: { supported: Boolean(macros), subsystemIndex: macros ? macros.index : null },
      holdtap: { supported: Boolean(holdtap), subsystemIndex: holdtap ? holdtap.index : null },
      layerLed: {
        supported: Boolean(customSettings && pyuronLed),
        csSubsystemIndex: customSettings ? customSettings.index : null,
        ledSubsystemIndex: pyuronLed ? pyuronLed.index : null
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
    const count = Math.max(KEY_COUNT, l.bindings?.length || 0);
    for (let pos = 0; pos < Math.min(KEY_COUNT, count); pos++) {
      bindings.push(deviceBindingToAppBinding(l.bindings?.[pos], behaviorCatalog, skeleton));
    }
    while (bindings.length < KEY_COUNT) bindings.push({ type: 'trans' });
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
