/**
 * ZMK Custom Settings (cormoran_custom_settings) Protobuf Codec
 * Strictly matches cormoran/zmk-feature-custom-settings/proto/cormoran/zmk/custom_settings/custom_settings.proto
 * Used for live runtime Layer LED color/mode configuration ("pyuron_led").
 */

import { ProtoReader, ProtoWriter } from './zmkProto.js';

export const CUSTOM_SETTINGS_SUBSYSTEM_ID = 'cormoran_custom_settings';
export const PYURON_LED_SUBSYSTEM_ID = 'pyuron_led';
export const PYURON_DZ_SUBSYSTEM_ID = 'pyuron_dz';
export const PYURON_TBPROF_SUBSYSTEM_ID = 'pyuron_tbprof';
export const PYURON_GEST_SUBSYSTEM_ID = 'pyuron_gest';
export const PYURON_COMBOS_SUBSYSTEM_ID = 'pyuron_combos';
export const PYURON_COMBO_SLOTS = 12;

export const GESTURE_DIRECTIONS = [
  { id: 0, icon: '←', ja: '左', en: 'Left' },
  { id: 1, icon: '→', ja: '右', en: 'Right' },
  { id: 2, icon: '↓', ja: '下', en: 'Down' },
  { id: 3, icon: '↑', ja: '上', en: 'Up' },
  { id: 4, icon: '↻×2', ja: '右回転2回', en: 'Clockwise ×2' },
  { id: 5, icon: '↺×2', ja: '左回転2回', en: 'Counter-CW ×2' },
  { id: 6, icon: '⇄', ja: '左右', en: 'Left→Right' },
  { id: 7, icon: '⇆', ja: '右左', en: 'Right→Left' },
  { id: 8, icon: '⇒⇒', ja: '右2回以上', en: 'Right 2+' },
  { id: 9, icon: '⇐⇐', ja: '左2回以上', en: 'Left 2+' },
  { id: 10, icon: '⇑⇑', ja: '上2回以上', en: 'Up 2+' },
  { id: 11, icon: '⇓⇓', ja: '下2回以上', en: 'Down 2+' }
];

export function createDefaultTrackballModeProfile(isLeft) {
  return {
    cursor: { speedPct: 100, rotationDegrees: 0, xySwap: false, xInvert: Boolean(isLeft), yInvert: true, axisSnapMode: 0, inertiaEnabled: false, amlEnabled: !isLeft },
    scroll: { speedPct: 6, rotationDegrees: 0, xySwap: false, xInvert: Boolean(isLeft), yInvert: true, axisSnapMode: 0, inertiaEnabled: false, amlEnabled: false }
  };
}

export function decodeTrackballProfileBlob(bytes, isLeft = false) {
  const def = createDefaultTrackballModeProfile(isLeft);
  if (!bytes || bytes.length < 12) return def;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const readSlot = (off, isScroll) => {
    const speedPct = Math.max(1, Math.min(1000, view.getUint16(off, true) || (isScroll ? 6 : 100)));
    const rotationDegrees = Math.max(-180, Math.min(180, view.getInt16(off + 2, true)));
    const flags = bytes[off + 4] || 0;
    const snap = bytes[off + 5] || 0;
    return {
      speedPct,
      rotationDegrees,
      xySwap: (flags & 1) !== 0,
      xInvert: (flags & 2) !== 0,
      yInvert: (flags & 4) !== 0,
      inertiaEnabled: isScroll && (flags & 8) !== 0,
      amlEnabled: !isScroll && (flags & 16) !== 0,
      axisSnapMode: snap <= 2 ? snap : 0
    };
  };
  return {
    cursor: readSlot(0, false),
    scroll: readSlot(6, true)
  };
}

export function encodeTrackballProfileBlob(prof) {
  const out = new Uint8Array(12);
  const view = new DataView(out.buffer);
  const writeSlot = (off, p, isScroll) => {
    view.setUint16(off, Math.max(1, Math.min(1000, Math.round(Number(p?.speedPct) || (isScroll ? 6 : 100)))), true);
    view.setInt16(off + 2, Math.max(-180, Math.min(180, Math.round(Number(p?.rotationDegrees) || 0))), true);
    let flags = 0;
    if (p?.xySwap) flags |= 1;
    if (p?.xInvert) flags |= 2;
    if (p?.yInvert) flags |= 4;
    if (isScroll && p?.inertiaEnabled) flags |= 8;
    if (!isScroll && p?.amlEnabled) flags |= 16;
    out[off + 4] = flags;
    out[off + 5] = Math.max(0, Math.min(2, Number(p?.axisSnapMode) || 0));
  };
  writeSlot(0, prof?.cursor, false);
  writeSlot(6, prof?.scroll, true);
  return out;
}

export function decodeGestureBlob(bytes) {
  const out = [0, 0, 0, 0, 0, 0, 0, 0];
  if (!bytes || bytes.length < 4) return out;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = Math.min(8, Math.floor(bytes.length / 4));
  for (let i = 0; i < count; i++) {
    out[i] = view.getUint32(i * 4, true) >>> 0;
  }
  return out;
}

