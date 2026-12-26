/**
 * ZMK HID Usage <-> Keycode Converter and Studio BehaviorBinding Mapper
 * Matches ZMK <dt-bindings/zmk/keys.h>, <dt-bindings/zmk/pointing.h>,
 * <dt-bindings/zmk/bt.h>, and <dt-bindings/zmk/outputs.h>.
 */

import { normalizeKeycode } from './keycodes.js';

export const MOD_MASK = {
  LC: 0x01,
  LS: 0x02,
  LA: 0x04,
  LG: 0x08,
  RC: 0x10,
  RS: 0x20,
  RA: 0x40,
  RG: 0x80
};

const MOD_PREFIX_LIST = [
  ['LC', 0x01],
  ['LS', 0x02],
  ['LA', 0x04],
  ['LG', 0x08],
  ['RC', 0x10],
  ['RS', 0x20],
  ['RA', 0x40],
  ['RG', 0x80]
];

const kb = (id) => (0x07 << 16) | id;
const cons = (id) => (0x0c << 16) | id;
const shiftKb = (id) => (MOD_MASK.LS << 24) | (0x07 << 16) | id;

export const KEYCODE_TO_HID = {
  // Letters A-Z (0x04..0x1D)
  A: kb(0x04), B: kb(0x05), C: kb(0x06), D: kb(0x07), E: kb(0x08), F: kb(0x09),
  G: kb(0x0a), H: kb(0x0b), I: kb(0x0c), J: kb(0x0d), K: kb(0x0e), L: kb(0x0f),
  M: kb(0x10), N: kb(0x11), O: kb(0x12), P: kb(0x13), Q: kb(0x14), R: kb(0x15),
  S: kb(0x16), T: kb(0x17), U: kb(0x18), V: kb(0x19), W: kb(0x1a), X: kb(0x1b),
  Y: kb(0x1c), Z: kb(0x1d),

  // Numbers 1-0 (0x1E..0x27)
  N1: kb(0x1e), N2: kb(0x1f), N3: kb(0x20), N4: kb(0x21), N5: kb(0x22),
  N6: kb(0x23), N7: kb(0x24), N8: kb(0x25), N9: kb(0x26), N0: kb(0x27),

  // Control & Whitespace
  RET: kb(0x28), ESC: kb(0x29), BSPC: kb(0x2a), TAB: kb(0x2b), SPACE: kb(0x2c),
  MINUS: kb(0x2d), EQUAL: kb(0x2e), LBKT: kb(0x2f), RBKT: kb(0x30),
  BSLH: kb(0x31), NUHS: kb(0x32), SEMI: kb(0x33), SQT: kb(0x34), GRAVE: kb(0x35),
  COMMA: kb(0x36), DOT: kb(0x37), FSLH: kb(0x38), CAPS: kb(0x39),

  // Shifted Symbols
  EXCL: shiftKb(0x1e), AT: shiftKb(0x1f), HASH: shiftKb(0x20), DLLR: shiftKb(0x21),
  PRCNT: shiftKb(0x22), CARET: shiftKb(0x23), AMPS: shiftKb(0x24), ASTRK: shiftKb(0x25),
  LPAR: shiftKb(0x26), RPAR: shiftKb(0x27), UNDER: shiftKb(0x2d), PLUS: shiftKb(0x2e),
  LBRC: shiftKb(0x2f), RBRC: shiftKb(0x30), PIPE: shiftKb(0x31), COLON: shiftKb(0x33),
  DQT: shiftKb(0x34), TILDE: shiftKb(0x35), LT: shiftKb(0x36), GT: shiftKb(0x37),
  QMARK: shiftKb(0x38),

  // Function Keys F1-F12
  F1: kb(0x3a), F2: kb(0x3b), F3: kb(0x3c), F4: kb(0x3d), F5: kb(0x3e), F6: kb(0x3f),
  F7: kb(0x40), F8: kb(0x41), F9: kb(0x42), F10: kb(0x43), F11: kb(0x44), F12: kb(0x45),

  // Navigation
  PSCRN: kb(0x46), INS: kb(0x49), HOME: kb(0x4a), PG_UP: kb(0x4b),
  DEL: kb(0x4c), END: kb(0x4d), PG_DN: kb(0x4e),
  RIGHT: kb(0x4f), LEFT: kb(0x50), DOWN: kb(0x51), UP: kb(0x52),

  // International / JIS / IME
  K_APP: kb(0x65),
  INT1: kb(0x87), INT2: kb(0x88), INT3: kb(0x89), INT4: kb(0x8a), INT5: kb(0x8b),
  LANG1: kb(0x90), LANG2: kb(0x91),

  // Keypad / Numpad
  KP_SLASH: kb(0x54), KP_ASTERISK: kb(0x55), KP_MINUS: kb(0x56), KP_PLUS: kb(0x57), KP_ENTER: kb(0x58),
  KP_N1: kb(0x59), KP_N2: kb(0x5a), KP_N3: kb(0x5b), KP_N4: kb(0x5c), KP_N5: kb(0x5d),
  KP_N6: kb(0x5e), KP_N7: kb(0x5f), KP_N8: kb(0x60), KP_N9: kb(0x61), KP_N0: kb(0x62),
  KP_DOT: kb(0x63),

  // Modifiers
  LCTRL: kb(0xe0), LSHFT: kb(0xe1), LALT: kb(0xe2), LGUI: kb(0xe3),
  RCTRL: kb(0xe4), RSHFT: kb(0xe5), RALT: kb(0xe6), RGUI: kb(0xe7),

  // Consumer / Media (Page 0x0C)
  C_BRI_UP: cons(0x6f), C_BRI_DN: cons(0x70),
  C_NEXT: cons(0xb5), C_PREV: cons(0xb6), C_PP: cons(0xcd),
  C_MUTE: cons(0xe2), C_VOL_UP: cons(0xe9), C_VOL_DN: cons(0xea)
};

const HID_TO_KEYCODE = new Map(
  Object.entries(KEYCODE_TO_HID).map(([code, usage]) => [usage >>> 0, code])
);

export function keycodeToHidUsage(rawCode) {
  if (rawCode == null) return 0;
  let code = String(rawCode).trim();
  if (/^0x[0-9a-f]+$/i.test(code)) return Number.parseInt(code, 16) >>> 0;
  if (/^\d+$/.test(code)) return Number(code) >>> 0;

  let modBits = 0;
  while (true) {
    const m = /^(LC|LS|LA|LG|RC|RS|RA|RG)\((.+)\)$/.exec(code);
    if (!m) break;
    modBits |= MOD_MASK[m[1]] || 0;
    code = m[2].trim();
  }
  const normalized = normalizeKeycode(code);
  const baseUsage = KEYCODE_TO_HID[normalized] || 0;
  return (((modBits << 24) >>> 0) | baseUsage) >>> 0;
}

export function hidUsageToKeycode(usageNum) {
  const val = Number(usageNum) >>> 0;
  if (val === 0) return 'NONE';
  if (HID_TO_KEYCODE.has(val)) return HID_TO_KEYCODE.get(val);

  const mods = (val >>> 24) & 0xff;
  const base = val & 0x00ffffff;
  const baseCode = HID_TO_KEYCODE.get(base);
  if (baseCode) {
    let result = baseCode;
    for (let i = MOD_PREFIX_LIST.length - 1; i >= 0; i--) {
      const [prefix, bit] = MOD_PREFIX_LIST[i];
      if (mods & bit) result = `${prefix}(${result})`;
    }
    return result;
  }
  return `0x${val.toString(16).padStart(8, '0')}`;
}

export const MOUSE_BUTTON_BITS = {
  MB1: 0x01,
  MB2: 0x02,
  MB3: 0x04,
  MB4: 0x08,
  MB5: 0x10
};

export const BIT_TO_MOUSE_BUTTON = {
  0x01: 'MB1',
  0x02: 'MB2',
  0x04: 'MB3',
  0x08: 'MB4',
  0x10: 'MB5'
};

export const BT_CMD = {
  BT_CLR: [0, 0],
  BT_NXT: [1, 0],
  BT_PRV: [2, 0],
  BT_SEL: 3
};

export const OUT_CMD = {
  OUT_TOG: 0,
  OUT_USB: 1,
  OUT_BLE: 2
};

export const OUT_ID_TO_CMD = {
  0: 'OUT_TOG',
  1: 'OUT_USB',
  2: 'OUT_BLE'
};

/**
 * Classifies a firmware behavior returned by behaviors.getBehaviorDetails
 * into canonical Studio behavior role.
 */