export function encodeGestureBlob(usages = []) {
  const out = new Uint8Array(32);
  const view = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) {
    view.setUint32(i * 4, (Number(usages[i]) || 0) >>> 0, true);
  }
  return out;
}

export function decodeGestureExtBlob(bytes) {
  const out = [0, 0, 0, 0];
  if (!bytes || bytes.length < 4) return out;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = Math.min(4, Math.floor(bytes.length / 4));
  for (let i = 0; i < count; i++) {
    out[i] = view.getUint32(i * 4, true) >>> 0;
  }
  return out;
}

export function encodeGestureExtBlob(usages = []) {
  const out = new Uint8Array(16);
  const view = new DataView(out.buffer);
  for (let i = 0; i < 4; i++) {
    view.setUint32(i * 4, (Number(usages[8 + i]) || 0) >>> 0, true);
  }
  return out;
}

export function decodePyuronComboBlob(bytes, index = 0) {
  const defPositions = [0, 1];
  if (!bytes || bytes.length < 24) {
    return {
      index,
      enabled: false,
      slowRelease: false,
      keyPositions: defPositions,
      timeoutMs: 50,
      layerMask: 0,
      binding: { behaviorId: 0, param1: 0, param2: 0 }
    };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const flags = bytes[0] || 0;
  const posCount = Math.max(2, Math.min(4, bytes[1] || 2));
  const keyPositions = [];
  for (let k = 0; k < posCount; k++) {
    keyPositions.push(bytes[2 + k] || 0);
  }
  return {
    index,
    enabled: (flags & 1) !== 0,
    slowRelease: (flags & 2) !== 0,
    keyPositions,
    timeoutMs: Math.max(15, Math.min(300, view.getUint16(6, true) || 50)),
    layerMask: view.getUint32(8, true) >>> 0,
    binding: {
      behaviorId: view.getUint32(12, true) >>> 0,
      param1: view.getUint32(16, true) >>> 0,
      param2: view.getUint32(20, true) >>> 0
    }
  };
}

export function encodePyuronComboBlob(slot) {
  const out = new Uint8Array(24);
  const view = new DataView(out.buffer);
  let flags = 0;
  if (slot?.enabled) flags |= 1;
  if (slot?.slowRelease) flags |= 2;
  out[0] = flags;
  const positions = Array.isArray(slot?.keyPositions) && slot.keyPositions.length >= 2
    ? slot.keyPositions.slice(0, 4)
    : [0, 1];
  out[1] = positions.length;
  for (let k = 0; k < 4; k++) {
    out[2 + k] = k < positions.length ? (Number(positions[k]) & 0xff) : 0;
  }
  view.setUint16(6, Math.max(15, Math.min(300, Math.round(Number(slot?.timeoutMs) || 50))), true);
  view.setUint32(8, (Number(slot?.layerMask) || 0) >>> 0, true);
  view.setUint32(12, (Number(slot?.binding?.behaviorId) || 0) >>> 0, true);
  view.setUint32(16, (Number(slot?.binding?.param1) || 0) >>> 0, true);
  view.setUint32(20, (Number(slot?.binding?.param2) || 0) >>> 0, true);
  return out;
}

export const CS_WRITE_MODE = {
  MEMORY: 0,
  PERSIST: 1
};

export const LAYER_LED_MODES = [
  { value: 0, label: '消灯（常時点灯なし）', labelEn: 'Off (no steady light)', short: '消灯' },
  { value: 1, label: '切替時のみ点滅（常時点灯なし）', labelEn: 'Blink on layer switch only', short: '切替時点滅' },
  { value: 2, label: 'レイヤー常時点灯', labelEn: 'Always on for the layer', short: '常時点灯' }
];

export const LAYER_LED_COLORS = [
  { id: 0, name: '消灯', nameEn: 'Off', hex: '#d2d2d7', border: '#86868b', isOff: true },
  { id: 1, name: '赤', nameEn: 'Red', hex: '#ff3b30', border: '#d70015' },
  { id: 2, name: '緑', nameEn: 'Green', hex: '#34c759', border: '#248a3d' },
  { id: 3, name: '黄', nameEn: 'Yellow', hex: '#ffcc00', border: '#b28900' },
  { id: 4, name: '青', nameEn: 'Blue', hex: '#007aff', border: '#0040dd' },
  { id: 5, name: 'マゼンタ', nameEn: 'Magenta', hex: '#af52de', border: '#8944ab' },
  { id: 6, name: 'シアン', nameEn: 'Cyan', hex: '#32ade6', border: '#0071a4' },
  { id: 7, name: '白', nameEn: 'White', hex: '#ffffff', border: '#86868b' }
];

function encodeSettingRef(w, ref) {
  if (ref.customSubsystemIndex !== undefined && ref.customSubsystemIndex !== null) {
    // proto3 optional: always emit even when 0
    w.tag(1, 0).varint(ref.customSubsystemIndex >>> 0);
  }
  if (ref.key !== undefined && ref.key !== null) {
    w.stringField(2, String(ref.key));
  }
}

function encodeSettingScope(w, scope) {
  if (scope.customSubsystemIndex !== undefined && scope.customSubsystemIndex !== null) {
    w.tag(1, 0).varint(scope.customSubsystemIndex >>> 0);
  }
  if (scope.key !== undefined && scope.key !== null) {
    w.stringField(2, String(scope.key));
  }
}

function encodeSettingValue(w, val) {
  if (val.bytesValue !== undefined) {
    const arr = val.bytesValue instanceof Uint8Array ? val.bytesValue : new Uint8Array(val.bytesValue);
    w.tag(1, 2).varint(arr.length).appendBytes(arr);
  } else if (val.int32Value !== undefined) {
    // oneof: always emit even when 0
    w.tag(2, 0).varint(val.int32Value | 0);
  } else if (val.boolValue !== undefined) {
    w.tag(3, 0).varint(val.boolValue ? 1 : 0);
  } else if (val.stringValue !== undefined) {
    const enc = new TextEncoder().encode(String(val.stringValue));
    w.tag(4, 2).varint(enc.length).appendBytes(enc);
  }
}

function decodeSettingValue(r) {
  const v = {};
  while (r.pos < r.end) {
    const tag = r.varint();
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn === 1 && wt === 2) v.bytesValue = new Uint8Array(r.bytes());
    else if (fn === 2 && wt === 0) v.int32Value = r.int32();
    else if (fn === 3 && wt === 0) v.boolValue = r.bool();
    else if (fn === 4 && wt === 2) v.stringValue = r.string();
    else r.skip(wt);
  }
  return v;
}