export function classifyBehaviorDetails(details) {
  const name = (details?.displayName || '').trim().toLowerCase();
  if (name === 'key press' || name === 'kp' || name === 'key_press') return 'kp';
  if (name === 'layer-tap' || name === 'layer tap' || name === 'lt' || name === 'lt_rt' || name === 'lt_runtime' || name === 'layer-tap (runtime)') return 'lt';
  if (name === 'mod-tap' || name === 'mod tap' || name === 'mt' || name === 'mt_rt' || name === 'mt_runtime' || name === 'mod-tap (runtime)') return 'mt';
  if (name === 'rt_macro' || name === 'runtime macro' || name === 'runtime_macro') return 'rt_macro';
  if (name === 'momentary layer' || name === 'mo') return 'mo';
  if (name === 'to layer' || name === 'to') return 'to';
  if (name === 'toggle layer' || name === 'tog') return 'tog';
  if (name === 'sticky layer' || name === 'sl') return 'sl';
  if (name === 'transparent' || name === 'trans') return 'trans';
  if (name === 'none') return 'none';
  if (name === 'mouse key press' || name === 'mkp') return 'mkp';
  if (name === 'mouse scroll' || name === 'msc') return 'msc';
  if (name === 'bluetooth' || name === 'bt') return 'bt';
  if (name === 'output selection' || name === 'out') return 'out';
  if (name === 'bootloader') return 'bootloader';
  if (name === 'reset' || name === 'sys reset' || name === 'sys_reset') return 'sys_reset';
  if (name === 'studio unlock' || name === 'studio_unlock') return 'studio_unlock';
  if (name === 'l-ball mode' || name === 'ball_mode_l') return 'ball_mode_l';
  if (name === 'r-ball mode' || name === 'ball_mode_r') return 'ball_mode_r';
  if (name === 'l-ball gesture' || name === 'ball_gest_l') return 'ball_gest_l';
  if (name === 'r-ball gesture' || name === 'ball_gest_r') return 'ball_gest_r';
  if (name === 'gesture hold-tap' || name === 'ht_gest') return 'ht_gest';
  if (name === 'ball mode hold-tap' || name === 'ht_bmode') return 'ht_bmode';
  return 'custom';
}

export function buildBehaviorRoleMap(behaviorDetailsList = []) {
  const byRole = new Map();
  const byId = new Map();
  for (const det of behaviorDetailsList) {
    const role = classifyBehaviorDetails(det);
    const rawLower = (det?.displayName || '').trim().toLowerCase();
    const isRuntimeVariant = rawLower.includes('_rt') || rawLower.includes('runtime');
    const entry = { ...det, role, isRuntimeVariant };
    byId.set(det.id, entry);
    if (role !== 'custom') {
      // Prefer runtime hold-tap variants (mt_rt / lt_rt) when present so runtime timing edits apply
      if (!byRole.has(role) || isRuntimeVariant) {
        byRole.set(role, entry);
      }
    }
  }
  return { byRole, byId };
}

export function deviceBindingToAppBinding(devBinding, behaviorCatalog, layers = []) {
  if (!devBinding) return { type: 'trans' };
  const info = behaviorCatalog?.byId?.get(devBinding.behaviorId);
  if (!info) {
    return {
      type: 'device',
      behaviorId: devBinding.behaviorId,
      displayName: `Beh#${devBinding.behaviorId}`,
      param1: devBinding.param1 >>> 0,
      param2: devBinding.param2 >>> 0
    };
  }

  const resolveLayerIdx = (layerIdOrIdx) => {
    const byIdIdx = layers.findIndex((l) => l.deviceLayerId === layerIdOrIdx);
    if (byIdIdx !== -1) return byIdIdx;
    return Number(layerIdOrIdx) || 0;
  };

  switch (info.role) {
    case 'trans': return { type: 'trans' };
    case 'none': return { type: 'none' };
    case 'bootloader': return { type: 'bootloader' };
    case 'sys_reset': return { type: 'sys_reset' };
    case 'studio_unlock': return { type: 'studio_unlock' };
    case 'ball_mode_l': return { type: 'ball_mode_l' };
    case 'ball_mode_r': return { type: 'ball_mode_r' };
    case 'ball_gest_l': return { type: 'ball_gest_l' };
    case 'ball_gest_r': return { type: 'ball_gest_r' };
    case 'ht_gest':
      return {
        type: 'ht_gest',
        ball: devBinding.param1 === 1 ? 1 : 0,
        key: hidUsageToKeycode(devBinding.param2)
      };
    case 'ht_bmode':
      return {
        type: 'ht_bmode',
        ball: devBinding.param1 === 1 ? 1 : 0,
        key: hidUsageToKeycode(devBinding.param2)
      };
    case 'kp':
      return { type: 'kp', key: hidUsageToKeycode(devBinding.param1) };
    case 'lt':
      return {
        type: 'lt',
        layer: resolveLayerIdx(devBinding.param1),
        key: hidUsageToKeycode(devBinding.param2)
      };
    case 'mt':
      return {
        type: 'mt',
        mod: hidUsageToKeycode(devBinding.param1),
        key: hidUsageToKeycode(devBinding.param2)
      };
    case 'mo':
    case 'to':
    case 'tog':
    case 'sl':
      return { type: info.role, layer: resolveLayerIdx(devBinding.param1) };
    case 'mkp':
      return { type: 'mkp', button: BIT_TO_MOUSE_BUTTON[devBinding.param1] || 'MB1' };
    case 'bt': {
      const cmd = devBinding.param1;
      if (cmd === 0) return { type: 'bt', action: 'BT_CLR' };
      if (cmd === 1) return { type: 'bt', action: 'BT_NXT' };
      if (cmd === 2) return { type: 'bt', action: 'BT_PRV' };
      if (cmd === 3) return { type: 'bt', action: `BT_SEL ${devBinding.param2 || 0}` };
      return { type: 'device', behaviorId: devBinding.behaviorId, displayName: info.displayName, param1: devBinding.param1, param2: devBinding.param2 };
    }
    case 'out':
      return { type: 'out', action: OUT_ID_TO_CMD[devBinding.param1] || 'OUT_TOG' };
    case 'rt_macro': {
      const slot = devBinding.param1 >>> 0;
      return { type: 'macro', name: `rt_macro_${slot}`, slot };
    }
    default:
      return {
        type: 'device',
        behaviorId: devBinding.behaviorId,
        displayName: info.displayName || `Beh#${devBinding.behaviorId}`,
        param1: devBinding.param1 >>> 0,
        param2: devBinding.param2 >>> 0
      };
  }
}

export function appBindingToDeviceBinding(binding, behaviorCatalog, layers = []) {
  if (!binding) return null;
  if (binding.type === 'device') {
    return {
      behaviorId: binding.behaviorId,
      param1: (binding.param1 ?? 0) >>> 0,
      param2: (binding.param2 ?? 0) >>> 0
    };
  }

  if (binding.type === 'macro') {
    const rtBeh = behaviorCatalog?.byRole?.get('rt_macro');
    if (!rtBeh) return null;
    let slot = binding.slot;
    if (slot === undefined || slot === null) {
      const m = /(?:rt_macro|slot|macro)[_\s]*(\d+)/i.exec(binding.name || '');
      slot = m ? Number(m[1]) : 0;
    }
    return { behaviorId: rtBeh.id, param1: (Number(slot) || 0) >>> 0, param2: 0 };
  }

  const beh = behaviorCatalog?.byRole?.get(binding.type);
  if (!beh) return null;

  const resolveLayerId = (idx) => {
    const l = layers[idx];
    return l?.deviceLayerId ?? idx ?? 0;
  };

  switch (binding.type) {
    case 'trans':
    case 'none':
    case 'bootloader':
    case 'sys_reset':
    case 'studio_unlock':
    case 'ball_mode_l':
    case 'ball_mode_r':
    case 'ball_gest_l':
    case 'ball_gest_r':
      return { behaviorId: beh.id, param1: 0, param2: 0 };
    case 'ht_gest':
    case 'ht_bmode':
      return {
        behaviorId: beh.id,
        param1: binding.ball === 1 ? 1 : 0,
        param2: keycodeToHidUsage(binding.key)
      };
    case 'kp':
      return { behaviorId: beh.id, param1: keycodeToHidUsage(binding.key), param2: 0 };
    case 'lt':
      return {
        behaviorId: beh.id,
        param1: resolveLayerId(binding.layer ?? 1) >>> 0,
        param2: keycodeToHidUsage(binding.key)
      };
    case 'mt':
      return {
        behaviorId: beh.id,
        param1: keycodeToHidUsage(binding.mod || 'LCTRL'),
        param2: keycodeToHidUsage(binding.key || 'A')
      };
    case 'mo':
    case 'to':
    case 'tog':
    case 'sl':
      return { behaviorId: beh.id, param1: resolveLayerId(binding.layer ?? 1) >>> 0, param2: 0 };
    case 'mkp':
      return { behaviorId: beh.id, param1: MOUSE_BUTTON_BITS[normalizeKeycode(binding.button)] || 0x01, param2: 0 };
    case 'bt': {
      const act = (binding.action || 'BT_SEL 0').trim();
      if (act === 'BT_CLR') return { behaviorId: beh.id, param1: 0, param2: 0 };
      if (act === 'BT_NXT') return { behaviorId: beh.id, param1: 1, param2: 0 };
      if (act === 'BT_PRV') return { behaviorId: beh.id, param1: 2, param2: 0 };
      const m = /^BT_SEL\s+(\d+)$/.exec(act);
      if (m) return { behaviorId: beh.id, param1: 3, param2: Number(m[1]) };
      return null;
    }
    case 'out':
      return { behaviorId: beh.id, param1: OUT_CMD[binding.action] ?? 0, param2: 0 };
    default:
      return null;
  }
}