function decodeSetting(r) {
  const s = {
    customSubsystemIndex: 0,
    key: '',
    hasUnsavedValue: false,
    value: {}
  };
  while (r.pos < r.end) {
    const tag = r.varint();
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn === 1 && wt === 0) s.customSubsystemIndex = r.varint();
    else if (fn === 2 && wt === 2) s.key = r.string();
    else if (fn === 8 && wt === 0) s.hasUnsavedValue = r.bool();
    else if (fn === 9 && wt === 2) s.value = decodeSettingValue(r.subReader());
    else r.skip(wt);
  }
  return s;
}

export function encodeCustomSettingsRequest(req) {
  const w = new ProtoWriter();
  if (req.getSetting) {
    w.subMessage(2, (sw) => {
      sw.subMessage(1, (rw) => encodeSettingRef(rw, req.getSetting.setting));
    });
  } else if (req.writeSetting) {
    w.subMessage(3, (sw) => {
      sw.subMessage(1, (rw) => encodeSettingRef(rw, req.writeSetting.setting));
      sw.subMessage(2, (vw) => encodeSettingValue(vw, req.writeSetting.value));
      if (req.writeSetting.mode !== undefined && req.writeSetting.mode !== 0) {
        sw.tag(3, 0).varint(req.writeSetting.mode >>> 0);
      }
    });
  } else if (req.saveSettings) {
    w.subMessage(4, (sw) => {
      sw.subMessage(1, (rw) => encodeSettingScope(rw, req.saveSettings.scope));
    });
  } else if (req.discardSettings) {
    w.subMessage(5, (sw) => {
      sw.subMessage(1, (rw) => encodeSettingScope(rw, req.discardSettings.scope));
    });
  } else if (req.resetSettings) {
    w.subMessage(6, (sw) => {
      sw.subMessage(1, (rw) => encodeSettingScope(rw, req.resetSettings.scope));
    });
  }
  return w.finish();
}

export function decodeCustomSettingsResponse(bytes) {
  const r = new ProtoReader(bytes);
  const res = {};
  while (r.pos < r.end) {
    const tag = r.varint();
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn === 1 && wt === 2) {
      const er = r.subReader();
      let message = '';
      while (er.pos < er.end) {
        const et = er.varint();
        if ((et >>> 3) === 1 && (et & 7) === 2) message = er.string();
        else er.skip(et & 7);
      }
      res.error = { message };
    } else if (fn === 2 && wt === 2) {
      const sr = r.subReader();
      const status = { affectedCount: 0, message: '' };
      while (sr.pos < sr.end) {
        const st = sr.varint();
        if ((st >>> 3) === 1 && (st & 7) === 0) status.affectedCount = sr.varint();
        else if ((st >>> 3) === 2 && (st & 7) === 2) status.message = sr.string();
        else sr.skip(st & 7);
      }
      res.status = status;
    } else if (fn === 3 && wt === 2) {
      const gr = r.subReader();
      let setting = null;
      while (gr.pos < gr.end) {
        const gt = gr.varint();
        if ((gt >>> 3) === 1 && (gt & 7) === 2) setting = decodeSetting(gr.subReader());
        else gr.skip(gt & 7);
      }
      res.getSetting = { setting };
    } else {
      r.skip(wt);
    }
  }
  return res;
}
