import { ACTIVE_LAYOUT, KEY_COUNT, KEY_LAYOUT, useLayoutForKeyCount } from '../keymap/layout.js';
import { L, setLang } from '../i18n.js';
import { TypingTest } from './typingTest.js';
import {
  BT_ACTIONS,
  KEYCODES,
  KEY_CATEGORIES,
  MODIFIER_OPTIONS,
  MOUSE_BUTTONS,
  MOUSE_SCROLLS,
  OUT_ACTIONS,
  formatBindingZmk,
  getBindingDisplay,
  getKeyLabel,
  getPickerKeycodes,
  isPickerKeycodeActive,
  splitModWrappers,
  textToMacroSteps
} from '../keymap/keycodes.js';
import { createStandardPreset } from '../keymap/presets.js';
import { generateZmkConf, generateZmkKeymap } from '../keymap/zmkGenerator.js';
import { parseSingleBinding, parseZmkConf, parseZmkKeymap } from '../keymap/zmkParser.js';
import {
  LocalConfigFileStore,
  computeConfigSectionDiff,
  hasFileSystemAccess
} from '../device/localConfigStore.js';
import {
  TRACKBALL_LAYER_MODES,
  TRACKBALL_MODES,
  defaultDivForMode,
  defaultMulForMode,
  getEffectiveTrackballMode
} from '../trackball/trackballConfig.js';
import { LOCK_STATE } from '../device/zmkProto.js';
import {
  RIP_AXIS_SNAP,
  RIP_WRITE_MODE,
  decodeRipNotification
} from '../device/ripProto.js';
import {
  RT_COMBO_DISABLED_LAYER_MASK,
  RT_HOLDTAP_FLAVOR_NAMES,
  RT_MACRO_STEP_TYPE,
  flavorIndexToName,
  flavorNameToIndex
} from '../device/runtimeConfigProto.js';
import {
  CS_WRITE_MODE,
  GESTURE_DIRECTIONS,
  LAYER_LED_COLORS,
  LAYER_LED_MODES,
  createDefaultTrackballModeProfile
} from '../device/customSettingsProto.js';
import {
  appBindingToDeviceBinding,
  deviceBindingToAppBinding,
  hidUsageToKeycode,
  keycodeToHidUsage
} from '../keymap/hidUsage.js';
import {
  ZmkStudioClient,
  checkLocalFirmwareRepo,
  checkTransportSupport,
  checkWinBleBridge,
  computeKeymapDiff,
  convertDeviceKeymapToLayers,
  listWinBleDevices,
  loadLocalFirmwareRepo,
  syncAndSaveChangesToDevice,
  writeLocalFirmwareComboPositions
} from '../device/zmkStudioClient.js';
import {
  generateRipConf,
  generateRipKeymapSnippet,
  generateRipWestYml
} from '../trackball/ripSetupGenerator.js';

const APP_VERSION = 'v1.0.0';
const STORAGE_KEY = 'zmk_dual_trackball_studio_v1';
const GESTURE_MACRO_MASK = 0xFF000000;
const GESTURE_MACRO_TAG = 0xFE000000;

function isGestureMacroCode(u) {
  return (((Number(u) >>> 0) & GESTURE_MACRO_MASK) >>> 0) === GESTURE_MACRO_TAG;
}

function encodeGestureMacroCode(slot) {
  return ((GESTURE_MACRO_TAG | (Number(slot) & 0xFF)) >>> 0);
}

const I18N = {
  ja: {
    appTitle: 'ZMK Dual-Trackball Studio',
    appSub: '40キー分割キーボード & デュアルトラックボール設定',
    tabKeymap: 'キーマップ',
    tabCombos: 'コンボ',
    tabMacros: 'マクロ',
    tabTest: 'テスト',
    tabExport: 'ZMKコード出力',
    importBtn: 'インポート',
    exportBtn: 'エクスポート',
    osLayoutLabel: '配列',
    langLabel: '言語',
    undo: '戻す',
    redo: 'やり直す',
    addLayer: '+ レイヤー追加',
    renameLayer: '名前変更',
    dupLayer: '複製',
    delLayer: '削除',
    selectedKey: '選択中のキー',
    behaviorType: 'ビヘイビア種別',
    holdLayer: '長押しレイヤー',
    holdMod: '長押し修飾キー',
    modWrappers: '同時押し修飾 (Tap)',
    leftBall: '左トラックボール',
    rightBall: '右トラックボール',
    ballPlacement: 'ボール表示位置',
    bottomGap: '下段中央 (親指キーの間)',
    innerUpper: '内側上部 (2x1スペース)',
    thumbInner: '親指内側',
    simTitle: '動作テストパッド (ドラッグして挙動を確認)',
    includeTrackballsInKeymap: '.keymap にトラックボール設定 (input-listener) を含める',
    connectBtn: 'キーボード接続',
    saveToKeyboard: 'キーボードに保存'
  },
  en: {
    appTitle: 'ZMK Dual-Trackball Studio',
    appSub: '40-Key Split Keyboard & Dual Trackball Configurator',
    tabKeymap: 'Keymap',
    tabCombos: 'Combos',
    tabMacros: 'Macros',
    tabTest: 'Test',
    tabExport: 'ZMK Export',
    importBtn: 'Import',
    exportBtn: 'Export',
    osLayoutLabel: 'Layout',
    langLabel: 'Language',
    undo: 'Undo',
    redo: 'Redo',
    addLayer: '+ Add Layer',
    renameLayer: 'Rename',
    dupLayer: 'Duplicate',
    delLayer: 'Delete',
    selectedKey: 'Selected Key',
    behaviorType: 'Behavior Type',
    holdLayer: 'Hold Layer',
    holdMod: 'Hold Modifier',
    modWrappers: 'Tap Modifier Wrappers',
    leftBall: 'Left Trackball',
    rightBall: 'Right Trackball',
    ballPlacement: 'Ball Placement',
    bottomGap: 'Bottom center (between thumb keys)',
    innerUpper: 'Inner Upper (2x1 pocket)',
    thumbInner: 'Thumb Inner',
    simTitle: 'Interactive Test Pad (drag to test sensitivity & scroll)',
    includeTrackballsInKeymap: 'Include trackball input-listener nodes in .keymap',
    connectBtn: 'Connect Keyboard',
    saveToKeyboard: 'Save to Keyboard'
  }
};

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const USB_CABLE_ICON = `<svg class="usb-cable-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8.5" y="2" width="7" height="5" rx="0.8"/><line x1="10.8" y1="4.5" x2="10.8" y2="4.55"/><line x1="13.2" y1="4.5" x2="13.2" y2="4.55"/><rect x="7" y="7" width="10" height="6.5" rx="1.8"/><path d="M10 13.5v2h4v-2"/><path d="M12 15.5v2.5a3 3 0 0 0 6 0v-1"/></svg>`;

const MOD_WRAP_INFO = {
  LC: { prefix: 'C+', cls: 'ctrl' },
  LS: { prefix: 'S+', cls: 'shift' },
  LA: { prefix: 'A+', cls: 'alt' },
  LG: { prefix: 'W+', cls: 'gui' },
  RC: { prefix: 'RC+', cls: 'ctrl' },
  RS: { prefix: 'RS+', cls: 'shift' },
  RA: { prefix: 'RA+', cls: 'alt' },
  RG: { prefix: 'RW+', cls: 'gui' }
};

/**
 * Renders a key label with each tap-modifier prefix (C+/S+/A+/W+) color-coded.
 * Peels wrappers like LS(LG(RIGHT)) one at a time and only colors a prefix when
 * getKeyLabel actually shows it (e.g. JIS LS(INT1) stays as "_").
 */
function renderModColoredLabel(rawKey, osLayout) {
  let code = String(rawKey || '').trim();
  let label = getKeyLabel(code, osLayout);
  let html = '';
  for (;;) {
    const m = /^(LC|LS|LA|LG|RC|RS|RA|RG)\((.+)\)$/.exec(code);
    if (!m) break;
    const info = MOD_WRAP_INFO[m[1]];
    if (!label.startsWith(info.prefix)) break;
    const name = info.prefix.slice(0, -1);
    html += `<span class="mod-seg"><span class="mod-tag mod-${info.cls}">${escapeHtml(name)}</span><span class="mod-plus">+</span></span>`;
    code = m[2].trim();
    label = label.slice(info.prefix.length);
  }
  return html ? `${html}<span class="mod-seg">${escapeHtml(label)}</span>` : escapeHtml(label);
}

function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a || 1;
}

// multiplier / divisor -> integer percentage for display
function scaleToPercent(mul, div) {
  const m = Number(mul) || 0;
  const d = Math.max(1, Number(div) || 1);
  return Math.round((m / d) * 100);
}

// integer percentage (1 - 1000) -> smallest multiplier / divisor pair
function percentToScale(pct) {
  const intPct = Math.min(1000, Math.max(1, Math.round(Number(pct) || 100)));
  const g = gcd(intPct, 100);
  return { mul: intPct / g, div: 100 / g };
}

function sanitizeIntInput(raw, allowNegative) {
  const str = String(raw ?? '');
  const neg = allowNegative && str.trim().startsWith('-');
  const digits = str.replace(/\D+/g, '');
  if (!digits) return neg ? '-' : '';
  const trimmed = digits.replace(/^0+(?=\d)/, '');
  return (neg ? '-' : '') + trimmed;
}

function loadSavedLang() {
  let lang = 'ja';
  try {
    lang = localStorage.getItem('zmk-studio-lang') === 'en' ? 'en' : 'ja';
  } catch {
    // localStorage unavailable (e.g. some file:// contexts)
  }
  setLang(lang);
  return lang;
}

function loadSavedConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createStandardPreset();
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.layers) && parsed.layers.length > 0 && parsed.trackballs) {
      if (!parsed.meta) parsed.meta = { keyboardName: 'dual_trackball_40', osLayout: 'jis', osLayoutExplicit: false };
      if (!parsed.meta.osLayoutExplicit) {
        parsed.meta.osLayout = 'jis';
      }
      // Ball position moved to the bottom-row gap; keep a placement the user picked on purpose.
      if (!parsed.trackballs.placementExplicit) {
        parsed.trackballs.placement = 'bottom-gap';
      }
      return parsed;
    }
  } catch {
    // ignore corrupted localStorage
  }
  return createStandardPreset();
}

const MOD_WRAP_ORDER = ['LC', 'LS', 'LA', 'LG', 'RC', 'RS', 'RA', 'RG'];

// Rebuilds the key with modifiers nested in a fixed order (Ctrl, Shift, Alt, Win).
function buildModWrappers(mods, base) {
  const ordered = MOD_WRAP_ORDER.filter((w) => mods.includes(w));
  return ordered.reduceRight((inner, w) => `${w}(${inner})`, base);
}

export class StudioApp {
  constructor(rootEl) {
    this.root = rootEl;
    this.config = loadSavedConfig();
    this.undoStack = [];
    this.redoStack = [];
    this.ui = {
      lang: loadSavedLang(),
      activeTab: 'keymap', // 'keymap' | 'combos' | 'macros' | 'test' | 'export'
      activeLayer: 0,
      selection: { kind: 'key', index: 34 }, // matches purple key in screenshot!
      category: 'alpha',
      comboCategory: 'modifier',
      macroCategory: 'alpha',
      gestureCategory: 'nav',
      editingComboId: this.config.combos?.[0]?.id || null,
      editingMacroId: this.config.macros?.[0]?.id || null,
      editingMacroStepIdx: null,
      ripBallTab: { left: 'scroll', right: 'cursor' },
      editingGesture: null, // { side: 'left' | 'right', dir: 0..7 }
      includeTrackballsInKeymap: true,
      exportView: 'keymap', // 'keymap' | 'conf'
      importModalOpen: false,
      importText: '',
      importError: '',
      toastMsg: '',
      autoMousePreviewLayer: null,
      ripNumpad: null, // { procId, field: 'speed' | 'rot', value: string, fresh: boolean }
      ripSetupOpen: false,
      ripSetupTab: 'west' // 'west' | 'conf' | 'keymap'
    };
    this.fileStore = new LocalConfigFileStore();
    this.savedBaseline = clone(this.config);
    this.sources = {
      keymap: 'local',
      dts: 'preset',
      dtsLabel: L('初期プリセット / ローカル保存', 'Default preset / local save'),
      foundTrackballs: 0,
      foundCombos: false,
      foundMacros: false
    };
    this.device = {
      client: null,
      connected: false,
      connecting: false,
      saving: false,
      transportType: null,
      name: '',
      serialHex: '',
      lockState: LOCK_STATE.LOCKED,
      behaviorCatalog: null,
      physicalLayouts: null,
      snapshotLayers: null,
      unsavedOnDevice: false,
      connectModalOpen: false,
      connectError: '',
      winBle: {
        available: false,
        loading: false,
        devices: [],
        error: ''
      },
      showDiffList: false,
      battery: null,
      batteryError: '',
      rip: {
        supported: false,
        subsystemIndex: null,
        processors: [],
        dirty: false,
        saving: false
      },
      rtCombos: {
        supported: false,
        subsystemIndex: null,
        items: [],
        saving: false
      },
      rtMacros: {
        supported: false,
        subsystemIndex: null,
        slotCount: 0,
        saving: false
      },
      rtHoldTap: {
        supported: false,
        subsystemIndex: null,
        slots: [],
        activeSlot: 0,
        saving: false
      },
      layerLed: {
        supported: false,
        csSubsystemIndex: null,
        ledSubsystemIndex: null,
        mode: 2,
        blinkMs: 250,
        colors: [0, 1, 2, 3, 4, 5, 6, 7],
        dirty: false,
        saving: false
      },
      deadzone: {
        supported: false,
        curveSupported: false,
        csSubsystemIndex: null,
        dzSubsystemIndex: null,
        left: 0,
        right: 0,
        accelLeft: 0,
        accelRight: 0,
        accelCurveLeft: [0, 0, 0],
        accelCurveRight: [0, 0, 0],
        dirty: false,
        saving: false
      },
      tbProf: {
        supported: false,
        csSubsystemIndex: null,
        profSubsystemIndex: null,
        left: createDefaultTrackballModeProfile(true),
        right: createDefaultTrackballModeProfile(false),
        dirty: false,
        saving: false
      },
      gestures: {
        supported: false,
        csSubsystemIndex: null,
        gestSubsystemIndex: null,
        left: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        right: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        threshold: 40,
        stopDelayMs: 140,
        defaultMask: 0,
        dirty: false,
        saving: false
      }
    };
    this.fwRepo = {
      available: false,
      repoDir: '',
      keymapPath: '',
      saving: false
    };
    this.toastTimer = null;
    this.autoMouseTimer = null;

    this.bindGlobalShortcuts();
    this.render();
    this.probeLocalFirmwareRepo();
  }

  t(key) {
    return (I18N[this.ui.lang] || I18N.ja)[key] || key;
  }

  saveLocal() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.config));
    } catch {
      // ignore quota errors
    }
  }

  commitChange(mutator, recordUndo = true) {
    if (recordUndo) {
      this.undoStack.push(clone(this.config));
      if (this.undoStack.length > 50) this.undoStack.shift();
      this.redoStack = [];
    }
    mutator(this.config);
    this.saveLocal();
    this.render();
  }

  captureTrackballSnapshot() {
    return clone({
      processors: (this.device.rip.processors || []).map((p) => ({
        id: p.id,
        scaleMultiplier: p.scaleMultiplier,
        scaleDivisor: p.scaleDivisor,
        rotationDegrees: p.rotationDegrees,
        xySwapEnabled: Boolean(p.xySwapEnabled),
        xInvert: Boolean(p.xInvert),
        yInvert: Boolean(p.yInvert),
        xyToScrollEnabled: Boolean(p.xyToScrollEnabled),
        axisSnapMode: Number(p.axisSnapMode) || 0,
        inertiaEnabled: Boolean(p.inertiaEnabled),
        inertiaDecayPercent: Number(p.inertiaDecayPercent) || 8,
        tempLayerEnabled: Boolean(p.tempLayerEnabled),
        tempLayerLayer: Number(p.tempLayerLayer) || 0,
        tempLayerActivationDelayMs: Number(p.tempLayerActivationDelayMs) || 0,
        tempLayerDeactivationDelayMs: Number(p.tempLayerDeactivationDelayMs) || 500
      })),
      deadzone: {
        left: this.device.deadzone.left,
        right: this.device.deadzone.right,
        accelLeft: this.device.deadzone.accelLeft,
        accelRight: this.device.deadzone.accelRight,
        accelCurveLeft: this.device.deadzone.accelCurveLeft,
        accelCurveRight: this.device.deadzone.accelCurveRight
      },
      tbProf: {
        left: this.device.tbProf.left,
        right: this.device.tbProf.right
      },
      gestures: {
        left: this.device.gestures.left,
        right: this.device.gestures.right,
        threshold: this.device.gestures.threshold,
        stopDelayMs: this.device.gestures.stopDelayMs,
        defaultMask: this.device.gestures.defaultMask
      }
    });
  }

  recordTrackballUndo() {
    if (this._suppressTbUndo) return;
    this.undoStack.push({ kind: 'trackball', snap: this.captureTrackballSnapshot() });
    if (this.undoStack.length > 50) this.undoStack.shift();
    this.redoStack = [];
  }

  async applyTrackballSnapshot(snap) {
    if (!snap) return;
    this._suppressTbUndo = true;
    try {
      const client = this.device.client;
      const connected = this.device.connected && Boolean(client);

      // 1. Deadzone & 3-point acceleration
      if (snap.deadzone) {
        const dz = this.device.deadzone;
        const canDz = connected && dz.supported && dz.csSubsystemIndex !== null && dz.dzSubsystemIndex !== null;
        if (dz.left !== snap.deadzone.left) {
          dz.left = snap.deadzone.left;
          if (canDz) {
            await client.writeDeadzoneSetting(dz.csSubsystemIndex, dz.dzSubsystemIndex, 'dz_l', dz.left, CS_WRITE_MODE.MEMORY);
            dz.dirty = true;
          }
        }
        if (dz.right !== snap.deadzone.right) {
          dz.right = snap.deadzone.right;
          if (canDz) {
            await client.writeDeadzoneSetting(dz.csSubsystemIndex, dz.dzSubsystemIndex, 'dz_r', dz.right, CS_WRITE_MODE.MEMORY);
            dz.dirty = true;
          }
        }
        for (const side of ['left', 'right']) {
          const curveKey = side === 'left' ? 'accelCurveLeft' : 'accelCurveRight';
          const accelKey = side === 'left' ? 'accelLeft' : 'accelRight';
          const prevPts = dz[curveKey] || [0, 0, 0];
          const nextPts = snap.deadzone[curveKey] || [0, 0, 0];
          if (JSON.stringify(prevPts) !== JSON.stringify(nextPts) || dz[accelKey] !== snap.deadzone[accelKey]) {
            dz[curveKey] = clone(nextPts);
            dz[accelKey] = snap.deadzone[accelKey] ?? nextPts[2] ?? 0;
            if (canDz) {
              const packed = (nextPts[0] & 0x7F) | ((nextPts[1] & 0x7F) << 7) | ((nextPts[2] & 0x7F) << 14);
              if (dz.curveSupported) {
                await client.writeDeadzoneSetting(dz.csSubsystemIndex, dz.dzSubsystemIndex, side === 'left' ? 'acurve_l' : 'acurve_r', packed, CS_WRITE_MODE.MEMORY);
              }
              await client.writeDeadzoneSetting(dz.csSubsystemIndex, dz.dzSubsystemIndex, side === 'left' ? 'accel_l' : 'accel_r', dz[accelKey], CS_WRITE_MODE.MEMORY);
              dz.dirty = true;
            }
          }
        }
      }

      // 2. Per-mode profiles (tbProf)
      if (snap.tbProf) {
        const tp = this.device.tbProf;
        const canTp = connected && tp.supported && tp.csSubsystemIndex !== null && tp.profSubsystemIndex !== null;
        for (const side of ['left', 'right']) {
          if (snap.tbProf[side] && JSON.stringify(tp[side]) !== JSON.stringify(snap.tbProf[side])) {
            tp[side] = clone(snap.tbProf[side]);
            if (canTp) {
              await client.writeTrackballProfile(tp.csSubsystemIndex, tp.profSubsystemIndex, side, tp[side], CS_WRITE_MODE.MEMORY);
              tp.dirty = true;
            }
          }
        }
      }

      // 3. Gestures
      if (snap.gestures) {
        const gs = this.device.gestures;
        const canGs = connected && gs.supported && gs.csSubsystemIndex !== null && gs.gestSubsystemIndex !== null;
        for (const side of ['left', 'right']) {
          if (snap.gestures[side] && JSON.stringify(gs[side]) !== JSON.stringify(snap.gestures[side])) {
            gs[side] = clone(snap.gestures[side]);
            if (canGs) {
              await client.writeTrackballGestureList(gs.csSubsystemIndex, gs.gestSubsystemIndex, side, gs[side], CS_WRITE_MODE.MEMORY);
              gs.dirty = true;
            }
          }
        }
        if (gs.threshold !== snap.gestures.threshold) {
          gs.threshold = snap.gestures.threshold;
          if (canGs) {
            await client.writeTrackballGestureThreshold(gs.csSubsystemIndex, gs.gestSubsystemIndex, gs.threshold, CS_WRITE_MODE.MEMORY);
            gs.dirty = true;
          }
        }
        if (gs.stopDelayMs !== snap.gestures.stopDelayMs) {
          gs.stopDelayMs = snap.gestures.stopDelayMs;
          if (canGs) {
            await client.writeTrackballGestureStopDelay(gs.csSubsystemIndex, gs.gestSubsystemIndex, gs.stopDelayMs, CS_WRITE_MODE.MEMORY);
            gs.dirty = true;
          }
        }
        if (gs.defaultMask !== snap.gestures.defaultMask) {
          gs.defaultMask = snap.gestures.defaultMask;
          if (canGs) {
            await client.writeTrackballGestureDefaultMask(gs.csSubsystemIndex, gs.gestSubsystemIndex, gs.defaultMask, CS_WRITE_MODE.MEMORY);
            gs.dirty = true;
          }
        }
      }

      // 4. Live RIP processor fields
      if (Array.isArray(snap.processors)) {
        const subIdx = this.device.rip.subsystemIndex;
        const canRip = connected && this.device.rip.supported && subIdx !== null;
        for (const sp of snap.processors) {
          const cur = (this.device.rip.processors || []).find((p) => p.id === sp.id);
          if (!cur) continue;
          const id = sp.id;
          const reqs = [];
          if (Boolean(cur.xyToScrollEnabled) !== sp.xyToScrollEnabled) reqs.push({ setXyToScrollEnabled: { id, enabled: sp.xyToScrollEnabled, writeMode: RIP_WRITE_MODE.MEMORY } });
          if (cur.scaleMultiplier !== sp.scaleMultiplier) reqs.push({ setScaleMultiplier: { id, value: sp.scaleMultiplier, writeMode: RIP_WRITE_MODE.MEMORY } });
          if (cur.scaleDivisor !== sp.scaleDivisor) reqs.push({ setScaleDivisor: { id, value: sp.scaleDivisor, writeMode: RIP_WRITE_MODE.MEMORY } });
          if (cur.rotationDegrees !== sp.rotationDegrees) reqs.push({ setRotation: { id, value: sp.rotationDegrees, writeMode: RIP_WRITE_MODE.MEMORY } });
          if (Boolean(cur.xySwapEnabled) !== sp.xySwapEnabled) reqs.push({ setXySwapEnabled: { id, enabled: sp.xySwapEnabled, writeMode: RIP_WRITE_MODE.MEMORY } });
          if (Boolean(cur.xInvert) !== sp.xInvert) reqs.push({ setXInvert: { id, invert: sp.xInvert, writeMode: RIP_WRITE_MODE.MEMORY } });
          if (Boolean(cur.yInvert) !== sp.yInvert) reqs.push({ setYInvert: { id, invert: sp.yInvert, writeMode: RIP_WRITE_MODE.MEMORY } });
          if ((Number(cur.axisSnapMode) || 0) !== sp.axisSnapMode) reqs.push({ setAxisSnapMode: { id, mode: sp.axisSnapMode, writeMode: RIP_WRITE_MODE.MEMORY } });
          if (Boolean(cur.inertiaEnabled) !== sp.inertiaEnabled) reqs.push({ setInertiaEnabled: { id, enabled: sp.inertiaEnabled, writeMode: RIP_WRITE_MODE.MEMORY } });
          if ((Number(cur.inertiaDecayPercent) || 8) !== sp.inertiaDecayPercent) reqs.push({ setInertiaDecay: { id, decayPercent: sp.inertiaDecayPercent, writeMode: RIP_WRITE_MODE.MEMORY } });
          if (Boolean(cur.tempLayerEnabled) !== sp.tempLayerEnabled) reqs.push({ setTempLayerEnabled: { id, enabled: sp.tempLayerEnabled, writeMode: RIP_WRITE_MODE.MEMORY } });
          if ((Number(cur.tempLayerLayer) || 0) !== sp.tempLayerLayer) reqs.push({ setTempLayerLayer: { id, layer: sp.tempLayerLayer, writeMode: RIP_WRITE_MODE.MEMORY } });
          if ((Number(cur.tempLayerActivationDelayMs) || 0) !== sp.tempLayerActivationDelayMs) reqs.push({ setTempLayerActivationDelay: { id, activationDelayMs: sp.tempLayerActivationDelayMs, writeMode: RIP_WRITE_MODE.MEMORY } });
          if ((Number(cur.tempLayerDeactivationDelayMs) || 500) !== sp.tempLayerDeactivationDelayMs) reqs.push({ setTempLayerDeactivationDelay: { id, deactivationDelayMs: sp.tempLayerDeactivationDelayMs, writeMode: RIP_WRITE_MODE.MEMORY } });
          if (reqs.length > 0) {
            if (canRip) {
              for (const req of reqs) {
                await client.ripSetField(subIdx, req);
              }
              this.device.rip.dirty = true;
            }
            Object.assign(cur, sp);
          }
        }
      }
    } catch (err) {
      this.showToast(err?.message || L('トラックボール設定の復元に失敗しました', 'Failed to restore trackball settings'));
    } finally {
      this._suppressTbUndo = false;
      if (this.device.rip.dirty || this.device.deadzone.dirty || this.device.tbProf.dirty || this.device.gestures.dirty) {
        this.startTrackballPreviewTimer();
      }
      this.render();
    }
  }

  async undo() {
    if (this.undoStack.length === 0) return;
    const entry = this.undoStack.pop();
    if (entry && entry.kind === 'trackball') {
      this.redoStack.push({ kind: 'trackball', snap: this.captureTrackballSnapshot() });
      await this.applyTrackballSnapshot(entry.snap);
      this.showToast(L('トラックボール設定を元に戻しました', 'Undid trackball change'));
      return;
    }
    this.redoStack.push(clone(this.config));
    this.config = entry;
    if (this.ui.activeLayer >= this.config.layers.length) {
      this.ui.activeLayer = Math.max(0, this.config.layers.length - 1);
    }
    this.saveLocal();
    this.render();
    this.showToast(L('元に戻しました', 'Undone'));
  }

  async redo() {
    if (this.redoStack.length === 0) return;
    const entry = this.redoStack.pop();
    if (entry && entry.kind === 'trackball') {
      this.undoStack.push({ kind: 'trackball', snap: this.captureTrackballSnapshot() });
      await this.applyTrackballSnapshot(entry.snap);
      this.showToast(L('トラックボール設定をやり直しました', 'Redid trackball change'));
      return;
    }
    this.undoStack.push(clone(this.config));
    this.config = entry;
    if (this.ui.activeLayer >= this.config.layers.length) {
      this.ui.activeLayer = Math.max(0, this.config.layers.length - 1);
    }
    this.saveLocal();
    this.render();
    this.showToast(L('やり直しました', 'Redone'));
  }

  showToast(msg) {
    this.ui.toastMsg = msg;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.ui.toastMsg = '';
      const el = this.root.querySelector('.toast');
      if (el) el.remove();
    }, 2600);
    this.renderToastOnly();
  }

  renderToastOnly() {
    const existing = this.root.querySelector('.toast');
    if (existing) existing.remove();
    if (this.ui.toastMsg) {
      const div = document.createElement('div');
      div.className = 'toast';
      div.textContent = this.ui.toastMsg;
      this.root.appendChild(div);
    }
  }

  bindGlobalShortcuts() {
    // A re-render replaces the layer tabs, so a popover kept open by state could miss its
    // mouseleave; close it as soon as the pointer is seen outside every layer tab.
    document.addEventListener('pointermove', (e) => {
      if (this.ui.ledPopLayer == null) return;
      if (e.target?.closest?.('[data-led-pop-wrap]')) return;
      this.ui.ledPopLayer = null;
      this.root.querySelectorAll('[data-led-pop-wrap].open').forEach((w) => w.classList.remove('open'));
    });

    document.addEventListener('pointerdown', (e) => {
      if (!this.ui.ripNumpad) return;
      if (e.target?.closest?.('.numpad-anchor')) return;
      this.ui.ripNumpad = null;
      this.render();
    });
    window.addEventListener('keydown', (e) => {
      if (this.ui.activeTab === 'test') return; // the typing test owns the keyboard there
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        this.undo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        this.redo();
      }
    });
  }

  getActiveCombo() {
    const combos = this.config.combos || [];
    return combos.find((c) => c.id === this.ui.editingComboId) || combos[0] || null;
  }

  getActiveMacro() {
    const macros = this.config.macros || [];
    return macros.find((m) => m.id === this.ui.editingMacroId) || macros[0] || null;
  }

  getSelectedBinding() {
    if (this.ui.selection.kind !== 'key') return null;
    const layer = this.config.layers[this.ui.activeLayer];
    return layer?.bindings?.[this.ui.selection.index] || { type: 'trans' };
  }

  setSelectedBinding(newBinding) {
    if (this.ui.selection.kind !== 'key') return;
    const layerIdx = this.ui.activeLayer;
    const keyIdx = this.ui.selection.index;
    this.commitChange((cfg) => {
      cfg.layers[layerIdx].bindings[keyIdx] = newBinding;
    });
  }

  getBindingForScope(scope) {
    if (scope === 'combo') {
      return this.getActiveCombo()?.binding || { type: 'kp', key: 'ESC' };
    }
    if (scope === 'macro') {
      const m = this.getActiveMacro();
      const idx = this.ui.editingMacroStepIdx;
      const st = idx !== null ? m?.steps?.[idx] : null;
      return { type: 'kp', key: st?.key || 'SPACE' };
    }
    if (scope === 'gesture') {
      const g = this.ui.editingGesture;
      const usage = g ? (this.device.gestures[g.side]?.[g.dir] || 0) : 0;
      if (isGestureMacroCode(usage)) {
        const slot = usage & 0xFF;
        const m = (this.config.macros || []).find((x) => Number(x.rtSlot) === slot);
        return { type: 'macro', slot, name: m?.name || `rt_macro_${slot}` };
      }
      return { type: 'kp', key: usage ? hidUsageToKeycode(usage) : '' };
    }
    return this.getSelectedBinding();
  }

  setBindingForScope(scope, newBinding) {
    if (scope === 'combo') {
      const targetId = this.getActiveCombo()?.id;
      if (!targetId) return;
      this.commitChange((cfg) => {
        const combo = cfg.combos.find((c) => c.id === targetId);
        if (combo) combo.binding = newBinding;
      });
      return;
    }
    if (scope === 'macro') {
      const targetId = this.getActiveMacro()?.id;
      const idx = this.ui.editingMacroStepIdx;
      if (!targetId || idx === null) return;
      const nextKey = newBinding?.key || 'SPACE';
      this.commitChange((cfg) => {
        const m = cfg.macros.find((x) => x.id === targetId);
        if (m && m.steps[idx] && m.steps[idx].action !== 'wait') {
          m.steps[idx].key = nextKey;
        }
      });
      return;
    }
    if (scope === 'gesture') {
      const g = this.ui.editingGesture;
      if (!g) return;
      if (newBinding?.type === 'macro' && newBinding.slot !== undefined && newBinding.slot !== null) {
        this.updateTrackballGesture(g.side, g.dir, encodeGestureMacroCode(newBinding.slot));
        return;
      }
      const usage = newBinding?.key ? keycodeToHidUsage(newBinding.key) : 0;
      this.updateTrackballGesture(g.side, g.dir, usage);
      return;
    }
    this.setSelectedBinding(newBinding);
  }

  assignKeycodeForScope(scope, zmkKeycode) {
    const cur = this.getBindingForScope(scope);
    const preserveMods = scope === 'macro' || scope === 'gesture' || (cur && (cur.type === 'kp' || cur.type === 'lt' || cur.type === 'ht_gest' || cur.type === 'ht_bmode'));
    const curMods = preserveMods ? splitModWrappers(cur?.key || '').mods : [];
    const { mods: pickedMods, base: pickedBase } = splitModWrappers(zmkKeycode);
    const mergedMods = Array.from(new Set([...curMods, ...pickedMods]));
    const nextKey = mergedMods.length > 0 ? buildModWrappers(mergedMods, pickedBase) : zmkKeycode;

    if (scope === 'macro' || scope === 'gesture') {
      this.setBindingForScope(scope, { type: 'kp', key: nextKey });
      return;
    }
    if (cur && cur.type === 'lt') {
      this.setBindingForScope(scope, { type: 'lt', layer: cur.layer ?? 1, key: nextKey });
    } else if (cur && cur.type === 'mt') {
      this.setBindingForScope(scope, { type: 'mt', mod: cur.mod || 'LCTRL', key: zmkKeycode });
    } else if (cur && (cur.type === 'ht_gest' || cur.type === 'ht_bmode')) {
      this.setBindingForScope(scope, { type: cur.type, ball: cur.ball === 1 ? 1 : 0, key: nextKey });
    } else {
      this.setBindingForScope(scope, { type: 'kp', key: nextKey });
    }
  }

  toggleModWrapperForScope(scope, wrapPrefix) {
    const cur = this.getBindingForScope(scope);
    if (!cur || (cur.type !== 'kp' && cur.type !== 'lt' && cur.type !== 'ht_gest' && cur.type !== 'ht_bmode')) return;
    // Modifiers can be nested (LC(LS(R))), so toggle one in the full set and rebuild.
    const { mods, base } = splitModWrappers(cur.key || 'A');
    const next = mods.includes(wrapPrefix) ? mods.filter((m) => m !== wrapPrefix) : [...mods, wrapPrefix];
    this.setBindingForScope(scope, { ...cur, key: buildModWrappers(next, base) });
  }

  applyBehaviorTypeForScope(scope, type) {
    const cur = this.getBindingForScope(scope);
    const curKey = cur?.key || 'SPACE';
    switch (type) {
      case 'kp': this.setBindingForScope(scope, { type: 'kp', key: curKey }); break;
      case 'lt': this.setBindingForScope(scope, { type: 'lt', layer: cur?.layer ?? 1, key: curKey }); break;
      case 'mt': this.setBindingForScope(scope, { type: 'mt', mod: cur?.mod || 'LCTRL', key: curKey }); break;
      case 'ht_gest': this.setBindingForScope(scope, { type: 'ht_gest', ball: cur?.ball === 1 ? 1 : 0, key: curKey }); break;
      case 'ht_bmode': this.setBindingForScope(scope, { type: 'ht_bmode', ball: cur?.ball === 1 ? 1 : 0, key: curKey }); break;
      case 'mo': this.setBindingForScope(scope, { type: 'mo', layer: cur?.layer ?? 1 }); break;
      case 'to': this.setBindingForScope(scope, { type: 'to', layer: cur?.layer ?? 0 }); break;
      case 'tog': this.setBindingForScope(scope, { type: 'tog', layer: cur?.layer ?? 1 }); break;
      case 'mkp': this.setBindingForScope(scope, { type: 'mkp', button: 'MB1' }); break;
      case 'msc': this.setBindingForScope(scope, { type: 'msc', direction: 'SCRL_UP' }); break;
      case 'bt': this.setBindingForScope(scope, { type: 'bt', action: 'BT_SEL 0' }); break;
      case 'macro': {
        const firstMacro = this.config.macros?.[0];
        this.setBindingForScope(scope, {
          type: 'macro',
          name: firstMacro?.name || 'rt_macro_0',
          ...(firstMacro?.rtSlot !== undefined ? { slot: firstMacro.rtSlot } : {})
        });
        break;
      }
      default: this.setBindingForScope(scope, { type }); break;
    }
  }

  applyParsedKeymapFromFile(keymapText, confText, filenameLabel, preserveDeviceLayers = false) {
    const { config: imported, warnings, parsedMeta } = parseZmkKeymap(keymapText);
    if (confText) parseZmkConf(confText, imported);

    const keepLiveLayers = preserveDeviceLayers && this.device.connected && Array.isArray(this.config.layers);
    this.commitChange((cfg) => {
      if (!keepLiveLayers) {
        cfg.layers = imported.layers;
      }
      cfg.trackballs = imported.trackballs;
      cfg.combos = imported.combos;
      cfg.macros = imported.macros;
      cfg.behaviorSettings = imported.behaviorSettings;
    });

    this.savedBaseline = clone(this.config);
    this.sources = {
      keymap: keepLiveLayers ? 'device' : 'file',
      dts: 'file',
      dtsLabel: filenameLabel,
      foundTrackballs: parsedMeta?.foundTrackballListeners || 0,
      foundCombos: Boolean(parsedMeta?.foundCombos),
      foundMacros: Boolean(parsedMeta?.foundMacros)
    };
    this.ui.editingComboId = this.config.combos?.[0]?.id || null;
    this.ui.editingMacroId = this.config.macros?.[0]?.id || null;
    this.ui.editingMacroStepIdx = null;
    if (!keepLiveLayers) this.ui.activeLayer = 0;

    const summary = L(`${filenameLabel} を読み込みました（トラックボール:${this.sources.foundTrackballs}件 / コンボ:${this.config.combos.length}件 / マクロ:${this.config.macros.length}件）`, `Loaded ${filenameLabel} (trackballs: ${this.sources.foundTrackballs} / combos: ${this.config.combos.length} / macros: ${this.config.macros.length})`);
    this.showToast(warnings[0] ? `${summary} ※${warnings[0]}` : summary);
    this.render();
  }

  async openLocalKeymapFile(preserveDeviceLayers = false) {
    if (!hasFileSystemAccess()) {
      this.ui.importModalOpen = true;
      this.ui.importError = '';
      this.render();
      return;
    }
    try {
      const res = await this.fileStore.openKeymapFile();
      if (res.kind === 'conf') {
        const parsed = parseZmkConf(res.text, this.config);
        this.saveLocal();
        this.savedBaseline = clone(this.config);
        this.showToast(L(`${res.filename} を読み込みました (CPI: ${parsed.cpi ?? '未指定'})`, `Loaded ${res.filename} (CPI: ${parsed.cpi ?? 'not set'})`));
        this.render();
      } else {
        this.applyParsedKeymapFromFile(res.text, '', res.filename, preserveDeviceLayers);
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        this.showToast(err?.message || L('ファイルの読み込みに失敗しました', 'Failed to load the file'));
      }
    }
  }

  async openLocalConfigFolder(preserveDeviceLayers = false) {
    try {
      const res = await this.fileStore.openConfigDirectory();
      const label = res.confFilename ? `${res.keymapFilename} + ${res.confFilename}` : res.keymapFilename;
      this.applyParsedKeymapFromFile(res.keymapText, res.confText, label, preserveDeviceLayers);
    } catch (err) {
      if (err?.name !== 'AbortError') {
        this.showToast(err?.message || L('フォルダの読み込みに失敗しました', 'Failed to load the folder'));
      }
    }
  }

  async saveLocalConfigFiles(sectionLabel = L('設定', 'Settings')) {
    const kbName = this.config.meta?.keyboardName || 'dual_trackball_40';
    const keymapText = generateZmkKeymap(this.config, {
      includeTrackballs: this.ui.includeTrackballsInKeymap
    });
    const confText = generateZmkConf(this.config);
    try {
      const res = await this.fileStore.saveToLinkedFiles(keymapText, confText, kbName);
      this.saveLocal();
      this.savedBaseline = clone(this.config);
      if (res.mode === 'written') {
        this.sources.dts = 'file';
        this.sources.dtsLabel = res.confFilename
          ? `${res.keymapFilename} + ${res.confFilename}`
          : res.keymapFilename;
        const target = res.confFilename ? `${res.keymapFilename} ${L('と', 'and')} ${res.confFilename}` : res.keymapFilename;
        this.showToast(L(`${sectionLabel}を ${target} に直接保存しました`, `Saved ${sectionLabel} directly to ${target}`));
      } else {
        this.downloadFile(`${kbName}.keymap`, keymapText);
        this.downloadFile(`${kbName}.conf`, confText);
        this.showToast(L(`${sectionLabel}を .keymap / .conf として保存しました`, `Saved ${sectionLabel} as .keymap / .conf`));
      }
      this.render();
    } catch (err) {
      if (err?.name !== 'AbortError') {
        this.showToast(err?.message || L('保存に失敗しました', 'Save failed'));
      }
    }
  }

  revertNonKeymapChanges(section) {
    if (!this.savedBaseline) return;
    this.commitChange((cfg) => {
      if (section === 'trackballs') {
        cfg.trackballs = clone(this.savedBaseline.trackballs);
      } else if (section === 'combos') {
        cfg.combos = clone(this.savedBaseline.combos);
        cfg.macros = clone(this.savedBaseline.macros);
        cfg.behaviorSettings = clone(this.savedBaseline.behaviorSettings);
      }
    });
    this.ui.editingComboId = this.config.combos?.[0]?.id || null;
    this.ui.editingMacroId = this.config.macros?.[0]?.id || null;
    this.ui.editingMacroStepIdx = null;
    this.showToast(L('変更を元に戻しました', 'Changes reverted'));
  }

  downloadFile(filename, content) {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    this.showToast(L(`${filename} をダウンロードしました`, `Downloaded ${filename}`));
  }

  async copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      this.showToast(L('クリップボードにコピーしました', 'Copied to clipboard'));
    } catch {
      this.showToast(L('コピーに失敗しました', 'Copy failed'));
    }
  }

  async refreshWinBleDevices() {
    this.device.winBle.loading = true;
    this.device.winBle.error = '';
    this.render();
    try {
      const st = await checkWinBleBridge();
      this.device.winBle.available = st.available;
      if (st.available) {
        this.device.winBle.devices = await listWinBleDevices();
      } else {
        this.device.winBle.devices = [];
      }
    } catch (err) {
      this.device.winBle.error = err?.message || String(err);
      this.device.winBle.devices = [];
    } finally {
      this.device.winBle.loading = false;
      this.render();
    }
  }

  async connectDevice(transport = 'serial', options = {}) {
    if (this.device.connecting) return;
    this.device.connecting = true;
    this.device.connectError = '';
    this.render();

    const client = new ZmkStudioClient({
      onNotification: async (notif) => {
        if (notif.core?.lockStateChanged !== undefined) {
          this.device.lockState = notif.core.lockStateChanged;
          if (this.device.lockState === LOCK_STATE.UNLOCKED) {
            this.showToast(L('キーボードがアンロックされました。設定を読み込みます…', 'Keyboard unlocked. Loading settings…'));
            await this.loadFromDevice();
          } else {
            this.render();
          }
        }
        if (notif.keymap?.unsavedChangesStatusChanged !== undefined) {
          this.device.unsavedOnDevice = Boolean(notif.keymap.unsavedChangesStatusChanged);
          this.render();
        }
        if (notif.custom?.customNotification && this.device.rip.supported && notif.custom.customNotification.subsystemIndex === this.device.rip.subsystemIndex) {
          try {
            const ripNotif = decodeRipNotification(notif.custom.customNotification.payload);
            const proc = ripNotif.inputProcessorChanged?.processor;
            if (proc) {
              const idx = this.device.rip.processors.findIndex((p) => p.id === proc.id);
              if (idx >= 0) this.device.rip.processors[idx] = proc;
              else this.device.rip.processors.push(proc);
              this.device.rip.processors.sort((a, b) => a.id - b.id);
              this.render();
            }
          } catch {
            // ignore malformed custom notification
          }
        }
      },
      onBattery: (battery) => {
        if (this.device.client && this.device.client !== client) return;
        this.device.battery = battery;
        this.device.batteryError = client.batteryError;
        if (this.device.connected) this.render();
      },
      onDisconnect: () => {
        this.device.connected = false;
        this.device.client = null;
        this.device.battery = null;
        this.device.batteryError = '';
        this.device.connecting = false;
        this.device.saving = false;
        this.showToast(L('キーボードとの接続が切断されました', 'Keyboard disconnected'));
        this.render();
      }
    });

    try {
      const label = transport === 'winble'
        ? await client.connectWinBle(options.deviceId, options.deviceName)
        : transport === 'ble'
          ? await client.connectBle(options)
          : await client.connectSerial();

      this.device.client = client;
      this.device.connected = true;
      this.device.battery = client.battery;
      this.device.batteryError = '';
      this.device.transportType = transport === 'winble' ? 'ble' : transport;
      this.device.name = label;
      this.device.connectModalOpen = false;

      const info = await client.getDeviceInfo();
      this.device.name = info.name || label;
      this.device.serialHex = info.serialHex || '';
      this.device.lockState = await client.getLockState();

      if (this.device.lockState === LOCK_STATE.UNLOCKED) {
        await this.loadFromDevice();
      } else {
        this.showToast(L('接続しました（キーボードの &studio_unlock でロック解除してください）', 'Connected (press &studio_unlock on the keyboard to unlock)'));
      }
      this.triggerConnectSuccessEffect(this.device.name || label);
      // Battery reads start after the settings load so they don't slow it down.
      client.startBatteryMonitor().catch(() => {});
    } catch (err) {
      try { await client.disconnect(); } catch {}
      this.device.connected = false;
      this.device.client = null;
      if (err?.name === 'NotFoundError') {
        this.device.connectError = transport === 'ble'
          ? L('Bluetoothデバイスが選択されませんでした。Windowsとすでにペアリング済みの場合は、キーボードの空きBTプロファイル（例: BT_SEL 1）へ切り替えるか、下の「すべてのBluetoothデバイスから選択」をお試しください。', 'No Bluetooth device was selected. On Windows, already-paired keyboards may be hidden — try switching to an unused BT profile (e.g. BT_SEL 1) or use "Show all Bluetooth devices".')
          : L('デバイスが選択されませんでした。USBケーブルでキーボードをPCに接続して、もう一度お試しください。', 'No device was selected. Connect the keyboard to your PC with a USB cable and try again.');
      } else {
        this.device.connectError = err?.message || String(err);
      }
    } finally {
      this.device.connecting = false;
      this.render();
    }
  }

  triggerConnectSuccessEffect(deviceName) {
    if (typeof document === 'undefined') return;
    clearTimeout(this.connectFxTimer);
    document.querySelectorAll('.connect-success-fx').forEach((el) => el.remove());

    const el = document.createElement('div');
    el.className = 'connect-success-fx';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `
      <div class="connect-fx-card">
        <div class="connect-fx-icon-wrap">
          <span class="connect-fx-ring"></span>
          <span class="connect-fx-ring connect-fx-ring-2"></span>
          <svg class="connect-fx-check" viewBox="0 0 52 52" fill="none">
            <circle class="connect-fx-circle" cx="26" cy="26" r="24" stroke="currentColor" stroke-width="3" />
            <path class="connect-fx-tick" d="M15 27.5L22.5 35L37 19" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </div>
        <div class="connect-fx-title">${L('接続しました', 'Connected')}</div>
        <div class="connect-fx-sub">${escapeHtml(deviceName || 'ZMK Keyboard')}</div>
      </div>
    `;
    document.body.appendChild(el);

    const stage = this.root?.querySelector('.keyboard-stage');
    if (stage) {
      stage.classList.remove('just-connected');
      void stage.offsetWidth;
      stage.classList.add('just-connected');
      setTimeout(() => stage.classList.remove('just-connected'), 800);
    }

    this.connectFxTimer = setTimeout(() => {
      el.classList.add('is-leaving');
      setTimeout(() => el.remove(), 220);
    }, 650);
  }

  async loadFromDevice() {
    const client = this.device.client;
    if (!client || !this.device.connected) return;
    try {
      const [behaviorCatalog, physicalLayouts, deviceKeymap, unsaved] = await Promise.all([
        client.fetchBehaviorCatalog(),
        client.getPhysicalLayouts(),
        client.getKeymap(),
        client.checkUnsavedChanges()
      ]);

      const loadedLayers = convertDeviceKeymapToLayers(deviceKeymap, behaviorCatalog);
      this.device.behaviorCatalog = behaviorCatalog;
      this.device.physicalLayouts = physicalLayouts;
      this.device.unsavedOnDevice = unsaved;
      this.device.snapshotLayers = clone(loadedLayers);
      this.sources.keymap = 'device';

      this.commitChange((cfg) => {
        cfg.layers = loadedLayers;
        if (this.device.name) {
          cfg.meta.keyboardName = this.device.name.toLowerCase().replace(/[^a-z0-9_]+/g, '_');
        }
      });

      // Probe all custom Studio RPC subsystems (Trackball RIP + Combos + Macros + Hold-Tap)
      await this.loadCustomRuntimeSubsystems();

      this.ui.activeLayer = 0;
      const detectedParts = [];
      if (this.device.rip.supported) detectedParts.push(L(`トラックボールRIP ${this.device.rip.processors.length}基`, `Trackball RIP: ${this.device.rip.processors.length}`));
      if (this.device.rtCombos.supported) detectedParts.push(L(`コンボ ${this.device.rtCombos.items.length}枠`, `Combos: ${this.device.rtCombos.items.length} slots`));
      if (this.device.rtMacros.supported) detectedParts.push(L(`マクロ ${this.device.rtMacros.slotCount}枠`, `Macros: ${this.device.rtMacros.slotCount} slots`));
      if (this.device.rtHoldTap.supported) detectedParts.push(L(`Hold-Tap ${this.device.rtHoldTap.slots.length}枠`, `Hold-Tap: ${this.device.rtHoldTap.slots.length} slots`));
      if (this.device.layerLed.supported) detectedParts.push(L('レイヤーLED', 'Layer LED'));
      const extraNote = detectedParts.length > 0 ? ` (${detectedParts.join(' / ')})` : '';
      this.showToast(L(`${this.device.name} から ${loadedLayers.length} レイヤーを読み込みました${extraNote}`, `Loaded ${loadedLayers.length} layers from ${this.device.name}${extraNote}`));
    } catch (err) {
      this.showToast(err?.message || L('キーボード設定の読み込みに失敗しました', 'Failed to load keyboard settings'));
    }
  }

  async probeLocalFirmwareRepo() {
    const status = await checkLocalFirmwareRepo();
    if (status?.available) {
      this.fwRepo.available = true;
      this.fwRepo.repoDir = status.repoDir || '';
      this.fwRepo.keymapPath = status.keymapPath || '';
      this.render();
    }
  }

  async importFromPyuronRepo() {
    try {
      const data = await loadLocalFirmwareRepo();
      this.applyParsedKeymapFromFile(data.keymapText, data.confText || '', L(`Pyuronリポジトリ (${data.filename})`, `Pyuron repository (${data.filename})`), this.device.connected);
    } catch (err) {
      this.showToast(err?.message || L('Pyuronリポジトリからの読み込みに失敗しました', 'Failed to load from the Pyuron repository'));
    }
  }

  async syncCombosToPyuronRepo() {
    if (!this.fwRepo.available || this.fwRepo.saving) return;
    this.fwRepo.saving = true;
    this.render();
    try {
      const payload = (this.config.combos || []).map((c, idx) => ({
        name: c.name || `combo_${idx}`,
        positions: c.positions || [],
        timeoutMs: c.timeoutMs || 50,
        requirePriorIdleMs: c.requirePriorIdleMs ?? -1,
        slowRelease: Boolean(c.slowRelease),
        layers: c.layers || [],
        enabled: c.enabled !== false,
        bindingZmk: formatBindingZmk(c.binding)
      }));
      const res = await writeLocalFirmwareComboPositions(payload);
      this.savedBaseline = clone(this.config);
      this.showToast(L(`Pyuron.keymap のコンボ定義 (${res.count}件) を直接更新しました`, `Updated ${res.count} combo definitions in Pyuron.keymap`));
    } catch (err) {
      this.showToast(err?.message || L('Pyuron.keymap の更新に失敗しました', 'Failed to update Pyuron.keymap'));
    } finally {
      this.fwRepo.saving = false;
      this.render();
    }
  }

  rtStepsToUiSteps(rtSteps = []) {
    const out = [];
    for (const s of rtSteps) {
      const action = s.type === RT_MACRO_STEP_TYPE.PRESS
        ? 'press'
        : s.type === RT_MACRO_STEP_TYPE.RELEASE
          ? 'release'
          : 'tap';
      const hasExplicitWait = (s.waitMs || 0) >= 40;
      out.push({
        action,
        key: hidUsageToKeycode(s.keycode),
        tapMs: s.tapMs || 30,
        waitMs: hasExplicitWait ? 0 : (s.waitMs || 20)
      });
      if (hasExplicitWait) {
        out.push({ action: 'wait', ms: s.waitMs });
      }
    }
    return out;
  }

  uiStepsToRtSteps(uiSteps = []) {
    const out = [];
    for (const st of uiSteps) {
      if (st.action === 'wait') {
        if (out.length > 0) {
          out[out.length - 1].waitMs = (out[out.length - 1].waitMs || 0) + (Number(st.ms) || 20);
        }
        continue;
      }
      const type = st.action === 'press'
        ? RT_MACRO_STEP_TYPE.PRESS
        : st.action === 'release'
          ? RT_MACRO_STEP_TYPE.RELEASE
          : RT_MACRO_STEP_TYPE.TAP;
      const keycode = keycodeToHidUsage(st.key || 'SPACE');
      if (!keycode) continue;
      out.push({
        type,
        keycode,
        waitMs: Number(st.waitMs ?? 20),
        tapMs: type === RT_MACRO_STEP_TYPE.TAP ? Number(st.tapMs ?? 30) : 0
      });
    }
    return out;
  }

  async loadCustomRuntimeSubsystems() {
    const client = this.device.client;
    if (!client || !this.device.connected) return;
    try {
      const det = await client.detectCustomSubsystems();

      // 1. Trackball RIP (cormoran_rip)
      this.device.rip.supported = det.rip.supported;
      this.device.rip.subsystemIndex = det.rip.subsystemIndex;
      if (det.rip.supported && det.rip.subsystemIndex !== null) {
        this.device.rip.processors = await client.fetchRipProcessors(det.rip.subsystemIndex);
        this.device.rip.dirty = false;
        for (const p of this.device.rip.processors) {
          const isLeft = /l[-_]?ball|left/i.test(p.name || '') || (!/r[-_]?ball|right/i.test(p.name || '') && p.id === 0);
          const side = isLeft ? 'left' : 'right';
          this.ui.ripBallTab[side] = p.xyToScrollEnabled ? 'scroll' : 'cursor';
        }
      } else {
        this.device.rip.processors = [];
        this.device.rip.dirty = false;
      }

      // 2. Runtime Combos (prefer full-runtime pyuron_combos with editable key_positions; fallback to zmk__combos)
      const pc = det.pyuronCombos || { supported: false, csSubsystemIndex: null, combosSubsystemIndex: null };
      if (pc.supported && pc.csSubsystemIndex !== null && pc.combosSubsystemIndex !== null) {
        this.device.rtCombos.supported = true;
        this.device.rtCombos.mode = 'pyuron';
        this.device.rtCombos.csSubsystemIndex = pc.csSubsystemIndex;
        this.device.rtCombos.subsystemIndex = pc.combosSubsystemIndex;
        this.device.rtCombos.editablePositions = true;
        const rawCombos = await client.fetchPyuronCombos(pc.csSubsystemIndex, pc.combosSubsystemIndex);
        this.device.rtCombos.items = rawCombos;
        const osLayout = this.config.meta?.osLayout || 'jis';
        const mappedCombos = rawCombos.map((info) => {
          const layers = [];
          if (info.layerMask !== 0) {
            for (let b = 0; b < 31; b++) {
              if ((info.layerMask >>> b) & 1) layers.push(b);
            }
          }
          const appBinding = info.binding?.behaviorId
            ? deviceBindingToAppBinding(info.binding, this.device.behaviorCatalog, this.config.layers)
            : { type: 'kp', key: 'ESC' };
          const keyLabels = info.keyPositions
            .map((p) => getBindingDisplay(this.config.layers[0]?.bindings?.[p], this.config.layers, osLayout).tap || `#${p}`)
            .join('+');
          return {
            id: `rt_combo_${info.index}`,
            rtIndex: info.index,
            name: `combo_${info.index} (${keyLabels})`,
            positions: [...info.keyPositions],
            binding: appBinding,
            timeoutMs: info.timeoutMs || 50,
            requirePriorIdleMs: -1,
            slowRelease: Boolean(info.slowRelease),
            layers,
            enabled: Boolean(info.enabled)
          };
        });
        this.config.combos = mappedCombos;
        if (!mappedCombos.some((c) => c.id === this.ui.editingComboId)) {
          this.ui.editingComboId = mappedCombos[0]?.id || null;
        }
      } else {
        this.device.rtCombos.supported = det.combos.supported;
        this.device.rtCombos.mode = 'zmk';
        this.device.rtCombos.csSubsystemIndex = null;
        this.device.rtCombos.subsystemIndex = det.combos.subsystemIndex;
        this.device.rtCombos.editablePositions = false;
        if (det.combos.supported && det.combos.subsystemIndex !== null) {
          const rawCombos = await client.fetchRtCombos(det.combos.subsystemIndex);
          this.device.rtCombos.items = rawCombos;
          const osLayout = this.config.meta?.osLayout || 'jis';
          const mappedCombos = rawCombos.map((info) => {
            const enabled = !((info.layerMask >>> 0) & RT_COMBO_DISABLED_LAYER_MASK);
            const layers = [];
            if (enabled && info.layerMask !== 0) {
              for (let b = 0; b < 31; b++) {
                if ((info.layerMask >>> b) & 1) layers.push(b);
              }
            }
            const devB = info.binding?.behaviorId ? info.binding : info.dtBinding;
            const appBinding = devB?.behaviorId
              ? deviceBindingToAppBinding(devB, this.device.behaviorCatalog, this.config.layers)
              : { type: 'kp', key: 'ESC' };
            const keyLabels = info.keyPositions
              .map((p) => getBindingDisplay(this.config.layers[0]?.bindings?.[p], this.config.layers, osLayout).tap || `#${p}`)
              .join('+');
            return {
              id: `rt_combo_${info.index}`,
              rtIndex: info.index,
              name: `combo_${info.index} (${keyLabels})`,
              positions: [...info.keyPositions],
              binding: appBinding,
              timeoutMs: info.timeoutMs || 50,
              requirePriorIdleMs: info.requirePriorIdleMs ?? -1,
              slowRelease: Boolean(info.slowRelease),
              layers,
              enabled
            };
          });
          this.config.combos = mappedCombos;
          if (!mappedCombos.some((c) => c.id === this.ui.editingComboId)) {
            this.ui.editingComboId = mappedCombos[0]?.id || null;
          }
        } else {
          this.device.rtCombos.items = [];
        }
      }

      // 3. Runtime Macros (zmk__macros)
      this.device.rtMacros.supported = det.macros.supported;
      this.device.rtMacros.subsystemIndex = det.macros.subsystemIndex;
      if (det.macros.supported && det.macros.subsystemIndex !== null) {
        const rawSlots = await client.fetchRtMacros(det.macros.subsystemIndex);
        this.device.rtMacros.slotCount = rawSlots.length;
        const prevBySlot = new Map(
          (this.config.macros || [])
            .filter((m) => m.rtSlot !== undefined)
            .map((m) => [m.rtSlot, m])
        );
        const mappedMacros = rawSlots.map((sl) => {
          const prev = prevBySlot.get(sl.slot);
          return {
            id: `rt_macro_${sl.slot}`,
            rtSlot: sl.slot,
            name: prev?.name || `rt_macro_${sl.slot}`,
            steps: this.rtStepsToUiSteps(sl.steps)
          };
        });
        if (mappedMacros.length > 0) {
          this.config.macros = mappedMacros;
          if (!mappedMacros.some((m) => m.id === this.ui.editingMacroId)) {
            this.ui.editingMacroId = mappedMacros[0]?.id || null;
            this.ui.editingMacroStepIdx = null;
          }
        }
      } else {
        this.device.rtMacros.slotCount = 0;
      }

      // 4. Runtime Hold-Tap (zmk__holdtap)
      this.device.rtHoldTap.supported = det.holdtap.supported;
      this.device.rtHoldTap.subsystemIndex = det.holdtap.subsystemIndex;
      if (det.holdtap.supported && det.holdtap.subsystemIndex !== null) {
        const htSlots = await client.fetchRtHoldTaps(det.holdtap.subsystemIndex);
        this.device.rtHoldTap.slots = htSlots;
        this.device.rtHoldTap.activeSlot = htSlots[0]?.slot ?? 0;
        if (htSlots[0]) {
          this.config.behaviorSettings = {
            tappingTermMs: htSlots[0].tappingTermMs,
            quickTapMs: htSlots[0].quickTapMs,
            requirePriorIdleMs: htSlots[0].requirePriorIdleMs,
            flavor: flavorIndexToName(htSlots[0].flavor)
          };
        }
      } else {
        this.device.rtHoldTap.slots = [];
      }

      // 5. Runtime Layer LED (pyuron_led via cormoran_custom_settings)
      const ll = det.layerLed || { supported: false, csSubsystemIndex: null, ledSubsystemIndex: null };
      this.device.layerLed.supported = ll.supported;
      this.device.layerLed.csSubsystemIndex = ll.csSubsystemIndex;
      this.device.layerLed.ledSubsystemIndex = ll.ledSubsystemIndex;
      if (ll.supported && ll.csSubsystemIndex !== null && ll.ledSubsystemIndex !== null) {
        const ledCfg = await client.fetchLayerLedConfig(ll.csSubsystemIndex, ll.ledSubsystemIndex);
        this.device.layerLed.mode = ledCfg.mode;
        this.device.layerLed.blinkMs = ledCfg.blinkMs;
        this.device.layerLed.colors = ledCfg.colors;
        this.device.layerLed.dirty = ledCfg.dirty;
      }

      // 6. Runtime Trackball Deadzone (pyuron_dz via cormoran_custom_settings)
      const dz = det.deadzone || { supported: false, csSubsystemIndex: null, dzSubsystemIndex: null };
      this.device.deadzone.supported = dz.supported;
      this.device.deadzone.csSubsystemIndex = dz.csSubsystemIndex;
      this.device.deadzone.dzSubsystemIndex = dz.dzSubsystemIndex;
      if (dz.supported && dz.csSubsystemIndex !== null && dz.dzSubsystemIndex !== null) {
        const dzCfg = await client.fetchDeadzoneConfig(dz.csSubsystemIndex, dz.dzSubsystemIndex);
        this.device.deadzone.left = dzCfg.left;
        this.device.deadzone.right = dzCfg.right;
        this.device.deadzone.accelLeft = dzCfg.accelLeft ?? 0;
        this.device.deadzone.accelRight = dzCfg.accelRight ?? 0;
        this.device.deadzone.curveSupported = Boolean(dzCfg.curveSupported);
        this.device.deadzone.accelCurveLeft = Array.isArray(dzCfg.accelCurveLeft) ? dzCfg.accelCurveLeft : [0, 0, 0];
        this.device.deadzone.accelCurveRight = Array.isArray(dzCfg.accelCurveRight) ? dzCfg.accelCurveRight : [0, 0, 0];
        this.device.deadzone.dirty = dzCfg.dirty;
      }

      // 7. Runtime Per-Mode Trackball Profiles (pyuron_tbprof)
      const tp = det.tbProf || { supported: false, csSubsystemIndex: null, profSubsystemIndex: null };
      this.device.tbProf.supported = tp.supported;
      this.device.tbProf.csSubsystemIndex = tp.csSubsystemIndex;
      this.device.tbProf.profSubsystemIndex = tp.profSubsystemIndex;
      if (tp.supported && tp.csSubsystemIndex !== null && tp.profSubsystemIndex !== null) {
        const profCfg = await client.fetchTrackballProfiles(tp.csSubsystemIndex, tp.profSubsystemIndex);
        this.device.tbProf.left = profCfg.left;
        this.device.tbProf.right = profCfg.right;
        this.device.tbProf.dirty = profCfg.dirty;
        // Keep cursor AML flag in sync with live RIP when default mode is Cursor,
        // and clean up any stale tempLayerEnabled=true left in Flash on a Scroll-default ball.
        let clearedScrollAml = false;
        for (const p of this.device.rip.processors || []) {
          const side = /l[-_]?ball|left/i.test(p.name || '') || (!/r[-_]?ball|right/i.test(p.name || '') && p.id === 0) ? 'left' : 'right';
          if (!p.xyToScrollEnabled && this.device.tbProf[side]?.cursor) {
            this.device.tbProf[side].cursor.amlEnabled = Boolean(p.tempLayerEnabled);
          } else if (p.xyToScrollEnabled && p.tempLayerEnabled && det.rip.subsystemIndex !== null) {
            try {
              await client.callRip(det.rip.subsystemIndex, {
                setTempLayerEnabled: { id: p.id, enabled: false, writeMode: RIP_WRITE_MODE.MEMORY }
              });
              p.tempLayerEnabled = false;
              clearedScrollAml = true;
            } catch { /* ignore */ }
          }
        }
        if (clearedScrollAml) {
          this.device.rip.dirty = true;
          this.scheduleRipAutoSave(200);
        }
      } else {
        // Mirror active RIP settings into the active mode slot as fallback
        for (const p of this.device.rip.processors || []) {
          const side = /l[-_]?ball|left/i.test(p.name || '') || (!/r[-_]?ball|right/i.test(p.name || '') && p.id === 0) ? 'left' : 'right';
          const modeKey = p.xyToScrollEnabled ? 'scroll' : 'cursor';
          this.device.tbProf[side][modeKey] = {
            speedPct: scaleToPercent(p.scaleMultiplier, p.scaleDivisor),
            rotationDegrees: Math.round(Number(p.rotationDegrees) || 0),
            xySwap: Boolean(p.xySwapEnabled),
            xInvert: Boolean(p.xInvert),
            yInvert: Boolean(p.yInvert),
            axisSnapMode: Number(p.axisSnapMode) || 0,
            inertiaEnabled: Boolean(p.inertiaEnabled),
            amlEnabled: modeKey === 'cursor' && Boolean(p.tempLayerEnabled)
          };
        }
      }

      // 8. Runtime 6-way Trackball Gestures (pyuron_gest)
      const gs = det.gestures || { supported: false, csSubsystemIndex: null, gestSubsystemIndex: null };
      this.device.gestures.supported = gs.supported;
      this.device.gestures.csSubsystemIndex = gs.csSubsystemIndex;
      this.device.gestures.gestSubsystemIndex = gs.gestSubsystemIndex;
      if (gs.supported && gs.csSubsystemIndex !== null && gs.gestSubsystemIndex !== null) {
        const gCfg = await client.fetchTrackballGestures(gs.csSubsystemIndex, gs.gestSubsystemIndex);
        this.device.gestures.left = gCfg.left;
        this.device.gestures.right = gCfg.right;
        this.device.gestures.threshold = gCfg.threshold;
        this.device.gestures.stopDelayMs = gCfg.stopDelayMs ?? 140;
        this.device.gestures.defaultMask = gCfg.defaultMask || 0;
        this.device.gestures.dirty = gCfg.dirty;
        if (this.device.gestures.defaultMask & 1) this.ui.ripBallTab.left = 'gesture';
        if (this.device.gestures.defaultMask & 2) this.ui.ripBallTab.right = 'gesture';
      }

      this.saveLocal();
      this.savedBaseline = clone(this.config);
      this.render();
    } catch {
      // ignore optional custom subsystem errors
    }
  }

  async discardTrackballRamChanges() {
    const client = this.device.client;
    if (!client || !this.device.connected) return;
    if (this.device.rip.dirty && this.device.rip.subsystemIndex !== null) {
      try { await client.ripDiscardAll(this.device.rip.subsystemIndex); } catch (_) {}
    }
    const dz = this.device.deadzone;
    if (dz.dirty && dz.csSubsystemIndex !== null && dz.dzSubsystemIndex !== null) {
      try { await client.discardLayerLedConfig(dz.csSubsystemIndex, dz.dzSubsystemIndex); } catch (_) {}
    }
    const tp = this.device.tbProf;
    if (tp.dirty && tp.csSubsystemIndex !== null && tp.profSubsystemIndex !== null) {
      try { await client.discardLayerLedConfig(tp.csSubsystemIndex, tp.profSubsystemIndex); } catch (_) {}
    }
    const gs = this.device.gestures;
    if (gs.dirty && gs.csSubsystemIndex !== null && gs.gestSubsystemIndex !== null) {
      try { await client.discardLayerLedConfig(gs.csSubsystemIndex, gs.gestSubsystemIndex); } catch (_) {}
    }
  }

  clearTrackballPreviewTimer() {
    clearInterval(this.tbRevertInterval);
    this.tbRevertInterval = null;
    this.tbRevertRemainingSec = 0;
  }

  startTrackballPreviewTimer(seconds = 30) {
    this.clearTrackballPreviewTimer();
    this.tbRevertRemainingSec = seconds;
    const updateCountdownDom = () => {
      const el = this.root?.querySelector('[data-tb-revert-countdown]');
      if (el) {
        el.textContent = L(
          `● 未保存の変更あり（RAMに仮反映中・残り ${this.tbRevertRemainingSec} 秒で元に戻ります）`,
          `● Unsaved changes (RAM preview — reverting in ${this.tbRevertRemainingSec}s)`
        );
      }
    };
    this.tbRevertInterval = setInterval(async () => {
      if (!this.device.connected) {
        this.clearTrackballPreviewTimer();
        return;
      }
      const tbDirty = Boolean(
        this.device.rip.dirty ||
        this.device.deadzone.dirty ||
        this.device.tbProf.dirty ||
        this.device.gestures.dirty
      );
      if (!tbDirty) {
        this.clearTrackballPreviewTimer();
        return;
      }
      this.tbRevertRemainingSec -= 1;
      if (this.tbRevertRemainingSec <= 0) {
        this.clearTrackballPreviewTimer();
        await this.discardTrackballRamChanges();
        await this.loadCustomRuntimeSubsystems();
        this.showToast(L('30秒経過したため、トラックボール設定を保存済みの状態に戻しました', '30s elapsed — reverted unsaved trackball settings'));
        return;
      }
      updateCountdownDom();
    }, 1000);
  }

  async reloadFromDevice() {
    const client = this.device.client;
    if (!client || !this.device.connected) return;
    this.clearTrackballPreviewTimer();
    try {
      await this.discardTrackballRamChanges();
    } catch (_) {
      // continue to reload
    }
    await this.loadFromDevice();
  }

  async loadRipFromDevice() {
    await this.loadCustomRuntimeSubsystems();
  }

  async updateDeadzone(side, rawValue) {
    this.recordTrackballUndo();
    const dz = this.device.deadzone;
    const val = Math.max(0, Math.min(200, Math.round(Number(rawValue) || 0)));
    const key = side === 'left' ? 'dz_l' : 'dz_r';
    dz[side] = val;
    if (this.device.connected && dz.supported && dz.csSubsystemIndex !== null && dz.dzSubsystemIndex !== null) {
      try {
        await this.device.client.writeDeadzoneSetting(dz.csSubsystemIndex, dz.dzSubsystemIndex, key, val, CS_WRITE_MODE.MEMORY);
        dz.dirty = true;
        this.scheduleDeadzoneAutoSave();
      } catch (err) {
        this.showToast(err?.message || L('デッドゾーンの変更に失敗しました', 'Failed to update deadzone'));
      }
    }
    this.render();
  }

  async updateAccelCurve(side, rawPoints) {
    this.recordTrackballUndo();
    const dz = this.device.deadzone;
    const pts = [0, 1, 2].map((i) => Math.max(0, Math.min(100, Math.round(Number(rawPoints?.[i]) || 0))));
    const packed = (pts[0] & 0x7F) | ((pts[1] & 0x7F) << 7) | ((pts[2] & 0x7F) << 14);
    const curveKey = side === 'left' ? 'acurve_l' : 'acurve_r';
    const legacyKey = side === 'left' ? 'accel_l' : 'accel_r';
    if (side === 'left') {
      dz.accelCurveLeft = pts;
      dz.accelLeft = pts[2];
    } else {
      dz.accelCurveRight = pts;
      dz.accelRight = pts[2];
    }
    if (this.device.connected && dz.supported && dz.csSubsystemIndex !== null && dz.dzSubsystemIndex !== null) {
      try {
        if (dz.curveSupported) {
          await this.device.client.writeDeadzoneSetting(dz.csSubsystemIndex, dz.dzSubsystemIndex, curveKey, packed, CS_WRITE_MODE.MEMORY);
        }
        await this.device.client.writeDeadzoneSetting(dz.csSubsystemIndex, dz.dzSubsystemIndex, legacyKey, pts[2], CS_WRITE_MODE.MEMORY);
        dz.dirty = true;
        this.scheduleDeadzoneAutoSave();
      } catch (err) {
        this.showToast(err?.message || L('加速度の変更に失敗しました', 'Failed to update acceleration'));
      }
    }
    this.render();
  }

  async updateAccel(side, rawValue) {
    const val = Math.max(0, Math.min(100, Math.round(Number(rawValue) || 0)));
    await this.updateAccelCurve(side, [Math.round(val * 7 / 40), Math.round(val * 21 / 40), val]);
  }

  scheduleDeadzoneAutoSave() {
    clearTimeout(this.dzAutoSaveTimer);
    this.startTrackballPreviewTimer();
  }

  async saveDeadzoneToDevice() {
    const dz = this.device.deadzone;
    if (!this.device.connected || !dz.supported || dz.csSubsystemIndex === null || dz.dzSubsystemIndex === null || !dz.dirty) return;
    if (dz.saving) {
      this.scheduleDeadzoneAutoSave();
      return;
    }
    dz.saving = true;
    dz.dirty = false;
    this.render();
    try {
      await this.device.client.saveDeadzoneConfig(dz.csSubsystemIndex, dz.dzSubsystemIndex);
    } catch (err) {
      dz.dirty = true;
      this.showToast(err?.message || L('デッドゾーンの自動保存に失敗しました', 'Failed to auto-save deadzone'));
    } finally {
      dz.saving = false;
      this.render();
    }
  }

  getRipProcessorForSide(side) {
    const procs = this.device.rip.processors || [];
    return procs.find((p) => {
      const isLeft = /l[-_]?ball|left/i.test(p.name || '') || (!/r[-_]?ball|right/i.test(p.name || '') && p.id === 0);
      return side === 'left' ? isLeft : !isLeft;
    }) || null;
  }

  async applyProfileToRip(procId, modeKey, prof) {
    const client = this.device.client;
    const subIdx = this.device.rip.subsystemIndex;
    if (!client || !this.device.connected || subIdx === null) return;
    const isScroll = modeKey === 'scroll';
    const { mul, div } = percentToScale(prof.speedPct);
    const wm = RIP_WRITE_MODE.MEMORY;
    try {
      await client.callRip(subIdx, { setXyToScrollEnabled: { id: procId, enabled: isScroll, writeMode: wm } });
      await client.callRip(subIdx, { setScaleMultiplier: { id: procId, value: mul, writeMode: wm } });
      await client.callRip(subIdx, { setScaleDivisor: { id: procId, value: div, writeMode: wm } });
      await client.callRip(subIdx, { setRotation: { id: procId, value: prof.rotationDegrees, writeMode: wm } });
      await client.callRip(subIdx, { setXySwapEnabled: { id: procId, enabled: Boolean(prof.xySwap), writeMode: wm } });
      await client.callRip(subIdx, { setXInvert: { id: procId, invert: Boolean(prof.xInvert), writeMode: wm } });
      await client.callRip(subIdx, { setYInvert: { id: procId, invert: Boolean(prof.yInvert), writeMode: wm } });
      await client.callRip(subIdx, { setAxisSnapMode: { id: procId, mode: Number(prof.axisSnapMode) || 0, writeMode: wm } });
      await client.callRip(subIdx, { setInertiaEnabled: { id: procId, enabled: isScroll && Boolean(prof.inertiaEnabled), writeMode: wm } });
      await client.callRip(subIdx, { setTempLayerEnabled: { id: procId, enabled: !isScroll && Boolean(prof.amlEnabled), writeMode: wm } });
      const proc = (this.device.rip.processors || []).find((p) => p.id === procId);
      if (proc) {
        Object.assign(proc, {
          xyToScrollEnabled: isScroll,
          scaleMultiplier: mul,
          scaleDivisor: div,
          rotationDegrees: prof.rotationDegrees,
          xySwapEnabled: Boolean(prof.xySwap),
          xInvert: Boolean(prof.xInvert),
          yInvert: Boolean(prof.yInvert),
          axisSnapMode: Number(prof.axisSnapMode) || 0,
          inertiaEnabled: isScroll && Boolean(prof.inertiaEnabled),
          tempLayerEnabled: !isScroll && Boolean(prof.amlEnabled)
        });
      }
      this.device.rip.dirty = true;
      this.scheduleRipAutoSave();
      this.render();
    } catch (err) {
      this.showToast(err?.message || L('トラックボールモードの切替に失敗しました', 'Failed to switch trackball mode'));
    }
  }

  async setGestureDefaultModeBit(side, enabled) {
    const gs = this.device.gestures;
    const bit = side === 'left' ? 1 : 2;
    const prev = gs.defaultMask || 0;
    const next = enabled ? (prev | bit) : (prev & ~bit);
    if (prev === next) return;
    gs.defaultMask = next;
    if (this.device.connected && gs.supported && gs.csSubsystemIndex !== null && gs.gestSubsystemIndex !== null) {
      try {
        await this.device.client.writeTrackballGestureDefaultMask(gs.csSubsystemIndex, gs.gestSubsystemIndex, next, CS_WRITE_MODE.MEMORY);
        gs.dirty = true;
        this.scheduleGestureAutoSave();
      } catch (err) {
        this.showToast(err?.message || L('ジェスチャーモードの更新に失敗しました', 'Failed to update default gesture mode'));
      }
    }
  }

  async switchDefaultBallMode(procId, side, modeKey) {
    this.recordTrackballUndo();
    this._suppressTbUndo = true;
    try {
      const proc = (this.device.rip.processors || []).find((p) => p.id === procId);
      this.ui.ripBallTab[side] = modeKey;
      if (modeKey === 'gesture') {
        await this.setGestureDefaultModeBit(side, true);
        if (proc && proc.tempLayerEnabled) {
          await this.updateRipField(procId, { setTempLayerEnabled: { id: procId, enabled: false, writeMode: RIP_WRITE_MODE.MEMORY } }, { tempLayerEnabled: false });
        } else {
          this.render();
        }
        return;
      }
      const wasDefaultGest = Boolean((this.device.gestures.defaultMask || 0) & (side === 'left' ? 1 : 2));
      if (wasDefaultGest) {
        await this.setGestureDefaultModeBit(side, false);
      }
      const isScroll = modeKey === 'scroll';
      if (!wasDefaultGest && proc && Boolean(proc.xyToScrollEnabled) === isScroll) {
        this.render();
        return;
      }
      const prof = this.device.tbProf[side]?.[modeKey] || createDefaultTrackballModeProfile(side === 'left')[modeKey];
      await this.applyProfileToRip(procId, modeKey, prof);
    } finally {
      this._suppressTbUndo = false;
    }
  }

  async updateTrackballProfileField(procId, side, modeKey, patch) {
    const tp = this.device.tbProf;
    const slot = tp[side]?.[modeKey];
    if (!slot) return;
    this.recordTrackballUndo();
    this._suppressTbUndo = true;
    try {
      Object.assign(slot, patch);

      if (this.device.connected && tp.supported && tp.csSubsystemIndex !== null && tp.profSubsystemIndex !== null) {
        try {
          await this.device.client.writeTrackballProfile(tp.csSubsystemIndex, tp.profSubsystemIndex, side, tp[side], CS_WRITE_MODE.MEMORY);
          tp.dirty = true;
          this.scheduleTbProfAutoSave();
        } catch (err) {
          this.showToast(err?.message || L('プロファイルの更新に失敗しました', 'Failed to update trackball profile'));
        }
      }

      // If editing the ball's currently active default mode, mirror live to cormoran_rip too
      const proc = (this.device.rip.processors || []).find((p) => p.id === procId);
      const isActiveMode = proc && (proc.xyToScrollEnabled ? 'scroll' : 'cursor') === modeKey;
      if (isActiveMode) {
        if (patch.speedPct !== undefined) {
          const { mul, div } = percentToScale(patch.speedPct);
          await this.updateRipScale(procId, mul, div);
        } else if (patch.rotationDegrees !== undefined) {
          await this.updateRipField(procId, { setRotation: { id: procId, value: patch.rotationDegrees, writeMode: RIP_WRITE_MODE.MEMORY } }, { rotationDegrees: patch.rotationDegrees });
        } else if (patch.xySwap !== undefined) {
          await this.updateRipField(procId, { setXySwapEnabled: { id: procId, enabled: patch.xySwap, writeMode: RIP_WRITE_MODE.MEMORY } }, { xySwapEnabled: patch.xySwap });
        } else if (patch.xInvert !== undefined) {
          await this.updateRipField(procId, { setXInvert: { id: procId, invert: patch.xInvert, writeMode: RIP_WRITE_MODE.MEMORY } }, { xInvert: patch.xInvert });
        } else if (patch.yInvert !== undefined) {
          await this.updateRipField(procId, { setYInvert: { id: procId, invert: patch.yInvert, writeMode: RIP_WRITE_MODE.MEMORY } }, { yInvert: patch.yInvert });
        } else if (patch.axisSnapMode !== undefined) {
          await this.updateRipField(procId, { setAxisSnapMode: { id: procId, mode: patch.axisSnapMode, writeMode: RIP_WRITE_MODE.MEMORY } }, { axisSnapMode: patch.axisSnapMode });
        } else if (patch.inertiaEnabled !== undefined) {
          await this.updateRipField(procId, { setInertiaEnabled: { id: procId, enabled: patch.inertiaEnabled, writeMode: RIP_WRITE_MODE.MEMORY } }, { inertiaEnabled: patch.inertiaEnabled });
        } else if (patch.amlEnabled !== undefined) {
          await this.updateRipField(procId, { setTempLayerEnabled: { id: procId, enabled: Boolean(patch.amlEnabled), writeMode: RIP_WRITE_MODE.MEMORY } }, { tempLayerEnabled: Boolean(patch.amlEnabled) });
        }
      } else {
        this.render();
      }
    } finally {
      this._suppressTbUndo = false;
    }
  }

  scheduleTbProfAutoSave() {
    clearTimeout(this.tbProfAutoSaveTimer);
    this.startTrackballPreviewTimer();
  }

  async saveTbProfToDevice() {
    const tp = this.device.tbProf;
    if (!this.device.connected || !tp.supported || tp.csSubsystemIndex === null || tp.profSubsystemIndex === null || !tp.dirty) return;
    if (tp.saving) {
      this.scheduleTbProfAutoSave();
      return;
    }
    tp.saving = true;
    tp.dirty = false;
    this.render();
    try {
      await this.device.client.saveTrackballProfiles(tp.csSubsystemIndex, tp.profSubsystemIndex);
    } catch (err) {
      tp.dirty = true;
      this.showToast(err?.message || L('プロファイルの自動保存に失敗しました', 'Failed to auto-save trackball profiles'));
    } finally {
      tp.saving = false;
      this.render();
    }
  }

  async updateTrackballGesture(side, dirIdx, hidUsage) {
    const gs = this.device.gestures;
    if (!gs[side] || dirIdx < 0 || dirIdx >= GESTURE_DIRECTIONS.length) return;
    this.recordTrackballUndo();
    gs[side][dirIdx] = (Number(hidUsage) || 0) >>> 0;
    if (this.device.connected && gs.supported && gs.csSubsystemIndex !== null && gs.gestSubsystemIndex !== null) {
      try {
        await this.device.client.writeTrackballGestureList(gs.csSubsystemIndex, gs.gestSubsystemIndex, side, gs[side], CS_WRITE_MODE.MEMORY);
        gs.dirty = true;
        this.scheduleGestureAutoSave();
      } catch (err) {
        this.showToast(err?.message || L('ジェスチャーの更新に失敗しました', 'Failed to update gesture'));
      }
    }
    this.render();
  }

  async updateTrackballGestureThreshold(rawVal) {
    this.recordTrackballUndo();
    const gs = this.device.gestures;
    const val = Math.max(10, Math.min(200, Math.round(Number(rawVal) || 40)));
    gs.threshold = val;
    if (this.device.connected && gs.supported && gs.csSubsystemIndex !== null && gs.gestSubsystemIndex !== null) {
      try {
        await this.device.client.writeTrackballGestureThreshold(gs.csSubsystemIndex, gs.gestSubsystemIndex, val, CS_WRITE_MODE.MEMORY);
        gs.dirty = true;
        this.scheduleGestureAutoSave();
      } catch (err) {
        this.showToast(err?.message || L('ジェスチャー感度の更新に失敗しました', 'Failed to update gesture threshold'));
      }
    }
    this.render();
  }

  async updateTrackballGestureStopDelay(rawVal) {
    this.recordTrackballUndo();
    const gs = this.device.gestures;
    const val = Math.max(30, Math.min(1000, Math.round(Number(rawVal) || 140)));
    gs.stopDelayMs = val;
    if (this.device.connected && gs.supported && gs.csSubsystemIndex !== null && gs.gestSubsystemIndex !== null) {
      try {
        await this.device.client.writeTrackballGestureStopDelay(gs.csSubsystemIndex, gs.gestSubsystemIndex, val, CS_WRITE_MODE.MEMORY);
        gs.dirty = true;
        this.scheduleGestureAutoSave();
      } catch (err) {
        this.showToast(err?.message || L('発動待ち時間の更新に失敗しました', 'Failed to update gesture stop delay'));
      }
    }
    this.render();
  }

  scheduleGestureAutoSave() {
    clearTimeout(this.gestAutoSaveTimer);
    this.startTrackballPreviewTimer();
  }

  async saveGesturesToDevice() {
    const gs = this.device.gestures;
    if (!this.device.connected || !gs.supported || gs.csSubsystemIndex === null || gs.gestSubsystemIndex === null || !gs.dirty) return;
    if (gs.saving) {
      this.scheduleGestureAutoSave();
      return;
    }
    gs.saving = true;
    gs.dirty = false;
    this.render();
    try {
      await this.device.client.saveTrackballGestures(gs.csSubsystemIndex, gs.gestSubsystemIndex);
    } catch (err) {
      gs.dirty = true;
      this.showToast(err?.message || L('ジェスチャーの自動保存に失敗しました', 'Failed to auto-save gestures'));
    } finally {
      gs.saving = false;
      this.render();
    }
  }

  async updateLayerLedMode(mode) {
    const ll = this.device.layerLed;
    ll.mode = Math.max(0, Math.min(2, Number(mode) || 0));
    if (this.device.connected && ll.supported && ll.csSubsystemIndex !== null && ll.ledSubsystemIndex !== null) {
      try {
        await this.device.client.writeLayerLedSetting(
          ll.csSubsystemIndex,
          ll.ledSubsystemIndex,
          'mode',
          { int32Value: ll.mode },
          CS_WRITE_MODE.MEMORY
        );
        ll.dirty = true;
        this.scheduleLedAutoSave();
      } catch (err) {
        this.showToast(err?.message || L('LEDモードの変更に失敗しました', 'Failed to change the LED mode'));
      }
    }
    this.render();
  }

  async updateLayerLedBlinkMs(blinkMs) {
    const ll = this.device.layerLed;
    ll.blinkMs = Math.max(50, Math.min(2000, Number(blinkMs) || 250));
    if (this.device.connected && ll.supported && ll.csSubsystemIndex !== null && ll.ledSubsystemIndex !== null) {
      try {
        await this.device.client.writeLayerLedSetting(
          ll.csSubsystemIndex,
          ll.ledSubsystemIndex,
          'blink_ms',
          { int32Value: ll.blinkMs },
          CS_WRITE_MODE.MEMORY
        );
        ll.dirty = true;
        this.scheduleLedAutoSave();
      } catch (err) {
        this.showToast(err?.message || L('LED点滅時間の変更に失敗しました', 'Failed to change the LED blink time'));
      }
    }
    this.render();
  }

  async updateLayerLedColor(layerIdx, colorId) {
    const ll = this.device.layerLed;
    const len = Math.max(8, this.config.layers.length, ll.colors.length);
    const next = Array.from({ length: Math.min(16, len) }, (_, i) => (ll.colors[i] ?? 0) & 0x07);
    if (layerIdx >= 0 && layerIdx < next.length) {
      next[layerIdx] = colorId & 0x07;
    }
    ll.colors = next;
    if (this.device.connected && ll.supported && ll.csSubsystemIndex !== null && ll.ledSubsystemIndex !== null) {
      try {
        await this.device.client.writeLayerLedSetting(
          ll.csSubsystemIndex,
          ll.ledSubsystemIndex,
          'layer_colors',
          { bytesValue: new Uint8Array(next) },
          CS_WRITE_MODE.MEMORY
        );
        ll.dirty = true;
        this.scheduleLedAutoSave();
      } catch (err) {
        this.showToast(err?.message || L('レイヤーLED色の変更に失敗しました', 'Failed to change the layer LED color'));
      }
    }
    this.render();
  }

  scheduleLedAutoSave(delayMs = 800) {
    clearTimeout(this.ledAutoSaveTimer);
    this.ledAutoSaveTimer = setTimeout(() => this.saveLayerLedToDevice(), delayMs);
  }

  async saveLayerLedToDevice() {
    const ll = this.device.layerLed;
    if (!this.device.connected || !ll.supported || ll.csSubsystemIndex === null || ll.ledSubsystemIndex === null || !ll.dirty) return;
    if (ll.saving) {
      this.scheduleLedAutoSave();
      return;
    }
    ll.saving = true;
    ll.dirty = false;
    this.render();
    try {
      await this.device.client.saveLayerLedConfig(ll.csSubsystemIndex, ll.ledSubsystemIndex);
    } catch (err) {
      ll.dirty = true;
      this.showToast(err?.message || L('レイヤーLED設定の自動保存に失敗しました', 'Failed to auto-save layer LED settings'));
    } finally {
      ll.saving = false;
      this.render();
    }
  }

  async resetLayerLedOnDevice() {
    const ll = this.device.layerLed;
    if (!this.device.connected || !ll.supported || ll.csSubsystemIndex === null || ll.ledSubsystemIndex === null) return;
    try {
      await this.device.client.resetLayerLedConfig(ll.csSubsystemIndex, ll.ledSubsystemIndex);
      const ledCfg = await this.device.client.fetchLayerLedConfig(ll.csSubsystemIndex, ll.ledSubsystemIndex);
      ll.mode = ledCfg.mode;
      ll.blinkMs = ledCfg.blinkMs;
      ll.colors = ledCfg.colors;
      ll.dirty = false;
      // The tool's default lighting mode is always-on, whatever the firmware default is.
      if (ll.mode !== 2) await this.updateLayerLedMode(2);
      this.showToast(L('レイヤーLED設定を初期値に戻しました', 'Layer LED settings reset to defaults'));
      this.render();
    } catch (err) {
      this.showToast(err?.message || L('LED設定のリセットに失敗しました', 'Failed to reset LED settings'));
    }
  }

  async saveRtComboToDevice(combo) {
    const client = this.device.client;
    const subIdx = this.device.rtCombos.subsystemIndex;
    if (!client || !this.device.connected || subIdx === null || combo?.rtIndex === undefined) return;
    this.device.rtCombos.saving = true;
    this.render();
    try {
      const devB = appBindingToDeviceBinding(combo.binding, this.device.behaviorCatalog, this.config.layers);
      if (!devB) {
        throw new Error(L(`${formatBindingZmk(combo.binding)} は実機ビヘイビアに変換できません。`, `${formatBindingZmk(combo.binding)} cannot be converted to a keyboard behavior.`));
      }
      let layerMask = 0;
      if (combo.enabled === false) {
        layerMask = RT_COMBO_DISABLED_LAYER_MASK;
      } else if (Array.isArray(combo.layers) && combo.layers.length > 0) {
        for (const lIdx of combo.layers) {
          if (lIdx >= 0 && lIdx < 31) layerMask = (layerMask | ((1 << lIdx) >>> 0)) >>> 0;
        }
      }
      if (this.device.rtCombos.mode === 'pyuron' && this.device.rtCombos.csSubsystemIndex !== null) {
        let pyLayerMask = 0;
        if (Array.isArray(combo.layers) && combo.layers.length > 0) {
          for (const lIdx of combo.layers) {
            if (lIdx >= 0 && lIdx < 31) pyLayerMask = (pyLayerMask | ((1 << lIdx) >>> 0)) >>> 0;
          }
        }
        await client.writePyuronCombo(this.device.rtCombos.csSubsystemIndex, subIdx, combo.rtIndex, {
          enabled: combo.enabled !== false,
          slowRelease: Boolean(combo.slowRelease),
          keyPositions: combo.positions || [0, 1],
          timeoutMs: Math.max(15, Number(combo.timeoutMs) || 50),
          layerMask: pyLayerMask,
          binding: devB
        }, CS_WRITE_MODE.PERSIST);
        const refreshed = await client.fetchPyuronCombos(this.device.rtCombos.csSubsystemIndex, subIdx);
        this.device.rtCombos.items = refreshed;
      } else {
        await client.setRtComboField(subIdx, combo.rtIndex, { binding: devB });
        await client.setRtComboField(subIdx, combo.rtIndex, { timeoutMs: Math.max(15, Number(combo.timeoutMs) || 50) });
        await client.setRtComboField(subIdx, combo.rtIndex, { requirePriorIdleMs: Number(combo.requirePriorIdleMs ?? -1) });
        await client.setRtComboField(subIdx, combo.rtIndex, { slowRelease: Boolean(combo.slowRelease) });
        await client.setRtComboField(subIdx, combo.rtIndex, { layerMask });
        const refreshed = await client.fetchRtCombos(subIdx);
        this.device.rtCombos.items = refreshed;
      }
      this.savedBaseline = clone(this.config);
      this.showToast(L(`コンボ #${combo.rtIndex} を実機Flashに保存しました（再ビルド不要・即時有効）`, `Saved combo #${combo.rtIndex} to keyboard flash (active now, no rebuild needed)`));
    } catch (err) {
      this.showToast(err?.message || L('コンボの実機保存に失敗しました', 'Failed to save the combo to the keyboard'));
    } finally {
      this.device.rtCombos.saving = false;
      this.render();
    }
  }

  async toggleRtComboEnabled(comboId) {
    const combo = (this.config.combos || []).find((x) => x.id === comboId);
    if (!combo) return;
    const prevEnabled = combo.enabled !== false;
    const nextEnabled = !prevEnabled;
    this.commitChange((c) => {
      const target = c.combos.find((x) => x.id === comboId);
      if (target) target.enabled = nextEnabled;
    });

    const client = this.device.client;
    const subIdx = this.device.rtCombos.subsystemIndex;
    if (!client || !this.device.connected || subIdx === null || combo.rtIndex === undefined) return;

    this.device.rtCombos.saving = true;
    this.render();
    try {
      if (this.device.rtCombos.mode === 'pyuron' && this.device.rtCombos.csSubsystemIndex !== null) {
        const devB = appBindingToDeviceBinding(combo.binding, this.device.behaviorCatalog, this.config.layers)
          || { behaviorId: 0, param1: 0, param2: 0 };
        let pyLayerMask = 0;
        if (Array.isArray(combo.layers) && combo.layers.length > 0) {
          for (const lIdx of combo.layers) {
            if (lIdx >= 0 && lIdx < 31) pyLayerMask = (pyLayerMask | ((1 << lIdx) >>> 0)) >>> 0;
          }
        }
        await client.writePyuronCombo(this.device.rtCombos.csSubsystemIndex, subIdx, combo.rtIndex, {
          enabled: nextEnabled,
          slowRelease: Boolean(combo.slowRelease),
          keyPositions: combo.positions || [0, 1],
          timeoutMs: Math.max(15, Number(combo.timeoutMs) || 50),
          layerMask: pyLayerMask,
          binding: devB
        }, CS_WRITE_MODE.PERSIST);
      } else {
        let layerMask = 0;
        if (!nextEnabled) {
          layerMask = RT_COMBO_DISABLED_LAYER_MASK;
        } else if (Array.isArray(combo.layers) && combo.layers.length > 0) {
          for (const lIdx of combo.layers) {
            if (lIdx >= 0 && lIdx < 31) layerMask = (layerMask | ((1 << lIdx) >>> 0)) >>> 0;
          }
        }
        await client.setRtComboField(subIdx, combo.rtIndex, { layerMask });
      }
      this.savedBaseline = clone(this.config);
      this.showToast(
        nextEnabled
          ? L(`コンボ #${combo.rtIndex} を有効にしました（即時保存）`, `Enabled combo #${combo.rtIndex} (saved)`)
          : L(`コンボ #${combo.rtIndex} を無効にしました（即時保存）`, `Disabled combo #${combo.rtIndex} (saved)`)
      );
    } catch (err) {
      this.commitChange((c) => {
        const target = c.combos.find((x) => x.id === comboId);
        if (target) target.enabled = prevEnabled;
      });
      this.showToast(err?.message || L('コンボの有効切替の保存に失敗しました', 'Failed to save combo toggle'));
    } finally {
      this.device.rtCombos.saving = false;
      this.render();
    }
  }

  async resetRtComboOnDevice(combo) {
    const client = this.device.client;
    const subIdx = this.device.rtCombos.subsystemIndex;
    if (!client || !this.device.connected || subIdx === null || combo?.rtIndex === undefined) return;
    try {
      if (this.device.rtCombos.mode === 'pyuron' && this.device.rtCombos.csSubsystemIndex !== null) {
        await client.resetPyuronCombo(this.device.rtCombos.csSubsystemIndex, subIdx, combo.rtIndex);
      } else {
        await client.resetRtCombo(subIdx, combo.rtIndex);
      }
      await this.loadCustomRuntimeSubsystems();
      this.showToast(L(`コンボ #${combo.rtIndex} をファームウェア初期値にリセットしました`, `Reset combo #${combo.rtIndex} to firmware defaults`));
    } catch (err) {
      this.showToast(err?.message || L('コンボのリセットに失敗しました', 'Failed to reset the combo'));
    }
  }

  async saveRtMacroToDevice(macro) {
    const client = this.device.client;
    const subIdx = this.device.rtMacros.subsystemIndex;
    if (!client || !this.device.connected || subIdx === null || macro?.rtSlot === undefined) return;
    this.device.rtMacros.saving = true;
    this.render();
    try {
      const rtSteps = this.uiStepsToRtSteps(macro.steps || []);
      await client.setRtMacro(subIdx, macro.rtSlot, rtSteps);
      this.savedBaseline = clone(this.config);
      this.showToast(L(`マクロ Slot ${macro.rtSlot} (${rtSteps.length}ステップ) を実機Flashに保存しました`, `Saved macro slot ${macro.rtSlot} (${rtSteps.length} steps) to keyboard flash`));
    } catch (err) {
      this.showToast(err?.message || L('マクロの実機保存に失敗しました', 'Failed to save the macro to the keyboard'));
    } finally {
      this.device.rtMacros.saving = false;
      this.render();
    }
  }

  // Hold-Tap timing is sent to the keyboard (which stores it in flash) shortly after the last edit.
  scheduleHoldTapAutoSave(slotIdx, delayMs = 600) {
    const ht = this.device.rtHoldTap;
    ht.pending = true;
    ht.pendingSlots = ht.pendingSlots || new Set();
    ht.pendingSlots.add(slotIdx);
    clearTimeout(this.holdTapAutoSaveTimer);
    this.holdTapAutoSaveTimer = setTimeout(() => this.flushHoldTapAutoSave(), delayMs);
  }

  async flushHoldTapAutoSave() {
    const ht = this.device.rtHoldTap;
    if (ht.saving) {
      this.holdTapAutoSaveTimer = setTimeout(() => this.flushHoldTapAutoSave(), 400);
      return;
    }
    const slots = [...(ht.pendingSlots || [])];
    ht.pendingSlots = new Set();
    ht.pending = false;
    if (slots.length === 0) return;
    ht.saving = true;
    this.render();
    try {
      for (const slotIdx of slots) await this.saveRtHoldTapToDevice(slotIdx);
    } finally {
      ht.saving = false;
      this.render();
    }
  }

  async saveRtHoldTapToDevice(slotIdx) {
    const client = this.device.client;
    const subIdx = this.device.rtHoldTap.subsystemIndex;
    if (!client || !this.device.connected || subIdx === null) return;
    const target = this.device.rtHoldTap.slots.find((s) => s.slot === slotIdx);
    if (!target) return;
    try {
      await client.setRtHoldTap(subIdx, slotIdx, target);
      if (this.savedBaseline) this.savedBaseline.behaviorSettings = clone(this.config.behaviorSettings);
    } catch (err) {
      this.showToast(err?.message || L('Hold-Tap設定の実機保存に失敗しました', 'Failed to save Hold-Tap settings to the keyboard'));
    }
  }

  async resetRtHoldTapOnDevice(slotIdx) {
    const client = this.device.client;
    const subIdx = this.device.rtHoldTap.subsystemIndex;
    if (!client || !this.device.connected || subIdx === null) return;
    try {
      await client.resetRtHoldTap(subIdx, slotIdx);
      await this.loadCustomRuntimeSubsystems();
      this.showToast(L(`Hold-Tap Slot ${slotIdx} を初期値にリセットしました`, `Reset Hold-Tap slot ${slotIdx} to defaults`));
    } catch (err) {
      this.showToast(err?.message || L('Hold-Tapのリセットに失敗しました', 'Failed to reset Hold-Tap'));
    }
  }

  async updateRipField(procId, ripReq, localPatch) {
    const client = this.device.client;
    const subIdx = this.device.rip.subsystemIndex;
    if (!client || !this.device.connected || subIdx === null) return;
    this.recordTrackballUndo();
    try {
      await client.ripSetField(subIdx, ripReq);
      const target = this.device.rip.processors.find((p) => p.id === procId);
      if (target && localPatch) Object.assign(target, localPatch);
      this.device.rip.dirty = true;
      this.scheduleRipAutoSave();
      this.render();
    } catch (err) {
      this.showToast(err?.message || L('実機トラックボール設定の送信に失敗しました', 'Failed to send trackball settings to the keyboard'));
    }
  }

  // Speed is shown as a percentage but the firmware stores it as multiplier / divisor.
  async updateRipScale(procId, mul, div) {
    const client = this.device.client;
    const subIdx = this.device.rip.subsystemIndex;
    if (!client || !this.device.connected || subIdx === null) return;
    const target = this.device.rip.processors.find((p) => p.id === procId);
    if (target && target.scaleMultiplier === mul && target.scaleDivisor === div) {
      this.render();
      return;
    }
    this.recordTrackballUndo();
    try {
      await client.ripSetField(subIdx, { setScaleMultiplier: { id: procId, value: mul, writeMode: RIP_WRITE_MODE.MEMORY } });
      await client.ripSetField(subIdx, { setScaleDivisor: { id: procId, value: div, writeMode: RIP_WRITE_MODE.MEMORY } });
      if (target) Object.assign(target, { scaleMultiplier: mul, scaleDivisor: div });
      this.device.rip.dirty = true;
      this.scheduleRipAutoSave();
      this.render();
    } catch (err) {
      this.showToast(err?.message || L('実機トラックボール設定の送信に失敗しました', 'Failed to send trackball settings to the keyboard'));
    }
  }

  // Live trackball changes go to RAM right away for 30s preview; flash is written when the user clicks Save.
  scheduleRipAutoSave() {
    clearTimeout(this.ripAutoSaveTimer);
    this.startTrackballPreviewTimer();
  }

  async saveAllTrackballSettings() {
    if (!this.device.connected) return;
    this.clearTrackballPreviewTimer();
    const tasks = [];
    if (this.device.rip.dirty) tasks.push(() => this.saveRipToFlash());
    if (this.device.deadzone.dirty) tasks.push(() => this.saveDeadzoneToDevice());
    if (this.device.tbProf.dirty) tasks.push(() => this.saveTbProfToDevice());
    if (this.device.gestures.dirty) tasks.push(() => this.saveGesturesToDevice());
    if (tasks.length === 0) return;
    for (const run of tasks) {
      await run();
    }
    const stillDirty = this.device.rip.dirty || this.device.deadzone.dirty || this.device.tbProf.dirty || this.device.gestures.dirty;
    if (!stillDirty) {
      this.showToast(L('トラックボール設定をキーボードに保存しました', 'Saved trackball settings to keyboard'));
    }
  }

  async saveRipToFlash() {
    const client = this.device.client;
    const subIdx = this.device.rip.subsystemIndex;
    if (!client || !this.device.connected || subIdx === null || !this.device.rip.dirty) return;
    if (this.device.rip.saving) {
      this.scheduleRipAutoSave();
      return;
    }
    this.device.rip.saving = true;
    this.device.rip.dirty = false;
    this.render();
    try {
      await client.ripSaveAll(subIdx);
    } catch (err) {
      this.device.rip.dirty = true;
      this.showToast(err?.message || L('トラックボール設定の自動保存に失敗しました', 'Failed to auto-save trackball settings'));
    } finally {
      this.device.rip.saving = false;
      this.render();
    }
  }

  async resetRipProcessor(procId) {
    const client = this.device.client;
    const subIdx = this.device.rip.subsystemIndex;
    if (!client || !this.device.connected || subIdx === null) return;
    this.recordTrackballUndo();
    try {
      await client.ripResetProcessor(subIdx, procId);
      await this.loadRipFromDevice();
      this.device.rip.dirty = true;
      this.scheduleRipAutoSave(0);
      this.showToast(L(`Processor #${procId} を初期値にリセットしました`, `Reset processor #${procId} to defaults`));
    } catch (err) {
      this.showToast(err?.message || L('リセットに失敗しました', 'Reset failed'));
    }
  }

  async saveToDevice() {
    if (!this.device.client || !this.device.connected || this.device.saving) return;
    if (this.device.lockState !== LOCK_STATE.UNLOCKED) {
      this.showToast(L('キーボードがロック中です。&studio_unlock を押してください', 'The keyboard is locked. Press &studio_unlock.'));
      return;
    }

    this.device.saving = true;
    this.render();
    try {
      const { diffs, warnings } = await syncAndSaveChangesToDevice(
        this.device.client,
        this.config.layers,
        this.device.snapshotLayers,
        this.device.behaviorCatalog
      );
      await this.loadFromDevice();
      const msg = warnings.length > 0
        ? L(`保存完了 (${diffs.totalChanges}件反映 / 注意: ${warnings[0]})`, `Saved (${diffs.totalChanges} changes / note: ${warnings[0]})`)
        : L(`変更した ${diffs.totalChanges} 件をキーボードに保存しました (Flash書き込み完了)`, `Saved ${diffs.totalChanges} changes to the keyboard (flash write complete)`);
      this.showToast(msg);
    } catch (err) {
      this.showToast(err?.message || L('キーボードへの保存に失敗しました', 'Failed to save to the keyboard'));
    } finally {
      this.device.saving = false;
      this.render();
    }
  }

  async discardDeviceChanges() {
    if (!this.device.client || !this.device.connected) return;
    try {
      await this.device.client.discardChanges();
      await this.loadFromDevice();
      this.showToast(L('変更を破棄し、キーボード内の保存状態に戻しました', 'Discarded changes and restored the state saved on the keyboard'));
    } catch (err) {
      this.showToast(err?.message || L('変更の破棄に失敗しました', 'Failed to discard changes'));
    }
  }

  async disconnectDevice() {
    this.clearTrackballPreviewTimer();
    clearTimeout(this.ripAutoSaveTimer);
    clearTimeout(this.ledAutoSaveTimer);
    clearTimeout(this.dzAutoSaveTimer);
    clearTimeout(this.tbProfAutoSaveTimer);
    clearTimeout(this.gestAutoSaveTimer);
    if (this.device.layerLed?.dirty) {
      try { await this.saveLayerLedToDevice(); } catch (_) { /* best effort before disconnect */ }
    }
    clearTimeout(this.holdTapAutoSaveTimer);
    if (this.device.rtHoldTap?.pending) {
      try { await this.flushHoldTapAutoSave(); } catch (_) { /* best effort before disconnect */ }
    }
    if (this.device.client) {
      await this.device.client.disconnect();
    }
    this.device.connected = false;
    this.device.client = null;
    this.device.snapshotLayers = null;
    this.device.behaviorCatalog = null;
    this.device.unsavedOnDevice = false;
    this.device.rip = {
      supported: false,
      subsystemIndex: null,
      processors: [],
      dirty: false,
      saving: false
    };
    this.render();
    this.showToast(L('キーボードから切断しました', 'Disconnected from the keyboard'));
  }

  isKeyDirty(layerIdx, keyIdx) {
    if (!this.device.connected || !this.device.snapshotLayers) return false;
    const cur = this.config.layers[layerIdx]?.bindings?.[keyIdx];
    const snap = this.device.snapshotLayers[layerIdx]?.bindings?.[keyIdx];
    if (!snap) return true;
    return formatBindingZmk(cur) !== formatBindingZmk(snap);
  }

  renderTrackballSlot(side, extraStyle = '', variant = '') {
    const ball = this.config.trackballs[side];
    const eff = getEffectiveTrackballMode(ball, this.ui.activeLayer);
    const isSelected = this.ui.selection.kind === 'trackball' && this.ui.selection.side === side;

    const orbClass = !ball.enabled ? 'mode-disabled' : side === 'left' ? 'mode-scroll' : 'mode-cursor';

    return `
      <div class="trackball-slot ${variant} ${isSelected ? 'selected' : ''} ${!ball.enabled ? 'disabled' : ''}"
           data-select-ball="${side}"
           style="${extraStyle}"
           title="${side === 'left' ? this.t('leftBall') : this.t('rightBall')}">
        <div class="trackball-orb ${orbClass}"></div>
        <div class="trackball-label">${side === 'left' ? 'L-BALL' : 'R-BALL'}</div>
      </div>
    `;
  }

  renderKeycap(keyDef) {
    const layer = this.config.layers[this.ui.activeLayer];
    const binding = layer?.bindings?.[keyDef.id] || { type: 'trans' };
    const osLayout = this.config.meta?.osLayout || 'jis';
    const isSelected = this.ui.selection.kind === 'key' && this.ui.selection.index === keyDef.id;
    const isTrans = binding.type === 'trans';
    const baseBinding = isTrans && this.ui.activeLayer > 0
      ? this.config.layers[0]?.bindings?.[keyDef.id]
      : null;
    const effectiveBinding = baseBinding && baseBinding.type !== 'trans' ? baseBinding : binding;
    const disp = getBindingDisplay(effectiveBinding, this.config.layers, osLayout);
    const isDirty = this.isKeyDirty(this.ui.activeLayer, keyDef.id);
    const hasCombo = (this.config.combos || []).some((c) => c.enabled !== false && (c.positions || []).includes(keyDef.id));
    const transNote = baseBinding && baseBinding.type !== 'trans'
      ? ` (→ ${formatBindingZmk(baseBinding)})`
      : '';

    return `
      <button type="button"
              class="keycap ${keyDef.isEncoder ? 'is-encoder' : ''} ${isSelected ? 'selected' : ''} ${isTrans ? 'is-trans' : ''} ${isDirty ? 'is-dirty' : ''}"
              data-select-key="${keyDef.id}"
              style="grid-column: ${keyDef.col + 1}; grid-row: ${keyDef.row + 1};"
              title="#${keyDef.id} (${keyDef.isEncoder ? L('エンコーダーの押し込み', 'Encoder push') : keyDef.label}): ${escapeHtml(formatBindingZmk(binding))}${escapeHtml(transNote)}${isDirty ? L(' [変更あり]', ' [modified]') : ''}">
        <span class="keycap-idx">${keyDef.id}</span>
        ${isDirty ? `<span class="keycap-dirty-dot" title="${L('未保存の変更', 'Unsaved change')}"></span>` : ''}
        <span class="keycap-tap">${['kp', 'lt', 'mt', 'ht_gest', 'ht_bmode'].includes(effectiveBinding.type) && effectiveBinding.key
          ? renderModColoredLabel(effectiveBinding.key, osLayout)
          : escapeHtml(disp.tap)}</span>
        ${disp.hold ? `<span class="keycap-hold badge-${disp.badge}">${escapeHtml(disp.hold)}</span>` : ''}
      </button>
    `;
  }

  renderKeyboardStage() {
    const leftKeys = KEY_LAYOUT.filter((k) => k.half === 'left').map((k) => this.renderKeycap(k)).join('');
    const rightKeys = KEY_LAYOUT.filter((k) => k.half === 'right').map((k) => this.renderKeycap(k)).join('');
    // Encoders use the inner-upper slot, so balls stay in the bottom row there.
    const placement = KEY_LAYOUT.some((k) => k.isEncoder)
      ? 'bottom-gap'
      : this.config.trackballs?.placement || 'bottom-gap';

    // 'bottom-gap': balls sit in the empty space of the bottom row, between the thumb keys
    // (left: between #33 and #34, right: between #37 and #38).
    const innerLeftBall = placement === 'inner-upper'
      ? this.renderTrackballSlot('left', 'grid-column: 6; grid-row: 1 / span 2;')
      : placement === 'bottom-gap'
        ? this.renderTrackballSlot('left', 'grid-column: 3 / span 2; grid-row: 4;', 'bottom-gap')
        : '';
    const innerRightBall = placement === 'inner-upper'
      ? this.renderTrackballSlot('right', 'grid-column: 1; grid-row: 1 / span 2;')
      : placement === 'bottom-gap'
        ? this.renderTrackballSlot('right', 'grid-column: 3 / span 2; grid-row: 4;', 'bottom-gap')
        : '';
    const thumbRow = placement === 'thumb-inner'
      ? `<div class="thumb-trackball-row">
           ${this.renderTrackballSlot('left')}
           ${this.renderTrackballSlot('right')}
         </div>`
      : '';

    return `
      <div class="keyboard-stage">
        <div class="keyboard-split">
          <div class="half-grid" aria-label="Left half">
            ${leftKeys}
            ${innerLeftBall}
          </div>
          <div class="half-grid" aria-label="Right half">
            ${rightKeys}
            ${innerRightBall}
          </div>
        </div>
        ${thumbRow}
      </div>
    `;
  }

  renderLayerBar() {
    const tabs = this.config.layers.map((layer, idx) => {
      const active = idx === this.ui.activeLayer;
      const ledColor = LAYER_LED_COLORS[(this.device.layerLed.colors[idx] ?? 0) & 0x07] || LAYER_LED_COLORS[0];
      return `
        <div class="layer-tab-wrap ${this.ui.ledPopLayer === idx ? 'open' : ''}" data-led-pop-wrap="${idx}">
          <button type="button" class="layer-tab ${active ? 'active' : ''}" data-layer-idx="${idx}" title="${L('クリックで切替 / ダブルクリックまたは✎で名前変更', 'Click to switch / Double-click or click ✎ to rename')}">
            <span>${idx}: ${escapeHtml(layer.name)}</span>
            <span class="layer-led-mini ${ledColor.isOff ? 'is-off' : ''}" style="--led:${ledColor.hex}; --led-border:${ledColor.border};" title="${escapeHtml(L(`LED: ${ledColor.name}`, `LED: ${ledColor.nameEn || ledColor.name}`))}"></span>
            <span class="layer-rename-btn" role="button" tabindex="0" data-rename-layer-idx="${idx}" title="${L('名前変更', 'Rename')}" aria-label="${L('名前変更', 'Rename')}">✎</span>
          </button>
          ${this.renderLedPopover(idx)}
        </div>
      `;
    }).join('');

    return `
      <div class="layer-bar">
        <div class="layer-tabs">
          ${tabs}
        </div>
      </div>
    `;
  }

  // Layer LED color is set from a popover that opens while the pointer is over a layer tab.
  renderLedPopover(idx) {
    const ll = this.device.layerLed;
    const isLive = this.device.connected && ll.supported;
    const curColor = (ll.colors[idx] ?? 0) & 0x07;
    const curColorObj = LAYER_LED_COLORS[curColor] || LAYER_LED_COLORS[0];
    const swatches = LAYER_LED_COLORS.map((c) => `
      <button type="button"
              class="led-swatch ${curColor === c.id ? 'active' : ''} ${c.isOff ? 'is-off' : ''} ${c.id === 7 || c.id === 3 ? 'is-light' : ''}"
              style="--swatch-bg:${c.hex}; --swatch-border:${c.border};"
              title="${escapeHtml(L(c.name, c.nameEn || c.name))}"
              aria-label="Layer ${idx} ${escapeHtml(L(c.name, c.nameEn || c.name))}"
              data-led-layer="${idx}"
              data-led-layer-color="${c.id}">
        ${c.isOff ? '×' : (curColor === c.id ? '✓' : '')}
      </button>
    `).join('');
    // Always-on first: it is the default.
    const modeOptions = [...LAYER_LED_MODES].sort((a, b) => b.value - a.value).map((m) => `
      <option value="${m.value}" ${ll.mode === m.value ? 'selected' : ''}>${escapeHtml(L(m.label, m.labelEn || m.label))}</option>
    `).join('');
    const statusNote = !isLive
      ? `<div class="led-pop-status muted" style="margin-top:8px;">${this.device.connected ? L('LEDライブ設定に未対応のファームウェアです', 'Firmware has no live LED settings') : L('未接続（接続後に実機へ反映）', 'Not connected (applies once connected)')}</div>`
      : '';
    return `
      <div class="led-pop" role="dialog" aria-label="${escapeHtml(L(`レイヤー ${idx} の LED カラー`, `Layer ${idx} LED color`))}">
        <div class="led-pop-card" style="--led:${curColorObj.hex}; --led-border:${curColorObj.border};">
          <div class="led-pop-head">
            <span class="led-orb ${curColorObj.isOff ? 'is-off' : ''}" aria-hidden="true"></span>
            <div class="led-pop-title">
              <strong>${L(`L${idx} の LED カラー`, `L${idx} LED color`)}</strong>
              <span class="muted">${escapeHtml(L(curColorObj.name, curColorObj.nameEn || curColorObj.name))}</span>
            </div>
            ${isLive ? `<button type="button" class="btn btn-sm led-pop-reset" data-action="led-reset">${L('初期値に戻す', 'Reset')}</button>` : ''}
          </div>
          <div class="led-swatch-row">${swatches}</div>
          <div class="led-pop-divider"></div>
          <div class="led-pop-mode-row">
            <span class="led-pop-label">${L('点灯モード（全レイヤー共通）', 'Lighting mode')}</span>
            <select class="select-input led-pop-mode-select" data-led-mode-select>${modeOptions}</select>
          </div>
          ${ll.mode === 1 ? `
            <label class="led-pop-blink">
              <span>${L('切替時の点滅時間', 'Blink time on switch')}</span>
              <input type="number" min="50" max="2000" step="50" class="num-input" data-led-blink-ms value="${ll.blinkMs}" />
              <span class="muted">ms</span>
            </label>
          ` : ''}
          ${statusNote}
        </div>
      </div>
    `;
  }

  renderBindingControls(binding, scope, { includeRawEdit = true } = {}) {
    const behaviors = [
      { id: 'kp', label: L('&kp 通常キー', '&kp Key press') },
      { id: 'lt', label: L('&lt レイヤー長押し', '&lt Layer-tap') },
      { id: 'mt', label: L('&mt 修飾長押し', '&mt Mod-tap') },
      { id: 'mo', label: L('&mo 一時レイヤー', '&mo Momentary layer') },
      { id: 'to', label: L('&to レイヤー切替', '&to Switch layer') },
      { id: 'tog', label: L('&tog レイヤートグル', '&tog Toggle layer') },
      { id: 'ht_gest', label: L('&ht_gest ジェスチャー長押し', '&ht_gest Gesture hold-tap') },
      { id: 'ht_bmode', label: L('&ht_bmode スクロール長押し', '&ht_bmode Scroll hold-tap') }
    ];

    const layerSelectHtml = (curLayer) => `
      <select class="select-input" style="width:100%" data-binding-layer data-scope="${scope}">
        ${this.config.layers.map((l, idx) => `<option value="${idx}" ${Number(curLayer) === idx ? 'selected' : ''}>${idx}: ${escapeHtml(l.name)}</option>`).join('')}
      </select>
    `;

    let extraControls = '';
    if (binding.type === 'kp' || binding.type === 'lt' || binding.type === 'ht_gest' || binding.type === 'ht_bmode') {
      const keyVal = binding.key || '';
      extraControls += `
        <div class="field">
          <label class="field-label">${this.t('modWrappers')}</label>
          <div class="mod-toggle-row">
            ${['LC', 'LS', 'LA', 'LG'].map((w) => {
              const active = splitModWrappers(keyVal).mods.includes(w);
              const nameMap = { LC: 'Ctrl+', LS: 'Shift+', LA: 'Alt+', LG: 'Win+' };
              return `<button type="button" class="mod-chip mod-chip-${MOD_WRAP_INFO[w].cls} ${active ? 'active' : ''}" data-toggle-wrap="${w}" data-scope="${scope}">${nameMap[w]}</button>`;
            }).join('')}
          </div>
        </div>
      `;
    }
    if (binding.type === 'lt' || binding.type === 'mo' || binding.type === 'to' || binding.type === 'tog' || binding.type === 'sl') {
      extraControls += `
        <div class="field">
          <label class="field-label">${this.t('holdLayer')}</label>
          ${layerSelectHtml(binding.layer ?? 1)}
        </div>
      `;
    }
    if (binding.type === 'mt') {
      extraControls += `
        <div class="field">
          <label class="field-label">${this.t('holdMod')}</label>
          <select class="select-input" style="width:100%" data-binding-mod data-scope="${scope}">
            ${MODIFIER_OPTIONS.map((m) => `<option value="${m.code}" ${binding.mod === m.code ? 'selected' : ''}>${L(m.label, m.labelEn || m.label)} (${m.code})</option>`).join('')}
          </select>
        </div>
      `;
    }
    if (binding.type === 'ht_gest' || binding.type === 'ht_bmode') {
      const ballIdx = binding.ball === 1 ? 1 : 0;
      extraControls += `
        <div class="field">
          <label class="field-label">${binding.type === 'ht_gest' ? L('長押し対象トラックボール（ジェスチャー）', 'Hold target trackball (Gesture)') : L('長押し対象トラックボール（スクロール）', 'Hold target trackball (Scroll)')}</label>
          <select class="select-input" style="width:100%" data-binding-ball data-scope="${scope}">
            <option value="0" ${ballIdx === 0 ? 'selected' : ''}>${L('左トラックボール (L-BALL)', 'Left trackball (L-BALL)')}</option>
            <option value="1" ${ballIdx === 1 ? 'selected' : ''}>${L('右トラックボール (R-BALL)', 'Right trackball (R-BALL)')}</option>
          </select>
        </div>
      `;
    }
    if (binding.type === 'macro') {
      const macros = this.config.macros || [];
      const hasRtMacroBehavior = this.device.rtMacros.supported || Boolean(this.device.behaviorCatalog?.byRole?.get('rt_macro'));
      const slotOptions = hasRtMacroBehavior && !macros.some((m) => m.rtSlot !== undefined)
        ? Array.from({ length: 8 }, (_, s) => ({ name: `rt_macro_${s}`, rtSlot: s, label: `Slot ${s}: &rt_macro ${s}` }))
        : [];
      const allMacroOpts = [
        ...macros.map((mc) => ({
          name: mc.name,
          rtSlot: mc.rtSlot,
          label: mc.rtSlot !== undefined ? `Slot ${mc.rtSlot}: ${mc.name} (&rt_macro ${mc.rtSlot})` : mc.name
        })),
        ...slotOptions
      ];
      extraControls += `
        <div class="field">
          <label class="field-label">${L('マクロ選択', 'Macro')}</label>
          <select class="select-input" style="width:100%" data-binding-macro data-scope="${scope}">
            ${allMacroOpts.length === 0
              ? L('<option value="">マクロがありません</option>', '<option value="">No macros</option>')
              : allMacroOpts.map((mc) => {
                  const val = mc.rtSlot !== undefined ? `rt_slot:${mc.rtSlot}:${mc.name}` : mc.name;
                  const isSel = mc.rtSlot !== undefined
                    ? (binding.slot === mc.rtSlot || binding.name === mc.name)
                    : (binding.name === mc.name);
                  return `<option value="${escapeHtml(val)}" ${isSel ? 'selected' : ''}>${escapeHtml(mc.label)}</option>`;
                }).join('')}
          </select>
        </div>
      `;
    }

    return `
      <div class="field">
        <label class="field-label">${this.t('behaviorType')}</label>
        <div class="behavior-pills">
          ${behaviors.map((bh) => `
            <button type="button" class="behavior-pill ${binding.type === bh.id ? 'active' : ''}" data-set-behavior="${bh.id}" data-scope="${scope}">
              ${escapeHtml(bh.label)}
            </button>
          `).join('')}
        </div>
      </div>

      ${extraControls}

      ${includeRawEdit ? `
        <div class="field">
          <label class="field-label">${L('ZMK直接編集 (Raw Devicetree)', 'Edit ZMK directly (raw devicetree)')}</label>
          <div class="row-gap">
            <input type="text" class="text-input" style="flex:1; font-family:var(--font-mono);" data-raw-binding-input="${scope}" value="${escapeHtml(formatBindingZmk(binding))}" />
            <button type="button" class="btn btn-sm" data-action="apply-raw-binding" data-scope="${scope}">${L('適用', 'Apply')}</button>
          </div>
        </div>
      ` : ''}
    `;
  }

  renderKeycodePicker(binding, scope, osLayout, keyOnly = false) {
    const activeCat = scope === 'combo'
      ? this.ui.comboCategory
      : scope === 'macro'
        ? this.ui.macroCategory
        : scope === 'gesture'
          ? this.ui.gestureCategory
          : this.ui.category;
    const categories = keyOnly
      ? KEY_CATEGORIES.filter((c) => (
        scope === 'gesture'
          ? !['mouse', 'layer', 'system'].includes(c.id)
          : !['mouse', 'layer', 'system', 'special'].includes(c.id)
      ))
      : KEY_CATEGORIES;

    const layoutHint = activeCat === 'symbol'
      ? `<div class="muted" style="font-size:11px; margin-bottom:8px;">
           ${osLayout === 'jis'
             ? L('🇯🇵 <strong>日本語 (JIS) 配列</strong>基準の記号一覧です。ボタンに表示された記号がJIS環境でそのまま入力されるZMKキーコードを自動割当てします。', '🇯🇵 Symbols for the <strong>Japanese (JIS) layout</strong>. Each button assigns the ZMK keycode that types that symbol on a JIS system.')
             : L('🇺🇸 <strong>英語 (US) 配列</strong>基準の記号一覧です。', '🇺🇸 Symbols for the <strong>US layout</strong>.')}
         </div>`
      : '';

    return `
      <div class="cat-tabs">
        ${categories.map((c) => `
          <button type="button" class="cat-tab ${activeCat === c.id ? 'active' : ''}" data-cat="${c.id}" data-scope="${scope}">
            ${this.ui.lang === 'ja' ? c.ja : c.en}
          </button>
        `).join('')}
      </div>
      ${layoutHint}
      <div class="keycode-grid">
        ${this.renderKeycodeGridItems(binding, osLayout, scope, activeCat, keyOnly)}
      </div>
    `;
  }

  renderKeyInspector() {
    if (this.ui.selection.kind === 'trackball') {
      return `
        <div class="tb-live-pane">
          ${this.renderLiveRipSection()}
        </div>
      `;
    }

    const keyIdx = this.ui.selection.index;
    const keyDef = KEY_LAYOUT[keyIdx];
    const binding = this.getSelectedBinding();
    const osLayout = this.config.meta?.osLayout || 'jis';
    const isDirty = this.isKeyDirty(this.ui.activeLayer, keyIdx);
    const snapBinding = isDirty ? this.device.snapshotLayers?.[this.ui.activeLayer]?.bindings?.[keyIdx] : null;
    const isUnlocked = this.device.connected && this.device.lockState === LOCK_STATE.UNLOCKED;
    const diffs = isUnlocked ? computeKeymapDiff(this.config.layers, this.device.snapshotLayers) : { totalChanges: 0 };
    const hasKeymapChanges = diffs.totalChanges > 0 || this.device.unsavedOnDevice;

    return `
      <div class="editor-grid">
        <div class="panel">
          <div class="panel-title panel-title-key">
            <span>${this.t('selectedKey')}: #${keyIdx} (${keyDef.isEncoder ? L('エンコーダーの押し込み', 'Encoder push') : keyDef.label})</span>
            <div class="row-gap" style="width:100%; flex-wrap:wrap; justify-content:space-between;">
              <div class="raw-binding-pill">
                <input type="text"
                       class="raw-binding-pill-input"
                       data-raw-binding-input="key"
                       value="${escapeHtml(formatBindingZmk(binding))}"
                       title="${L('ZMK直接編集 (Raw Devicetree) — 編集してEnterまたは「適用」で反映', 'Edit ZMK directly (raw devicetree) — press Enter or Apply')}"
                       aria-label="${L('ZMK直接編集 (Raw Devicetree)', 'Edit ZMK directly (raw devicetree)')}" />
                <button type="button" class="btn btn-sm raw-binding-pill-btn" data-action="apply-raw-binding" data-scope="key">${L('適用', 'Apply')}</button>
              </div>
              ${isUnlocked ? `
                <button type="button" class="btn btn-sm btn-success nav-save-btn key-save-btn" style="margin-left:auto;" data-action="save-device" ${!hasKeymapChanges || this.device.saving ? 'disabled' : ''}>
                  ${this.device.saving ? L('保存中…', 'Saving…') : L('保存', 'Save')}
                </button>
              ` : ''}
            </div>
          </div>
          ${isDirty && snapBinding ? `
            <div class="info-banner" style="padding:6px 10px; margin-bottom:10px; font-size:11px;">
              ${L('実機保存値:', 'Saved on keyboard:')} <code>${escapeHtml(formatBindingZmk(snapBinding))}</code> ${L('→ 変更後:', '→ New:')} <code>${escapeHtml(formatBindingZmk(binding))}</code>
            </div>
          ` : ''}
          ${this.renderBindingControls(binding, 'key', { includeRawEdit: false })}
        </div>

        <div class="panel">
          ${this.renderKeycodePicker(binding, 'key', osLayout, false)}
        </div>
      </div>
    `;
  }

  renderKeycodeGridItems(binding, osLayout, scope = 'key', cat = this.ui.category, keyOnly = false) {
    if (!keyOnly && cat === 'mouse') {
      return [
        ...MOUSE_BUTTONS.map((m) => `
          <button type="button" class="keycode-btn ${binding.type === 'mkp' && binding.button === m.code ? 'active' : ''}" data-pick-mkp="${m.code}" data-scope="${scope}">
            <span class="kc-main">${escapeHtml(m.short)}</span>
            <span class="kc-sub">${m.code}</span>
          </button>
        `),
        ...MOUSE_SCROLLS.map((s) => `
          <button type="button" class="keycode-btn ${binding.type === 'msc' && binding.direction === s.code ? 'active' : ''}" data-pick-msc="${s.code}" data-scope="${scope}">
            <span class="kc-main">${escapeHtml(s.short)}</span>
            <span class="kc-sub">${s.code}</span>
          </button>
        `),
        `<button type="button" class="keycode-btn ${binding.type === 'ball_mode_l' ? 'active' : ''}" data-set-behavior="ball_mode_l" data-scope="${scope}" title="${L('押している間、左トラックボールをスクロールモードに切り替えます。', 'While held, switches the left trackball to Scroll mode.')}"><span class="kc-main">${L('Lスクロール', 'L Scroll')}</span><span class="kc-sub">L-SCRL</span></button>`,
        `<button type="button" class="keycode-btn ${binding.type === 'ball_mode_r' ? 'active' : ''}" data-set-behavior="ball_mode_r" data-scope="${scope}" title="${L('押している間、右トラックボールをスクロールモードに切り替えます。', 'While held, switches the right trackball to Scroll mode.')}"><span class="kc-main">${L('Rスクロール', 'R Scroll')}</span><span class="kc-sub">R-SCRL</span></button>`,
        `<button type="button" class="keycode-btn ${binding.type === 'ball_gest_l' ? 'active' : ''}" data-set-behavior="ball_gest_l" data-scope="${scope}" title="${L('押しながら左トラックボールを転がして8方向ジェスチャー（左/右/下/上/右回転/左回転/左右/右左）を実行します。', 'Hold and roll the left trackball to trigger 8-way gestures (Left/Right/Down/Up/CW/CCW/Left-Right/Right-Left).')}"><span class="kc-main">${L('Lジェス', 'L Gest')}</span><span class="kc-sub">GEST-L</span></button>`,
        `<button type="button" class="keycode-btn ${binding.type === 'ball_gest_r' ? 'active' : ''}" data-set-behavior="ball_gest_r" data-scope="${scope}" title="${L('押しながら右トラックボールを転がして8方向ジェスチャー（左/右/下/上/右回転/左回転/左右/右左）を実行します。', 'Hold and roll the right trackball to trigger 8-way gestures (Left/Right/Down/Up/CW/CCW/Left-Right/Right-Left).')}"><span class="kc-main">${L('Rジェス', 'R Gest')}</span><span class="kc-sub">GEST-R</span></button>`
      ].join('');
    }

    if (!keyOnly && cat === 'layer') {
      return this.config.layers.flatMap((l, idx) => [
        `<button type="button" class="keycode-btn" data-pick-layer-action="mo:${idx}" data-scope="${scope}"><span class="kc-main">&amp;mo ${idx}</span><span class="kc-sub">${escapeHtml(l.short)}</span></button>`,
        `<button type="button" class="keycode-btn" data-pick-layer-action="to:${idx}" data-scope="${scope}"><span class="kc-main">&amp;to ${idx}</span><span class="kc-sub">${escapeHtml(l.short)}</span></button>`,
        `<button type="button" class="keycode-btn" data-pick-layer-action="tog:${idx}" data-scope="${scope}"><span class="kc-main">&amp;tog ${idx}</span><span class="kc-sub">${escapeHtml(l.short)}</span></button>`
      ]).join('');
    }

    if (!keyOnly && cat === 'system') {
      return [
        ...BT_ACTIONS.map((b) => `
          <button type="button" class="keycode-btn" data-pick-bt="${b.code}" data-scope="${scope}">
            <span class="kc-main">${b.short}</span>
            <span class="kc-sub">${b.code}</span>
          </button>
        `),
        ...OUT_ACTIONS.map((o) => `
          <button type="button" class="keycode-btn" data-pick-out="${o.code}" data-scope="${scope}">
            <span class="kc-main">${o.short}</span>
            <span class="kc-sub">${o.code}</span>
          </button>
        `),
        `<button type="button" class="keycode-btn" data-set-behavior="bootloader" data-scope="${scope}"><span class="kc-main">BOOT</span><span class="kc-sub">bootloader</span></button>`,
        `<button type="button" class="keycode-btn" data-set-behavior="sys_reset" data-scope="${scope}"><span class="kc-main">RESET</span><span class="kc-sub">sys_reset</span></button>`,
        `<button type="button" class="keycode-btn" data-set-behavior="studio_unlock" data-scope="${scope}"><span class="kc-main">UNLOCK</span><span class="kc-sub">studio</span></button>`
      ].join('');
    }

    if ((!keyOnly || scope === 'gesture') && cat === 'special') {
      const configuredMacros = (this.config.macros || []).filter((m) => (m.steps || []).length > 0);
      const macroButtons = configuredMacros.map((m) => {
        const hasSlot = m.rtSlot !== undefined && m.rtSlot !== null;
        const isActive = binding.type === 'macro' && (
          (hasSlot && Number(binding.slot) === Number(m.rtSlot)) ||
          binding.name === m.name
        );
        const mainLabel = hasSlot && m.name === `rt_macro_${m.rtSlot}` ? `Macro ${m.rtSlot}` : (m.name || `Macro ${m.rtSlot ?? ''}`);
        const subLabel = hasSlot ? `&rt_macro ${m.rtSlot}` : `&${m.name}`;
        const stepPreview = (m.steps || []).map((s) => s.key || '').filter(Boolean).slice(0, 6).join(' → ');
        const tip = stepPreview
          ? `${mainLabel} (${subLabel}): ${stepPreview}`
          : `${mainLabel} (${subLabel})`;
        return `<button type="button" class="keycode-btn ${isActive ? 'active' : ''}" data-pick-macro="${escapeHtml(m.name)}" data-pick-macro-slot="${hasSlot ? m.rtSlot : ''}" data-scope="${scope}" title="${escapeHtml(tip)}"><span class="kc-main">${escapeHtml(mainLabel)}</span><span class="kc-sub">${escapeHtml(subLabel)}</span></button>`;
      }).join('');
      if (scope === 'gesture') {
        return macroButtons || `<span class="muted" style="font-size:12px; padding:6px;">${L('マクロタブでステップを設定すると、ここにマクロが表示されます。', 'Configure steps in the Macros tab to assign them here.')}</span>`;
      }
      return `
        <button type="button" class="keycode-btn ${binding.type === 'trans' ? 'active' : ''}" data-set-behavior="trans" data-scope="${scope}" title="${L('透過 (&amp;trans)：このキーには何も割り当てず、下のレイヤー（有効になっている下位レイヤー、最終的にはBASE）と同じ位置のキーの動作をそのまま使います。上のレイヤーで変えたいキーだけ設定し、残りを透過にしておくのが一般的です。', 'Transparent (&amp;trans): assigns nothing to this key and uses the key in the same position on the layer below (an active lower layer, ultimately BASE). Usually you set only the keys you want to change on an upper layer and leave the rest transparent.')}"><span class="kc-main">▽</span><span class="kc-sub">&amp;trans</span></button>
        <button type="button" class="keycode-btn ${binding.type === 'none' ? 'active' : ''}" data-set-behavior="none" data-scope="${scope}" title="${L('無効 (&amp;none)：押しても何も起きないキーにします。下のレイヤーの動作も使わないため、誤って押したくないキーを止めたいときに使います。', 'None (&amp;none): pressing this key does nothing, and the layer below is not used either. Use it to block a key you do not want to press by accident.')}"><span class="kc-main">✕</span><span class="kc-sub">&amp;none</span></button>
        ${macroButtons}
      `;
    }

    const items = getPickerKeycodes(cat, osLayout);
    const isKeyBehavior = binding.type === 'kp' || binding.type === 'lt' || binding.type === 'mt' || binding.type === 'ht_gest' || binding.type === 'ht_bmode';

    return items.map((item) => {
      const isActive = isKeyBehavior && isPickerKeycodeActive(binding.key, item.code, items);
      return `
        <button type="button" class="keycode-btn ${isActive ? 'active' : ''}" data-pick-kp="${escapeHtml(item.code)}" data-scope="${scope}" title="${escapeHtml(item.hint)}">
          <span class="kc-main">${escapeHtml(item.main)}</span>
          <span class="kc-sub">${escapeHtml(item.sub)}</span>
        </button>
      `;
    }).join('');
  }

  renderTrackballCard(side) {
    const ball = this.config.trackballs[side];
    const title = side === 'left' ? this.t('leftBall') : this.t('rightBall');
    const excludedSet = new Set(ball.autoMouse?.excludedPositions || []);

    const renderMiniHalf = (half) => KEY_LAYOUT.filter((k) => k.half === half).map((k) => `
      <button type="button"
              class="mini-key ${excludedSet.has(k.id) ? 'active' : ''}"
              style="grid-column:${k.col + 1}; grid-row:${k.row + 1};"
              data-toggle-excluded="${side}:${k.id}"
              title="Key #${k.id}">${k.id}</button>
    `).join('');

    return `
      <div class="panel">
        <div class="tb-card-header">
          <div class="row-gap">
            <div class="trackball-orb mode-${ball.enabled ? ball.defaultMode : 'disabled'}" style="width:28px;height:28px;margin:0;"></div>
            <strong>${title}</strong>
          </div>
          <label class="checkbox-row">
            <input type="checkbox" data-tb-toggle="${side}" ${ball.enabled ? 'checked' : ''} />
            <span>有効</span>
          </label>
        </div>

        <div class="tb-grid-2">
          <div class="field">
            <label class="field-label">Listener ノード名</label>
            <input type="text" class="text-input" style="font-family:var(--font-mono)" data-tb-prop="${side}:listenerNode" value="${escapeHtml(ball.listenerNode)}" />
          </div>
          <div class="field">
            <label class="field-label">センサー種別</label>
            <select class="select-input" style="width:100%" data-tb-prop="${side}:sensorDriver">
              <option value="pmw3610" ${ball.sensorDriver === 'pmw3610' ? 'selected' : ''}>PMW3610 (省電力)</option>
              <option value="pat9125" ${ball.sensorDriver === 'pat9125' ? 'selected' : ''}>PAT9125</option>
              <option value="cirque" ${ball.sensorDriver === 'cirque' ? 'selected' : ''}>Cirque Pinnacle</option>
              <option value="custom" ${ball.sensorDriver === 'custom' ? 'selected' : ''}>その他</option>
            </select>
          </div>
        </div>

        <div class="field">
          <label class="field-label">基本モード (Base Layer)</label>
          <div class="row-gap">
            ${TRACKBALL_MODES.map((m) => `
              <button type="button" class="behavior-pill ${ball.defaultMode === m.id ? 'active' : ''}" style="flex:1; text-align:center;" data-tb-default-mode="${side}:${m.id}">
                ${this.ui.lang === 'ja' ? m.ja : m.en}
              </button>
            `).join('')}
          </div>
        </div>

        <div class="field">
          <label class="field-label">解像度 (CPI / DPI): <strong>${ball.cpi}</strong></label>
          <input type="range" min="200" max="3200" step="200" style="width:100%" data-tb-cpi="${side}" value="${ball.cpi}" />
        </div>

        <div class="field">
          <label class="field-label">回転角度補正: <strong>${ball.rotationDegrees || 0}°</strong></label>
          <input type="range" min="-180" max="180" step="5" style="width:100%" data-tb-rot="${side}" value="${ball.rotationDegrees || 0}" />
        </div>

        <div class="tb-grid-2">
          <div class="field">
            <label class="field-label">カーソル倍率 (Mul / Div)</label>
            <div class="row-gap">
              <input type="number" min="1" max="10" class="num-input" data-tb-num="${side}:cursorScaleMul" value="${ball.cursorScaleMul}" />
              <span>/</span>
              <input type="number" min="1" max="16" class="num-input" data-tb-num="${side}:cursorScaleDiv" value="${ball.cursorScaleDiv}" />
            </div>
          </div>
          <div class="field">
            <label class="field-label">スクロール倍率 (Mul / Div)</label>
            <div class="row-gap">
              <input type="number" min="1" max="10" class="num-input" data-tb-num="${side}:scrollScaleMul" value="${ball.scrollScaleMul}" />
              <span>/</span>
              <input type="number" min="1" max="32" class="num-input" data-tb-num="${side}:scrollScaleDiv" value="${ball.scrollScaleDiv}" />
            </div>
          </div>
        </div>

        <div class="field">
          <label class="field-label">軸・向き補正</label>
          <div class="row-gap">
            <label class="checkbox-row"><input type="checkbox" data-tb-bool="${side}:swapXY" ${ball.swapXY ? 'checked' : ''} /> ${L('X/Y入替', 'Swap X/Y')}</label>
            <label class="checkbox-row"><input type="checkbox" data-tb-bool="${side}:invertX" ${ball.invertX ? 'checked' : ''} /> ${L('X反転', 'Invert X')}</label>
            <label class="checkbox-row"><input type="checkbox" data-tb-bool="${side}:invertY" ${ball.invertY ? 'checked' : ''} /> ${L('Y反転', 'Invert Y')}</label>
            <label class="checkbox-row"><input type="checkbox" data-tb-bool="${side}:scrollInvertY" ${ball.scrollInvertY ? 'checked' : ''} /> ナチュラルスクロール</label>
          </div>
        </div>

        <div class="field" style="padding-top:10px; border-top:1px solid var(--border-subtle);">
          <div class="row-between" style="margin-bottom:8px;">
            <label class="checkbox-row">
              <input type="checkbox" data-tb-automouse-toggle="${side}" ${ball.autoMouse?.enabled ? 'checked' : ''} />
              <strong>オートマウスレイヤー (zip_temp_layer)</strong>
            </label>
          </div>
          ${ball.autoMouse?.enabled ? `
            <div class="tb-grid-2">
              <div class="field">
                <label class="field-label">${L('切替先レイヤー', 'Target layer')}</label>
                <select class="select-input" style="width:100%" data-tb-automouse-layer="${side}">
                  ${this.config.layers.map((l, idx) => `<option value="${idx}" ${Number(ball.autoMouse.layer) === idx ? 'selected' : ''}>${idx}: ${escapeHtml(l.name)}</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label class="field-label">${L('解除タイムアウト (ms)', 'Release timeout (ms)')}</label>
                <input type="number" min="100" max="5000" step="50" class="num-input" data-tb-automouse-timeout="${side}" value="${ball.autoMouse.timeoutMs}" />
              </div>
            </div>
            <div class="field">
              <label class="field-label">オートマウス解除を無視するキー (excluded-positions: クリックで選択)</label>
              <div class="mini-keyboard">
                <div class="mini-half">${renderMiniHalf('left')}</div>
                <div class="mini-half">${renderMiniHalf('right')}</div>
              </div>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }

  renderSectionSaveBar(section) {
    const isTrackball = section === 'trackballs';
    const diff = computeConfigSectionDiff(this.config, this.savedBaseline);
    const changes = isTrackball
      ? diff.trackballChanges
      : [...diff.comboChanges, ...diff.macroChanges, ...diff.behaviorChanges];
    const hasChanges = changes.length > 0;
    const isFileLoaded = this.sources.dts === 'file';
    const linkedSummary = this.fileStore.getSummary();

    // Firmware behaviors detected from connected keyboard relevant to this section
    let fwBehaviorsHtml = '';
    if (this.device.connected && this.device.behaviorCatalog?.list?.length) {
      const relevant = this.device.behaviorCatalog.list.filter((det) => {
        const n = (det.displayName || '').toLowerCase();
        if (isTrackball) {
          return /mouse|scroll|point|dpi|cpi|ball|sniper|mkp|msc|mmv/.test(n);
        }
        return !['key press', 'layer-tap', 'mod-tap', 'momentary layer', 'to layer', 'toggle layer', 'sticky layer', 'transparent', 'none'].includes(n);
      });
      if (relevant.length > 0) {
        fwBehaviorsHtml = `
          <div style="margin-top:8px; font-size:11px; color:var(--text-secondary);">
            <span>実機 (${escapeHtml(this.device.name)}) から検出したビヘイビア:</span>
            <div class="fw-behavior-chips">
              ${relevant.map((d) => `<span class="pill">${escapeHtml(d.displayName)} (ID:${d.id})</span>`).join('')}
            </div>
          </div>
        `;
      }
    }

    const sourceStatusHtml = isFileLoaded
      ? `<span class="pill" style="border-color:var(--emerald); color:var(--emerald);">📁 読込元: ${escapeHtml(this.sources.dtsLabel)}</span>`
      : `<span class="pill" style="border-color:var(--amber); color:var(--amber);">⚠ 未読込: 初期プリセット表示中 (実機RPCでは取得不可)</span>`;

    const changePreviewHtml = hasChanges
      ? `<div class="diff-list">${changes.map((line) => `<div>• ${escapeHtml(line)}</div>`).join('')}</div>`
      : '';

    const zmkLimitBanner = !isFileLoaded ? `
      <div class="info-banner warn" style="margin-bottom:12px;">
        <strong>設定の読み込み・保存について:</strong>
        ZMKファームウェアの仕様上、USB/BLE（ZMK Studio）接続ではキーマップのみ読み書き可能で、
        <strong>${isTrackball ? 'トラックボール詳細 (CPI・倍率・オートマウス)' : 'コンボ定義・マクロ定義・Hold-Tapタイミング'}</strong> は実機から取得できません（現在は初期プリセットを表示中）。
        下の <strong>「📂 .keymap読込」</strong> または <strong>「📁 configフォルダ読込」</strong> からお使いのZMK設定ファイルを開くと実設定が読み込まれ、変更後に <strong>「💾 設定を保存」</strong> でそのまま上書き保存できます。
      </div>
    ` : '';

    return `
      ${zmkLimitBanner}
      <div class="section-save-bar ${hasChanges ? 'is-dirty' : !isFileLoaded ? 'is-unloaded' : ''}">
        <div style="flex:1; min-width:260px;">
          <div class="row-gap">
            ${sourceStatusHtml}
            ${hasChanges
              ? `<span style="color:var(--cyan); font-weight:600; font-size:12px;">未保存の変更 ${changes.length} 件</span>`
              : `<span style="color:var(--emerald); font-weight:600; font-size:12px;">✓ 変更なし</span>`
            }
          </div>
          ${fwBehaviorsHtml}
          ${changePreviewHtml}
        </div>
        <div class="row-gap">
          <button type="button" class="btn btn-sm" data-action="open-local-keymap" data-preserve-device="1">📂 .keymap読込</button>
          <button type="button" class="btn btn-sm" data-action="open-local-folder" data-preserve-device="1">📁 configフォルダ読込</button>
          <button type="button" class="btn btn-sm" data-action="revert-section" data-section="${section}" ${!hasChanges ? 'disabled' : ''}>↩ 変更を元に戻す</button>
          <button type="button" class="btn btn-sm btn-success" data-action="save-local-files" data-section-label="${isTrackball ? 'トラックボール設定' : 'コンボ・マクロ設定'}">
            💾 ${linkedSummary ? `${escapeHtml(linkedSummary)} に上書き保存` : '設定を保存 (.keymap)'}
          </button>
        </div>
      </div>
    `;
  }

  getRipNumpadSelector(procId, field) {
    if (field === 'speed') return `[data-rip-pct="${procId}"]`;
    if (field === 'rot') return `[data-rip-rot="${procId}"]`;
    if (field === 'amlAct') return `[data-rip-aml-act="${procId}"]`;
    if (field === 'amlDeact') return `[data-rip-aml-deact="${procId}"]`;
    return `[data-rip-pct="${procId}"]`;
  }

  openRipNumpad(procId, field, currentVal, side = null, modeKey = null) {
    const cur = this.ui.ripNumpad;
    if (cur && cur.procId === procId && cur.field === field && cur.modeKey === modeKey) return;
    this.ui.ripNumpad = {
      procId,
      field,
      side,
      modeKey,
      value: String(Math.round(Number(currentVal) || 0)),
      fresh: true
    };
    this.render();
    const inputEl = this.root.querySelector(this.getRipNumpadSelector(procId, field));
    if (inputEl) {
      inputEl.focus();
      inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
    }
  }

  applyRipNumpadKey(key) {
    const np = this.ui.ripNumpad;
    if (!np) return;
    const allowNeg = np.field === 'rot';
    if (key === 'close') {
      this.ui.ripNumpad = null;
      this.render();
      return;
    }
    if (key === 'ok') {
      this.commitRipNumpad();
      return;
    }
    if (key === 'clear') {
      np.value = '';
      np.fresh = false;
    } else if (key === 'back') {
      np.value = np.value.slice(0, -1);
      np.fresh = false;
    } else if (key === 'sign' && allowNeg) {
      if (!np.value || np.value === '0') {
        np.value = '-';
      } else if (np.value.startsWith('-')) {
        np.value = np.value.slice(1);
      } else {
        np.value = `-${np.value}`;
      }
      np.fresh = false;
    } else if (/^[0-9]$/.test(key)) {
      const nextRaw = np.fresh ? key : `${np.value}${key}`;
      const cleaned = sanitizeIntInput(nextRaw, allowNeg);
      const maxLen = np.field === 'amlDeact' ? 5 : (allowNeg && cleaned.startsWith('-') ? 5 : 4);
      if (cleaned.length <= maxLen) {
        np.value = cleaned;
        np.fresh = false;
      }
    }
    this.syncRipNumpadDom();
  }

  syncRipNumpadDom() {
    const np = this.ui.ripNumpad;
    if (!np) return;
    const unit = np.field === 'speed' ? '%' : (np.field === 'rot' ? '°' : ' ms');
    const inputEl = this.root.querySelector(this.getRipNumpadSelector(np.procId, np.field));
    if (inputEl && inputEl.value !== np.value) inputEl.value = np.value;
    const dispEl = this.root.querySelector('.rip-numpad-display');
    if (dispEl) dispEl.textContent = `${np.value || '0'}${unit}`;
  }

  commitRipNumpad(overrideValue) {
    const np = this.ui.ripNumpad;
    if (!np) return;
    const raw = overrideValue !== undefined ? overrideValue : np.value;
    const { procId, field, side, modeKey } = np;
    this.ui.ripNumpad = null;
    if (field === 'speed') {
      const intPct = Math.min(1000, Math.max(1, Math.round(Number(raw) || 100)));
      if (side && modeKey) {
        this.updateTrackballProfileField(procId, side, modeKey, { speedPct: intPct });
      } else {
        const { mul, div } = percentToScale(intPct);
        this.updateRipScale(procId, mul, div);
      }
    } else if (field === 'amlAct') {
      const activationDelayMs = Math.max(0, Math.min(1000, Math.round(Number(raw) || 0)));
      this.updateRipField(procId, { setTempLayerActivationDelay: { id: procId, activationDelayMs, writeMode: RIP_WRITE_MODE.MEMORY } }, { tempLayerActivationDelayMs: activationDelayMs });
    } else if (field === 'amlDeact') {
      const deactivationDelayMs = Math.max(100, Math.min(10000, Math.round(Number(raw) || 500)));
      this.updateRipField(procId, { setTempLayerDeactivationDelay: { id: procId, deactivationDelayMs, writeMode: RIP_WRITE_MODE.MEMORY } }, { tempLayerDeactivationDelayMs: deactivationDelayMs });
    } else {
      const value = Math.max(-180, Math.min(180, Math.round(Number(raw) || 0)));
      if (side && modeKey) {
        this.updateTrackballProfileField(procId, side, modeKey, { rotationDegrees: value });
      } else {
        this.updateRipField(procId, { setRotation: { id: procId, value, writeMode: RIP_WRITE_MODE.MEMORY } }, { rotationDegrees: value });
      }
    }
  }

  renderRipNumpad(procId, field) {
    const np = this.ui.ripNumpad;
    if (!np || np.procId !== procId || np.field !== field) return '';
    const isRot = field === 'rot';
    const unit = isRot ? '°' : (field === 'speed' ? '%' : ' ms');
    const rangeHint = isRot
      ? '-180 〜 180°'
      : (field === 'amlAct' ? '0 〜 1000 ms' : (field === 'amlDeact' ? '100 〜 10000 ms' : '1 〜 1000%'));
    const ariaLabel = isRot
      ? L('回転角度 電卓パッド', 'Rotation number pad')
      : (field === 'amlAct'
        ? L('打鍵後の無効時間 電卓パッド', 'Prior key idle number pad')
        : (field === 'amlDeact'
          ? L('解除タイムアウト 電卓パッド', 'Release timeout number pad')
          : L('速度 電卓パッド', 'Speed number pad')));
    return `
      <div class="rip-numpad" role="dialog" aria-label="${ariaLabel}">
        <div class="rip-numpad-head">
          <div>
            <div class="rip-numpad-display">${escapeHtml(np.value || '0')}${unit}</div>
            <div class="rip-numpad-range">${rangeHint}</div>
          </div>
          <button type="button" class="btn btn-sm rip-numpad-close" data-numpad-key="close" aria-label="${L('閉じる', 'Close')}">✕</button>
        </div>
        <div class="rip-numpad-grid">
          <button type="button" class="rip-numpad-key" data-numpad-key="7">7</button>
          <button type="button" class="rip-numpad-key" data-numpad-key="8">8</button>
          <button type="button" class="rip-numpad-key" data-numpad-key="9">9</button>
          <button type="button" class="rip-numpad-key" data-numpad-key="4">4</button>
          <button type="button" class="rip-numpad-key" data-numpad-key="5">5</button>
          <button type="button" class="rip-numpad-key" data-numpad-key="6">6</button>
          <button type="button" class="rip-numpad-key" data-numpad-key="1">1</button>
          <button type="button" class="rip-numpad-key" data-numpad-key="2">2</button>
          <button type="button" class="rip-numpad-key" data-numpad-key="3">3</button>
          ${isRot
            ? `<button type="button" class="rip-numpad-key rip-numpad-fn" data-numpad-key="sign" title="${L('符号切替 (+/-)', 'Toggle sign (+/-)')}">±</button>`
            : `<button type="button" class="rip-numpad-key rip-numpad-fn" data-numpad-key="clear">C</button>`}
          <button type="button" class="rip-numpad-key" data-numpad-key="0">0</button>
          <button type="button" class="rip-numpad-key rip-numpad-fn" data-numpad-key="back" aria-label="${L('1文字削除', 'Backspace')}">⌫</button>
        </div>
        <div class="rip-numpad-foot">
          ${isRot ? `<button type="button" class="btn btn-sm" data-numpad-key="clear">C</button>` : ''}
          <button type="button" class="btn btn-sm btn-primary rip-numpad-ok" data-numpad-key="ok">${L('確定', 'OK')}</button>
        </div>
      </div>
    `;
  }

  renderLiveRipSection() {
    const rip = this.device.rip;
    const kbName = this.config.meta?.keyboardName || 'dual_trackball_40';

    if (this.device.connected && rip.supported) {
      const procs = rip.processors || [];
      const tbDirty = Boolean(rip.dirty || this.device.deadzone.dirty || this.device.tbProf.dirty || this.device.gestures.dirty);
      const tbSaving = Boolean(rip.saving || this.device.deadzone.saving || this.device.tbProf.saving || this.device.gestures.saving);
      return `
        <div class="rip-panel">
          <div class="row-between rip-panel-header-sticky">
            <div class="row-gap">
              <span class="pill" style="border-color:var(--emerald); color:var(--emerald);">
                <span class="dot" style="background:var(--emerald)"></span>
                ${L(`実機トラックボール ライブ接続中 (cormoran_rip / ${procs.length}基検出)`, `Live trackball connection (cormoran_rip / ${procs.length} detected)`)}
              </span>
              ${tbSaving
                ? `<span style="color:var(--cyan); font-weight:600; font-size:12px;">${L('保存中…', 'Saving…')}</span>`
                : (tbDirty
                  ? `<span data-tb-revert-countdown style="color:var(--amber, #d97706); font-weight:600; font-size:12px;">${L(`● 未保存の変更あり（RAMに仮反映中・残り ${this.tbRevertRemainingSec || 30} 秒で元に戻ります）`, `● Unsaved changes (RAM preview — reverting in ${this.tbRevertRemainingSec || 30}s)`)}</span>`
                  : `<span style="color:var(--emerald); font-weight:600; font-size:12px;">${L('✓ 実機Flashと同期済み', '✓ Synced with flash')}</span>`)
              }
            </div>
            <div class="row-gap">
              <button type="button" class="btn btn-sm btn-success nav-save-btn key-save-btn" data-action="rip-save-all" ${!tbDirty || tbSaving ? 'disabled' : ''}>
                ${tbSaving ? L('保存中…', 'Saving…') : L('保存', 'Save')}
              </button>
            </div>
          </div>

          ${procs.length === 0
            ? `<p class="muted" style="margin-top:10px;">${L('Runtime Input Processor が検出されませんでした。「🔄 実機再読込」を押してください。', 'No Runtime Input Processor was detected. Press "🔄 Reload from keyboard".')}</p>`
            : `<div class="rip-card-grid">
                ${procs.map((p) => {
                  const isLeftBall = /l[-_]?ball|left/i.test(p.name || '') || (!/r[-_]?ball|right/i.test(p.name || '') && p.id === 0);
                  const side = isLeftBall ? 'left' : 'right';
                  const isDefaultGesture = Boolean((this.device.gestures.defaultMask || 0) & (isLeftBall ? 1 : 2));
                  const defaultMode = isDefaultGesture ? 'gesture' : (p.xyToScrollEnabled ? 'scroll' : 'cursor');
                  const activeSubTab = this.ui.ripBallTab?.[side] || defaultMode;
                  const prof = this.device.tbProf[side]?.[activeSubTab === 'gesture' ? (p.xyToScrollEnabled ? 'scroll' : 'cursor') : activeSubTab]
                    || createDefaultTrackballModeProfile(isLeftBall)[p.xyToScrollEnabled ? 'scroll' : 'cursor'];
                  const osLayout = this.config.meta?.osLayout || 'jis';
                  const isScrollTab = activeSubTab === 'scroll';
                  const isCursorTab = activeSubTab === 'cursor';
                  const isGestureTab = activeSubTab === 'gesture';
                  const editG = this.ui.editingGesture;
                  const isEditingThisSide = editG && editG.side === side;
                  const editGRaw = isEditingThisSide ? (this.device.gestures[side]?.[editG.dir] || 0) : 0;
                  const editGBinding = isGestureMacroCode(editGRaw)
                    ? { type: 'macro', slot: editGRaw & 0xFF, name: ((this.config.macros || []).find((m) => Number(m.rtSlot) === (editGRaw & 0xFF))?.name || `rt_macro_${editGRaw & 0xFF}`) }
                    : { type: 'kp', key: editGRaw ? hidUsageToKeycode(editGRaw) : '' };
                  const editGKey = editGBinding.type === 'kp' ? editGBinding.key : '';

                  return `
                    <div class="rip-card ${isLeftBall ? 'rip-card-left' : 'rip-card-right'}">
                      <div class="tb-card-top">
                        <div class="row-gap">
                          <div class="trackball-orb ${isLeftBall ? 'mode-scroll' : 'mode-cursor'}" style="width:28px;height:28px;margin:0;"></div>
                          <div class="tb-card-title-group">
                            <strong class="tb-card-name">${escapeHtml(p.name || `Processor ${p.id}`)}</strong>
                            <span class="tb-card-id">#${p.id} · ${isLeftBall ? L('左トラックボール', 'Left Trackball') : L('右トラックボール', 'Right Trackball')}</span>
                          </div>
                        </div>
                        <button type="button" class="btn btn-sm tb-reset-btn tb-tip" data-rip-reset="${p.id}" data-tip="${L('このトラックボールの速度・回転・反転・AML等をファームウェア初期値へ戻します。', 'Resets this trackball to firmware default settings.')}">${L('初期値に戻す', 'Reset')}</button>
                      </div>

                      <div class="tb-default-bar">
                        <span class="tb-default-lbl tb-tip tb-tip-label" data-tip="${L('キーを押していない通常時のトラックボール動作モードを選びます。', 'Default trackball mode when no modifier/toggle key is held.')}">${L('通常時モード', 'Default mode')}</span>
                        <div class="rip-mode-seg" role="radiogroup" aria-label="${L('デフォルトモード', 'Default mode')}">
                          <button type="button" role="radio" aria-checked="${defaultMode === 'cursor' ? 'true' : 'false'}" class="rip-mode-btn tb-tip ${defaultMode === 'cursor' ? 'active' : ''}" data-rip-mode="${p.id}:${side}:cursor" data-tip="${L('通常時はマウスカーソル移動として動作します。', 'Moves the mouse cursor by default.')}">${L('カーソル', 'Cursor')}</button>
                          <button type="button" role="radio" aria-checked="${defaultMode === 'scroll' ? 'true' : 'false'}" class="rip-mode-btn tb-tip ${defaultMode === 'scroll' ? 'active' : ''}" data-rip-mode="${p.id}:${side}:scroll" data-tip="${L('通常時は縦横スクロールとして動作します。', 'Scrolls vertically and horizontally by default.')}">${L('スクロール', 'Scroll')}</button>
                          <button type="button" role="radio" aria-checked="${defaultMode === 'gesture' ? 'true' : 'false'}" class="rip-mode-btn tb-tip ${defaultMode === 'gesture' ? 'active' : ''}" data-rip-mode="${p.id}:${side}:gesture" data-tip="${L('通常時はボールを転がすだけで10方向ジェスチャーが発動します。', 'Triggers 10-way gestures directly by rolling the ball.')}" ${this.device.gestures.supported ? '' : 'disabled'}>${L('ジェスチャー', 'Gesture')}</button>
                        </div>
                      </div>

                      <div class="rip-subtabs" role="tablist">
                        <button type="button" role="tab" aria-selected="${isCursorTab ? 'true' : 'false'}" class="rip-subtab tb-tip ${isCursorTab ? 'active' : ''}" data-rip-ball-tab="${side}:cursor" data-tip="${L('カーソル移動時の速度・角度・反転・デッドゾーン・加速度・オートマウスレイヤーを設定します。', 'Configure speed, rotation, invert, deadzone, acceleration, and Auto Mouse Layer for Cursor mode.')}">
                          ${L('カーソル設定', 'Cursor')}${defaultMode === 'cursor' ? ` <span class="rip-def-dot" title="${L('デフォルト', 'Default')}"></span>` : ''}
                        </button>
                        <button type="button" role="tab" aria-selected="${isScrollTab ? 'true' : 'false'}" class="rip-subtab tb-tip ${isScrollTab ? 'active' : ''}" data-rip-ball-tab="${side}:scroll" data-tip="${L('スクロール時の速度・角度・反転・軸スナップ・慣性スクロールを設定します。', 'Configure speed, rotation, invert, axis snap, and inertia for Scroll mode.')}">
                          ${L('スクロール設定', 'Scroll')}${defaultMode === 'scroll' ? ` <span class="rip-def-dot" title="${L('デフォルト', 'Default')}"></span>` : ''}
                        </button>
                        <button type="button" role="tab" aria-selected="${isGestureTab ? 'true' : 'false'}" class="rip-subtab tb-tip ${isGestureTab ? 'active' : ''}" data-rip-ball-tab="${side}:gesture" data-tip="${L('10方向ジェスチャーの割当てキーと感度を設定します。', 'Configure 10-way gesture key bindings, sensitivity, and stop delay.')}">
                          ${L('ジェスチャー', 'Gestures')}${defaultMode === 'gesture' ? ` <span class="rip-def-dot" title="${L('デフォルト', 'Default')}"></span>` : ''}
                        </button>
                      </div>

                      ${!isGestureTab ? (() => {
                        const rotDeg = Math.max(-180, Math.min(180, Math.round(Number(prof.rotationDegrees) || 0)));
                        const rotRad = (rotDeg - 90) * Math.PI / 180;
                        const kx = (44 + 28 * Math.cos(rotRad)).toFixed(1);
                        const ky = (44 + 28 * Math.sin(rotRad)).toFixed(1);
                        const arcDeg = rotDeg === 180 ? 179.9 : (rotDeg === -180 ? -179.9 : rotDeg);
                        const arcRad = (arcDeg - 90) * Math.PI / 180;
                        const ax = (44 + 34 * Math.cos(arcRad)).toFixed(1);
                        const ay = (44 + 34 * Math.sin(arcRad)).toFixed(1);
                        const rotArcPath = rotDeg === 0 ? '' : `M 44 10 A 34 34 0 0 ${rotDeg > 0 ? 1 : 0} ${ax} ${ay}`;
                        const rotTicks = Array.from({ length: 24 }, (_, idx) => idx * 15).map((d) => {
                          const r = (d - 90) * Math.PI / 180;
                          const isCard = d % 90 === 0;
                          const isMajor = !isCard && d % 45 === 0;
                          const r1 = isCard ? 30.5 : (isMajor ? 32 : 33.8);
                          const r2 = 37;
                          const x1 = (44 + r1 * Math.cos(r)).toFixed(1);
                          const y1 = (44 + r1 * Math.sin(r)).toFixed(1);
                          const x2 = (44 + r2 * Math.cos(r)).toFixed(1);
                          const y2 = (44 + r2 * Math.sin(r)).toFixed(1);
                          const cls = isCard ? 'is-cardinal' : (isMajor ? 'is-major' : '');
                          return `<line class="rot-dial-tick ${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" />`;
                        }).join('');
                        const speedMaxBar = isScrollTab ? 100 : 400;
                        const speedBarVal = Math.max(1, Math.min(speedMaxBar, Math.round(Number(prof.speedPct) || 100)));
                        const dzVal = Math.max(0, Math.min(200, Number(isLeftBall ? this.device.deadzone.left : this.device.deadzone.right) || 0));
                        const rawCurve = isLeftBall ? this.device.deadzone.accelCurveLeft : this.device.deadzone.accelCurveRight;
                        const accelPts = Array.isArray(rawCurve) && rawCurve.length === 3
                          ? rawCurve.map((v) => Math.max(0, Math.min(100, Number(v) || 0)))
                          : [0, 0, 0];
                        const ay0 = (104 - (accelPts[0] / 100) * 84).toFixed(1);
                        const ay1 = (104 - (accelPts[1] / 100) * 84).toFixed(1);
                        const ay2 = (104 - (accelPts[2] / 100) * 84).toFixed(1);
                        const am0 = `${(1 + accelPts[0] * 0.02).toFixed(1)}x`;
                        const am1 = `${(1 + accelPts[1] * 0.02).toFixed(1)}x`;
                        const am2 = `${(1 + accelPts[2] * 0.02).toFixed(1)}x`;
                        const accelAnyOn = accelPts[0] > 0 || accelPts[1] > 0 || accelPts[2] > 0;
                        const accelBadgeText = accelAnyOn
                          ? `${am0} · ${am1} · ${am2}`
                          : L('無効 (1.0x)', 'Off (1.0x)');
                        return `
                        <div class="tb-stack">
                          <div class="tb-bento-2">
                            <div class="tb-tile numpad-anchor">
                              <label class="tb-tile-label tb-tip tb-tip-label" data-tip="${L('ボールの移動感度（1%〜1000%、100%＝標準）。バーで素早く調整でき、数値クリックで電卓パッドも開きます。', 'Movement speed (1–1000%, 100% = raw). Drag the slider or click the number to open the numpad.')}">${L('速度 (%)', 'Speed (%)')}</label>
                              <div class="tb-speed-box">
                                <input type="text" inputmode="numeric" class="num-input tb-speed-input" data-rip-pct="${p.id}" data-rip-side="${side}" data-rip-mode-key="${activeSubTab}"
                                       value="${this.ui.ripNumpad?.procId === p.id && this.ui.ripNumpad?.field === 'speed' && this.ui.ripNumpad?.modeKey === activeSubTab ? escapeHtml(this.ui.ripNumpad.value) : prof.speedPct}" />
                                <span class="tb-unit-pill">%</span>
                              </div>
                              <div class="tb-speed-slider-wrap">
                                <input type="range" min="1" max="${speedMaxBar}" step="1" class="rip-range tb-speed-range"
                                       data-rip-pct-range="${p.id}" data-rip-side="${side}" data-rip-mode-key="${activeSubTab}"
                                       value="${speedBarVal}" />
                                <div class="tb-range-marks">
                                  <span>1%</span>
                                  <span>${isScrollTab ? '50%' : '100%'}</span>
                                  <span>${speedMaxBar}%</span>
                                </div>
                              </div>
                              ${this.ui.ripNumpad?.modeKey === activeSubTab ? this.renderRipNumpad(p.id, 'speed') : ''}
                            </div>

                            <div class="tb-tile numpad-anchor">
                              <div class="row-between" style="margin-bottom:6px;">
                                <label class="tb-tile-label tb-tip tb-tip-label" style="margin-bottom:0;" data-tip="${L('センサーの傾きを補正する回転角度（-180°〜180°）。ダイヤルは15°刻みで吸着し、数値の直接入力や ±15° ボタンでも調整できます。', 'Rotates sensor axes (-180° to 180°). Dial magnetically snaps to 15° steps, or type directly / use ±15° buttons.')}">${L('回転角度', 'Rotation')}</label>
                                <div class="rot-step-group">
                                  <button type="button" class="btn btn-sm rip-rot-zero" data-rip-rot-step="${p.id}" data-rip-side="${side}" data-rip-mode-key="${activeSubTab}" data-step="-15" title="${L('-15°回転', 'Rotate -15°')}">-15°</button>
                                  <button type="button" class="btn btn-sm rip-rot-zero" data-rip-rot-reset="${p.id}" data-rip-side="${side}" data-rip-mode-key="${activeSubTab}" title="${L('0°に戻す', 'Reset to 0°')}">0°</button>
                                  <button type="button" class="btn btn-sm rip-rot-zero" data-rip-rot-step="${p.id}" data-rip-side="${side}" data-rip-mode-key="${activeSubTab}" data-step="15" title="${L('+15°回転', 'Rotate +15°')}">+15°</button>
                                </div>
                              </div>
                              <div class="rot-dial-wrap">
                                <svg class="rot-dial" viewBox="0 0 88 88" role="slider" aria-label="${L('回転角度', 'Rotation angle')}" aria-valuemin="-180" aria-valuemax="180" aria-valuenow="${rotDeg}"
                                     data-rip-rot-dial="${p.id}" data-rip-side="${side}" data-rip-mode-key="${activeSubTab}">
                                  <defs>
                                    <radialGradient id="dial-bg-${p.id}-${side}" cx="38%" cy="32%" r="70%">
                                      <stop offset="0%" stop-color="#ffffff" />
                                      <stop offset="100%" stop-color="#eef1f6" />
                                    </radialGradient>
                                  </defs>
                                  <circle class="rot-dial-outer" cx="44" cy="44" r="40" />
                                  <circle class="rot-dial-ring" cx="44" cy="44" r="34" fill="url(#dial-bg-${p.id}-${side})" />
                                  <path class="rot-dial-arc" d="${rotArcPath}" />
                                  ${rotTicks}
                                  <line class="rot-dial-hand" x1="44" y1="44" x2="${kx}" y2="${ky}" />
                                  <circle class="rot-dial-center" cx="44" cy="44" r="3.4" />
                                  <circle class="rot-dial-knob" cx="${kx}" cy="${ky}" r="5.2" />
                                </svg>
                                <div class="rot-input-col">
                                  <div class="rot-num-box">
                                    <input type="text" inputmode="numeric" class="num-input rot-num-input" data-rip-rot="${p.id}" data-rip-side="${side}" data-rip-mode-key="${activeSubTab}"
                                           value="${this.ui.ripNumpad?.procId === p.id && this.ui.ripNumpad?.field === 'rot' && this.ui.ripNumpad?.modeKey === activeSubTab ? escapeHtml(this.ui.ripNumpad.value) : rotDeg}" />
                                    <span class="rot-deg-unit">°</span>
                                  </div>
                                  <span class="rot-snap-hint">${L('15°刻み吸着', '15° snap')}</span>
                                </div>
                              </div>
                              ${this.ui.ripNumpad?.modeKey === activeSubTab ? this.renderRipNumpad(p.id, 'rot') : ''}
                            </div>
                          </div>

                          <div class="tb-tile">
                            <div class="tb-bento-2 tb-axis-grid">
                              <div>
                                <label class="tb-tile-label tb-tip tb-tip-label" data-tip="${L('トラックボールの移動方向を入れ替えたり反転したりします（変更は即時反映）。', 'Swap or invert trackball X/Y movement axes (applied immediately).')}">${L('軸反転', 'Axis invert')}</label>
                                <div class="tb-chip-row">
                                  <label class="tb-chip-toggle tb-tip ${prof.xySwap ? 'active' : ''}" data-tip="${L('横方向（X）と縦方向（Y）を入れ替えます。', 'Swaps horizontal (X) and vertical (Y) axes.')}">
                                    <input type="checkbox" data-rip-swap="${p.id}" data-rip-side="${side}" data-rip-mode-key="${activeSubTab}" ${prof.xySwap ? 'checked' : ''} />
                                    <span>${L('X/Y入替', 'Swap X/Y')}</span>
                                  </label>
                                  <label class="tb-chip-toggle tb-tip ${prof.xInvert ? 'active' : ''}" data-tip="${L('左右（X軸）の動きを反転します。', 'Inverts left/right (X axis) movement.')}">
                                    <input type="checkbox" data-rip-invx="${p.id}" data-rip-side="${side}" data-rip-mode-key="${activeSubTab}" ${prof.xInvert ? 'checked' : ''} />
                                    <span>${L('X反転', 'Inv X')}</span>
                                  </label>
                                  <label class="tb-chip-toggle tb-tip ${prof.yInvert ? 'active' : ''}" data-tip="${L('上下（Y軸）の動きを反転します（ナチュラルスクロール切替にも使用）。', 'Inverts up/down (Y axis) movement (also useful for natural scrolling).')}">
                                    <input type="checkbox" data-rip-invy="${p.id}" data-rip-side="${side}" data-rip-mode-key="${activeSubTab}" ${prof.yInvert ? 'checked' : ''} />
                                    <span>${L('Y反転', 'Inv Y')}</span>
                                  </label>
                                </div>
                              </div>
                              <div>
                                <label class="tb-tile-label tb-tip tb-tip-label" data-tip="${L('斜めブレを抑えて水平（X軸）または垂直（Y軸）へ真っ直ぐ動かしやすくします。', 'Locks small diagonal drift to horizontal (X) or vertical (Y) axis.')}">${L('軸スナップ', 'Axis snap')}</label>
                                <div class="rip-mode-seg rip-snap-seg" role="radiogroup" aria-label="${L('軸スナップ', 'Axis snap')}">
                                  <button type="button" role="radio" aria-checked="${prof.axisSnapMode === RIP_AXIS_SNAP.NONE ? 'true' : 'false'}" class="rip-mode-btn ${prof.axisSnapMode === RIP_AXIS_SNAP.NONE ? 'active' : ''}" data-rip-snap-btn="${p.id}:${side}:${activeSubTab}:${RIP_AXIS_SNAP.NONE}">${L('なし', 'None')}</button>
                                  <button type="button" role="radio" aria-checked="${prof.axisSnapMode === RIP_AXIS_SNAP.X ? 'true' : 'false'}" class="rip-mode-btn ${prof.axisSnapMode === RIP_AXIS_SNAP.X ? 'active' : ''}" data-rip-snap-btn="${p.id}:${side}:${activeSubTab}:${RIP_AXIS_SNAP.X}">${L('X軸', 'X axis')}</button>
                                  <button type="button" role="radio" aria-checked="${prof.axisSnapMode === RIP_AXIS_SNAP.Y ? 'true' : 'false'}" class="rip-mode-btn ${prof.axisSnapMode === RIP_AXIS_SNAP.Y ? 'active' : ''}" data-rip-snap-btn="${p.id}:${side}:${activeSubTab}:${RIP_AXIS_SNAP.Y}">${L('Y軸', 'Y axis')}</button>
                                </div>
                              </div>
                            </div>
                          </div>

                          ${isScrollTab ? `
                            <div class="tb-tile ${prof.inertiaEnabled ? 'tb-tile-aml-on' : ''}">
                              <div class="row-between" style="flex-wrap:wrap; gap:10px;">
                                <label class="tb-switch-row tb-tip" data-tip="${L('ボールを弾いたあと、指を離しても滑らかにスクロールが続いて徐々に止まります。', 'Continues scrolling smoothly with momentum after flicking the ball.')}">
                                  <input type="checkbox" class="tb-switch-input" data-rip-inertia="${p.id}" data-rip-side="${side}" data-rip-mode-key="${activeSubTab}" ${prof.inertiaEnabled ? 'checked' : ''} />
                                  <span class="tb-switch-track"></span>
                                  <span class="tb-switch-label">${L('慣性スクロール', 'Inertial scrolling')}</span>
                                </label>
                                ${prof.inertiaEnabled ? `
                                  <label class="row-gap tb-tip" style="font-size:12px;" data-tip="${L('慣性スクロールの減衰率（1〜99%）。値が小さいほど長く滑り、大きいほど早く止まります（目安: 5〜20%）。', 'Inertia decay rate (1–99%). Lower = glides longer, higher = stops sooner (typical: 5–20%).')}">
                                    <span class="muted tb-tip-label">${L('減衰', 'Decay')}</span>
                                    <input type="number" min="1" max="99" step="1" class="num-input tb-inline-num" data-rip-inertia-decay="${p.id}" value="${p.inertiaDecayPercent || 8}" />
                                    <span class="muted">%</span>
                                  </label>
                                ` : ''}
                              </div>
                              ${prof.inertiaEnabled ? `
                                <div class="tb-speed-slider-wrap" style="margin-top:10px;">
                                  <input type="range" min="1" max="99" step="1" class="rip-range tb-speed-range"
                                         data-rip-inertia-decay-range="${p.id}"
                                         value="${Math.max(1, Math.min(99, Math.round(Number(p.inertiaDecayPercent) || 8)))}" />
                                  <div class="tb-range-marks">
                                    <span>${L('1% (長く滑る)', '1% (long glide)')}</span>
                                    <span>50%</span>
                                    <span>${L('99% (すぐ止まる)', '99% (quick stop)')}</span>
                                  </div>
                                </div>
                              ` : ''}
                            </div>
                          ` : `
                            <div class="tb-tile tb-motion-tile">
                              <div class="tb-subblock">
                                <div class="row-between">
                                  <label class="tb-tile-label tb-tip tb-tip-label" style="margin-bottom:0;" data-tip="${L('指定カウント未満のわずかな揺れを無視し、タイピング中のカーソル誤作動やオートマウス誤発動を防ぎます（目安: 5〜20）。', 'Ignores tiny movements below this count threshold to prevent accidental cursor/AML triggers (typical: 5–20).')}">${L('デッドゾーン', 'Deadzone')}</label>
                                  <span class="rip-range-val" data-rip-dz-val="${side}">${dzVal > 0 ? `${dzVal} ${L('カウント', 'cnt')}` : L('0 (無効)', '0 (off)')}</span>
                                </div>
                                <input type="range" min="0" max="200" step="1" class="rip-range"
                                       data-rip-dz="${side}"
                                       value="${dzVal}"
                                       ${this.device.deadzone.supported ? '' : 'disabled'} />
                              </div>

                              <div class="tb-subblock tb-subblock-sep">
                                <div class="row-between" style="margin-bottom:6px;">
                                  <label class="tb-tile-label tb-tip tb-tip-label" style="margin-bottom:0;" data-tip="${L('横軸＝カーソル移動量、縦軸＝加速倍率。低速・中速・高速の3点を上下にドラッグしてカーブを自在に調整します。', 'X = cursor movement, Y = acceleration multiplier. Drag the 3 control points (Low / Mid / High) vertically to shape the curve.')}">${L('加速度カーブ (3点調整)', 'Acceleration curve (3-point)')}</label>
                                  <div class="row-gap" style="gap:6px;">
                                    <span class="rip-range-val" data-rip-accel-val="${side}">${accelBadgeText}</span>
                                    <button type="button" class="btn btn-sm rip-rot-zero" data-rip-accel-reset="${side}" ${this.device.deadzone.supported ? '' : 'disabled'}>0</button>
                                  </div>
                                </div>
                                <svg class="accel-graph ${this.device.deadzone.supported ? '' : 'is-disabled'}" viewBox="0 0 320 132" role="group" aria-label="${L('加速度カーブ', 'Acceleration curve')}"
                                     data-rip-accel-graph="${side}" data-accel-pts="${accelPts.join(',')}" data-disabled="${this.device.deadzone.supported ? '0' : '1'}">
                                  <defs>
                                    <linearGradient id="accel-grad-${side}" x1="0" y1="0" x2="0" y2="1">
                                      <stop offset="0%" stop-color="#0071e3" stop-opacity="0.28" />
                                      <stop offset="100%" stop-color="#0071e3" stop-opacity="0.02" />
                                    </linearGradient>
                                  </defs>
                                  <line class="accel-grid" x1="36" y1="20" x2="296" y2="20" />
                                  <line class="accel-grid" x1="36" y1="41" x2="296" y2="41" />
                                  <line class="accel-grid" x1="36" y1="62" x2="296" y2="62" />
                                  <line class="accel-grid" x1="36" y1="83" x2="296" y2="83" />
                                  <line class="accel-vguide" x1="116" y1="20" x2="116" y2="104" />
                                  <line class="accel-vguide" x1="206" y1="20" x2="206" y2="104" />
                                  <line class="accel-vguide" x1="296" y1="20" x2="296" y2="104" />
                                  <line class="accel-axis" x1="36" y1="16" x2="36" y2="104" />
                                  <line class="accel-axis" x1="36" y1="104" x2="304" y2="104" />
                                  <text class="accel-tick-lbl" x="30" y="23" text-anchor="end">3x</text>
                                  <text class="accel-tick-lbl" x="30" y="65" text-anchor="end">2x</text>
                                  <text class="accel-tick-lbl" x="30" y="107" text-anchor="end">1x</text>
                                  <text class="accel-axis-lbl" x="6" y="12">${L('加速', 'Accel')}</text>
                                  <text class="accel-pt-lbl" x="116" y="121" text-anchor="middle">${L('低速', 'Low')}</text>
                                  <text class="accel-pt-lbl" x="206" y="121" text-anchor="middle">${L('中速', 'Mid')}</text>
                                  <text class="accel-pt-lbl" x="296" y="121" text-anchor="middle">${L('高速', 'High')}</text>
                                  <path class="accel-area" fill="url(#accel-grad-${side})" d="M 36 104 L 54 104 L 116 ${ay0} L 206 ${ay1} L 296 ${ay2} L 296 104 Z" />
                                  <polyline class="accel-line" points="36,104 54,104 116,${ay0} 206,${ay1} 296,${ay2}" />
                                  <text class="accel-pt-val" data-accel-val-lbl="0" x="116" y="${(Number(ay0) - 11).toFixed(1)}" text-anchor="middle">${am0}</text>
                                  <text class="accel-pt-val" data-accel-val-lbl="1" x="206" y="${(Number(ay1) - 11).toFixed(1)}" text-anchor="middle">${am1}</text>
                                  <text class="accel-pt-val" data-accel-val-lbl="2" x="296" y="${(Number(ay2) - 11).toFixed(1)}" text-anchor="middle">${am2}</text>
                                  <circle class="accel-handle-halo" data-accel-halo="0" cx="116" cy="${ay0}" r="11" />
                                  <circle class="accel-handle-halo" data-accel-halo="1" cx="206" cy="${ay1}" r="11" />
                                  <circle class="accel-handle-halo" data-accel-halo="2" cx="296" cy="${ay2}" r="11" />
                                  <circle class="accel-handle" data-accel-pt="0" cx="116" cy="${ay0}" r="6.5" />
                                  <circle class="accel-handle" data-accel-pt="1" cx="206" cy="${ay1}" r="6.5" />
                                  <circle class="accel-handle" data-accel-pt="2" cx="296" cy="${ay2}" r="6.5" />
                                  <circle class="accel-hit" data-accel-hit="0" cx="116" cy="${ay0}" r="18" />
                                  <circle class="accel-hit" data-accel-hit="1" cx="206" cy="${ay1}" r="18" />
                                  <circle class="accel-hit" data-accel-hit="2" cx="296" cy="${ay2}" r="18" />
                                </svg>
                              </div>
                            </div>

                            <div class="tb-tile ${prof.amlEnabled ? 'tb-tile-aml-on' : ''}">
                              <label class="tb-switch-row tb-tip" data-tip="${L('カーソルを動かすと自動でマウス用レイヤーに切り替わり、一定時間後や他キー押下で元のレイヤーに戻ります（スクロール時は発動しません）。', 'Automatically switches to the mouse layer while moving the cursor, returning after timeout or keypress (disabled in Scroll mode).')}">
                                <input type="checkbox" class="tb-switch-input" data-rip-aml-en="${p.id}" data-rip-side="${side}" ${prof.amlEnabled ? 'checked' : ''} />
                                <span class="tb-switch-track"></span>
                                <span class="tb-switch-label">${L('オートマウスレイヤー', 'Auto mouse layer')}</span>
                                <span class="tb-switch-sub">Temp Layer</span>
                              </label>
                              ${prof.amlEnabled ? `
                                <div class="tb-aml-grid">
                                  <div class="tb-aml-field">
                                    <label class="tb-tile-label tb-tip tb-tip-label" data-tip="${L('カーソル移動時に自動で一時有効化するレイヤー（通常は 6: MOUSE）。', 'Layer temporarily activated when moving the cursor (usually 6: MOUSE).')}">${L('切替先レイヤー', 'Target layer')}</label>
                                    <select class="select-input tb-aml-select" data-rip-aml-layer="${p.id}">
                                      ${this.config.layers.map((l, idx) => `<option value="${idx}" ${p.tempLayerLayer === idx ? 'selected' : ''}>${idx}: ${escapeHtml(l.name)}</option>`).join('')}
                                    </select>
                                  </div>
                                  <div class="tb-aml-field numpad-anchor">
                                    <label class="tb-tile-label tb-tip tb-tip-label" data-tip="${L('キーを押してから指定時間(ms)以内は、ボールに触れてもオートマウスレイヤーが発動しません（タイピング中の誤作動防止）。クリックで電卓パッドが開きます。', 'Blocks Auto Mouse Layer for this many ms after any key press to prevent typing mishaps. Click to open numpad.')}">${L('打鍵後無効', 'Key idle')}</label>
                                    <div class="tb-compact-unit">
                                      <input type="text" inputmode="numeric" class="num-input" data-rip-aml-act="${p.id}"
                                             value="${this.ui.ripNumpad?.procId === p.id && this.ui.ripNumpad?.field === 'amlAct' ? escapeHtml(this.ui.ripNumpad.value) : p.tempLayerActivationDelayMs}" />
                                      <span class="pct-unit">ms</span>
                                    </div>
                                    ${this.renderRipNumpad(p.id, 'amlAct')}
                                  </div>
                                  <div class="tb-aml-field numpad-anchor">
                                    <label class="tb-tile-label tb-tip tb-tip-label" data-tip="${L('ボール操作が止まってから自動でマウスレイヤーを解除するまでの待ち時間(ms)。クリックで電卓パッドが開きます。', 'Time in ms after ball stops moving before deactivating the mouse layer. Click to open numpad.')}">${L('解除時間', 'Timeout')}</label>
                                    <div class="tb-compact-unit">
                                      <input type="text" inputmode="numeric" class="num-input" data-rip-aml-deact="${p.id}"
                                             value="${this.ui.ripNumpad?.procId === p.id && this.ui.ripNumpad?.field === 'amlDeact' ? escapeHtml(this.ui.ripNumpad.value) : p.tempLayerDeactivationDelayMs}" />
                                      <span class="pct-unit">ms</span>
                                    </div>
                                    ${this.renderRipNumpad(p.id, 'amlDeact')}
                                  </div>
                                </div>
                              ` : ''}
                            </div>
                          `}
                        </div>
                      `; })() : `
                        <div class="gesture-pane">
                          <div class="tb-tile tb-gesture-head">
                            <div class="tb-gesture-hint">
                              ${L(`「${isLeftBall ? 'Lジェス' : 'Rジェス'}」または「ジェスチャー長押し」で発動`, `Hold "${isLeftBall ? 'L Gest' : 'R Gest'}" or Gesture Hold-Tap`)}
                            </div>
                            <div class="tb-gesture-params">
                              <label class="row-gap tb-tip" style="font-size:11.5px;" data-tip="${L('ジェスチャーと認識するために必要な最小移動量（10〜200カウント）。小さいほど軽く動いて反応します。', 'Minimum travel counts required to recognize a gesture (10–200). Lower = more sensitive.')}">
                                <span class="muted tb-tip-label">${L('感度', 'Threshold')}</span>
                                <input type="number" min="10" max="200" step="5" class="num-input tb-inline-num" data-gest-thresh value="${this.device.gestures.threshold}" ${this.device.gestures.supported ? '' : 'disabled'} />
                              </label>
                              <label class="row-gap tb-tip" style="font-size:11.5px;" data-tip="${L('ボールの動きが止まってからジェスチャーを実行するまでの待ち時間（30〜1000ms）。小さいほどキビキビ反応します。', 'Delay after the ball stops moving before firing the gesture (30–1000 ms).')}">
                                <span class="muted tb-tip-label">${L('発動待ち', 'Stop delay')}</span>
                                <input type="number" min="30" max="1000" step="10" class="num-input tb-inline-num" data-gest-stop-ms value="${this.device.gestures.stopDelayMs ?? 140}" ${this.device.gestures.supported ? '' : 'disabled'} />
                                <span class="muted">ms</span>
                              </label>
                            </div>
                          </div>
                          ${this.device.gestures.supported ? '' : `<p class="muted" style="font-size:11px; margin:0 0 8px;">${L('※新ファームウェア書き込み後にライブ設定が有効になります。', '* Live gesture settings are enabled after flashing updated firmware.')}</p>`}
                          <div class="gesture-grid">
                            ${GESTURE_DIRECTIONS.map((g) => {
                              const u = this.device.gestures[side]?.[g.id] || 0;
                              let dispHtml;
                              if (isGestureMacroCode(u)) {
                                const slot = u & 0xFF;
                                const m = (this.config.macros || []).find((x) => Number(x.rtSlot) === slot);
                                const mLabel = m && m.name !== `rt_macro_${slot}` ? m.name : `Macro ${slot}`;
                                dispHtml = `<span style="color:var(--accent,#0071e3);">${escapeHtml(mLabel)}</span>`;
                              } else {
                                const kc = u ? hidUsageToKeycode(u) : '';
                                dispHtml = kc ? renderModColoredLabel(kc, osLayout) : escapeHtml(L('未設定', 'None'));
                              }
                              const isSel = isEditingThisSide && editG.dir === g.id;
                              const dirTips = [
                                L('左方向へ転がしたときに実行するキーを設定します。', 'Key triggered by rolling left.'),
                                L('右方向へ転がしたときに実行するキーを設定します。', 'Key triggered by rolling right.'),
                                L('下方向へ転がしたときに実行するキーを設定します。', 'Key triggered by rolling down.'),
                                L('上方向へ転がしたときに実行するキーを設定します。', 'Key triggered by rolling up.'),
                                L('時計回り（右回転）に2回まわしたときに実行するキーを設定します。', 'Key triggered by rolling clockwise twice.'),
                                L('反時計回り（左回転）に2回まわしたときに実行するキーを設定します。', 'Key triggered by rolling counter-clockwise twice.'),
                                L('左へ転がしてすぐ右へ折り返したときに実行するキーを設定します。', 'Key triggered by rolling left then immediately right.'),
                                L('右へ転がしてすぐ左へ折り返したときに実行するキーを設定します。', 'Key triggered by rolling right then immediately left.'),
                                L('右方向へすばやく2回以上続けて弾いたときに実行するキーを設定します。', 'Key triggered by flicking right 2 or more times quickly.'),
                                L('左方向へすばやく2回以上続けて弾いたときに実行するキーを設定します。', 'Key triggered by flicking left 2 or more times quickly.'),
                                L('上方向へすばやく2回以上続けて弾いたときに実行するキーを設定します。', 'Key triggered by flicking up 2 or more times quickly.'),
                                L('下方向へすばやく2回以上続けて弾いたときに実行するキーを設定します。', 'Key triggered by flicking down 2 or more times quickly.')
                              ];
                              return `
                                <button type="button" class="gesture-slot tb-tip ${isSel ? 'active' : ''} ${u ? 'has-key' : ''}" data-select-gesture="${side}:${g.id}" data-tip="${dirTips[g.id] || ''}" ${this.device.gestures.supported ? '' : 'disabled'}>
                                  <span class="gesture-dir"><span class="gesture-arrow">${g.icon}</span> ${L(g.ja, g.en)}</span>
                                  <span class="gesture-key">${dispHtml}</span>
                                </button>
                              `;
                            }).join('')}
                          </div>
                          ${isEditingThisSide ? `
                            <div class="inline-picker-box" style="margin-top:10px;">
                              <div class="row-between" style="margin-bottom:8px;">
                                <strong style="font-size:12px;">${GESTURE_DIRECTIONS[editG.dir].icon} ${L(GESTURE_DIRECTIONS[editG.dir].ja, GESTURE_DIRECTIONS[editG.dir].en)} ${L('の割当てキー', 'binding')}</strong>
                                <div class="row-gap">
                                  <button type="button" class="btn btn-sm" data-clear-gesture="${side}:${editG.dir}">${L('未設定に戻す', 'Clear')}</button>
                                  <button type="button" class="btn btn-sm" data-close-gesture>${L('閉じる', 'Close')}</button>
                                </div>
                              </div>
                              <div class="mod-toggle-row" style="margin-bottom:10px;">
                                ${['LC', 'LS', 'LA', 'LG'].map((w) => {
                                  const active = splitModWrappers(editGKey).mods.includes(w);
                                  const nameMap = { LC: 'Ctrl+', LS: 'Shift+', LA: 'Alt+', LG: 'Win+' };
                                  return `<button type="button" class="mod-chip mod-chip-${MOD_WRAP_INFO[w].cls} ${active ? 'active' : ''}" data-toggle-wrap="${w}" data-scope="gesture">${nameMap[w]}</button>`;
                                }).join('')}
                              </div>
                              ${this.renderKeycodePicker(editGBinding, 'gesture', osLayout, true)}
                            </div>
                          ` : ''}
                        </div>
                      `}
                    </div>
                  `;
                }).join('')}
              </div>`
          }
        </div>
      `;
    }

    // Not connected or firmware doesn't have cormoran_rip -> clean live-only connection prompt
    return `
      <div class="rip-panel setup-only">
        <div class="row-between" style="flex-wrap:wrap; gap:12px;">
          <div style="flex:1; min-width:260px;">
            <div class="row-gap">
              <span class="pill" style="border-color:var(--accent); color:var(--accent);">
                ${L('● トラックボール実機ライブ設定 (cormoran_rip)', '● Live trackball settings (cormoran_rip)')}
              </span>
            </div>
            <p class="muted" style="margin:8px 0 0;">
              ${this.device.connected
                ? L(`接続中のキーボード (${escapeHtml(this.device.name)}) から <code>cormoran_rip</code> が検出されませんでした。「🔄 再検出」を押すか、対応ファームウェアを書き込んでください。`, `<code>cormoran_rip</code> was not detected on the connected keyboard (${escapeHtml(this.device.name)}). Press "🔄 Detect again" or flash firmware that supports it.`)
                : L(`キーボードを USB で接続すると、実機のトラックボール設定（速度倍率・回転・スクロール化・軸反転・軸スナップ・慣性・オートマウスレイヤー）を読み込んでリアルタイム変更・Flash保存できます。`, `Connect the keyboard over USB to load its trackball settings (speed, rotation, scroll mode, axis invert, axis snap, inertia, auto mouse layer), change them live and save them to flash.`)}
            </p>
          </div>
          <div class="row-gap">
            ${!this.device.connected
              ? `<button type="button" class="btn btn-sm btn-primary" data-action="open-connect">${USB_CABLE_ICON}${L('キーボードに接続', 'Connect keyboard')}</button>`
              : `<button type="button" class="btn btn-sm" data-action="rip-reload">${L('🔄 再検出', '🔄 Detect again')}</button>`}
          </div>
        </div>
      </div>
    `;
  }

  renderRuntimeSetupBanner(kind) {
    const what = kind === 'macros' ? L('マクロ', 'macros') : L('コンボ', 'combos');
    const module = kind === 'macros' ? 'zmk__macros' : 'zmk__combos';
    return `
      <div class="empty-state-card">
        <div class="empty-state-icon">${kind === 'macros' ? '⌨️' : '🎹'}</div>
        <div class="empty-state-title">${kind === 'macros' ? L('マクロ（実機ライブ編集）', 'Macros (live editing)') : L('コンボ（実機ライブ編集）', 'Combos (live editing)')}</div>
        <p class="muted">
          ${this.device.connected
            ? L(`接続中のキーボード (${escapeHtml(this.device.name)}) から <code>${module}</code> が検出されませんでした。「🔄 再検出」を押すか、対応ファームウェアを書き込んでください。`, `<code>${module}</code> was not detected on the connected keyboard (${escapeHtml(this.device.name)}). Press "🔄 Detect again" or flash firmware that supports it.`)
            : L(`キーボードを USB で接続すると、実機の${what}を読み込んでリアルタイムに編集・保存できます。`, `Connect the keyboard over USB to load its ${what} and edit them live.`)}
        </p>
        ${!this.device.connected
          ? `<button type="button" class="btn btn-primary" data-action="open-connect">${USB_CABLE_ICON}${L('キーボードに接続', 'Connect keyboard')}</button>`
          : `<button type="button" class="btn" data-action="rip-reload">${L('🔄 再検出', '🔄 Detect again')}</button>`}
      </div>
    `;
  }

  renderCombosTab() {
    const rtC = this.device.rtCombos.supported;
    if (!this.device.connected || !rtC) return this.renderRuntimeSetupBanner('combos');

    const combos = (this.config.combos || []).filter((c) => c.rtIndex !== undefined);
    const activeCombo = combos.find((c) => c.id === this.ui.editingComboId) || combos[0] || null;
    const osLayout = this.config.meta?.osLayout || 'jis';

    const editablePos = Boolean(this.device.rtCombos.editablePositions);
    const enabledKeyMap = new Map();
    for (const c of combos) {
      if (c.enabled === false) continue;
      for (const pos of (c.positions || [])) {
        if (!enabledKeyMap.has(pos)) enabledKeyMap.set(pos, []);
        enabledKeyMap.get(pos).push(c.rtIndex);
      }
    }

    const renderComboMiniHalf = (half, selectedPos) => KEY_LAYOUT.filter((k) => k.half === half).map((k) => {
      const disp = getBindingDisplay(this.config.layers[0]?.bindings?.[k.id], this.config.layers, osLayout);
      const isSelected = selectedPos.has(k.id);
      const usedByCombos = enabledKeyMap.get(k.id) || [];
      const hasEnabledDot = usedByCombos.length > 0;
      const dotHtml = hasEnabledDot ? '<span class="mini-key-combo-dot" aria-hidden="true"></span>' : '';
      const tipText = hasEnabledDot
        ? `#${k.id} (${disp.tap || k.id}) — ${L(`有効コンボ: #${usedByCombos.join(', #')}`, `Active combo: #${usedByCombos.join(', #')}`)}`
        : `#${k.id} (${disp.tap || k.id})`;
      if (editablePos) {
        return `
          <button type="button" class="mini-key combo-shared-key ${isSelected ? 'active' : ''} ${hasEnabledDot ? 'has-combo-dot' : ''}"
                  data-combo-pos="${k.id}"
                  style="grid-column:${k.col + 1}; grid-row:${k.row + 1};"
                  title="${escapeHtml(tipText)}">
            <span>${escapeHtml(disp.tap || String(k.id))}</span>
            ${dotHtml}
          </button>
        `;
      }
      return `
        <span class="mini-key combo-shared-key ${isSelected ? 'active' : ''} ${hasEnabledDot ? 'has-combo-dot' : ''}"
              style="grid-column:${k.col + 1}; grid-row:${k.row + 1}; cursor:default;"
              title="${escapeHtml(tipText)}">
          <span>${escapeHtml(disp.tap || String(k.id))}</span>
          ${dotHtml}
        </span>
      `;
    }).join('');

    const comboDisp = activeCombo
      ? getBindingDisplay(activeCombo.binding, this.config.layers, osLayout)
      : null;
    const baseCombo = activeCombo
      ? (this.savedBaseline?.combos || []).find((c) => c.id === activeCombo.id)
      : null;
    const isComboDirty = Boolean(activeCombo) && (
      !baseCombo
      || Boolean(activeCombo.enabled !== false) !== Boolean(baseCombo.enabled !== false)
      || JSON.stringify(activeCombo.positions || []) !== JSON.stringify(baseCombo.positions || [])
      || Number(activeCombo.timeoutMs) !== Number(baseCombo.timeoutMs)
      || JSON.stringify([...(activeCombo.layers || [])].sort((a, b) => a - b)) !== JSON.stringify([...(baseCombo.layers || [])].sort((a, b) => a - b))
      || formatBindingZmk(activeCombo.binding) !== formatBindingZmk(baseCombo.binding)
    );
    const canEnableAndSave = Boolean(activeCombo) && !this.device.rtCombos.saving && (isComboDirty || activeCombo.enabled === false);

    return `
      <div class="split-layout">
        <aside class="panel slot-sidebar">
          <div class="panel-title">
            <span>${L('コンボ', 'Combos')}</span>
            <span class="pill">${L(`実機 ${combos.length}枠`, `${combos.length} slots`)}</span>
          </div>
          <div class="slot-list">
            ${combos.map((c) => {
              const cd = getBindingDisplay(c.binding, this.config.layers, osLayout);
              const isEnabled = c.enabled !== false;
              const posLabel = (c.positions || [])
                .map((p) => getBindingDisplay(this.config.layers[0]?.bindings?.[p], this.config.layers, osLayout).tap || `#${p}`)
                .join(' + ');
              return `
                <div class="slot-item slot-combo-row ${activeCombo?.id === c.id ? 'active' : ''} ${!isEnabled ? 'is-off' : ''}">
                  <button type="button" class="slot-select-btn" data-select-combo="${c.id}">
                    <span class="slot-num">${c.rtIndex}</span>
                    <span class="slot-main">
                      <span class="slot-keys">${escapeHtml(posLabel || c.name)}</span>
                      <span class="slot-out">→ ${escapeHtml(cd.tap || formatBindingZmk(c.binding))}</span>
                    </span>
                  </button>
                  <button type="button"
                          class="slot-toggle-btn ${isEnabled ? 'is-on' : 'is-off'}"
                          data-toggle-combo-enabled="${c.id}"
                          title="${isEnabled ? L('有効（クリックで無効化して即時保存）', 'Enabled (click to disable & save)') : L('無効（クリックで有効化して即時保存）', 'Disabled (click to enable & save)')}"
                          aria-pressed="${isEnabled ? 'true' : 'false'}"
                          ${this.device.rtCombos.saving ? 'disabled' : ''}>
                    <span class="dot"></span>
                  </button>
                </div>
              `;
            }).join('')}
          </div>
        </aside>
        <div class="combo-right-col">
          ${activeCombo ? `
            <div class="panel combo-shared-stage">
              <div class="row-between" style="margin-bottom:10px; gap:10px; flex-wrap:wrap;">
                <div class="row-gap">
                  <strong style="font-size:13px;">${editablePos
                    ? L('同時押しキー（2〜4キーをクリックして選択）', 'Combo keys (click 2–4 keys)')
                    : L('同時押しキー（新ファームウェア書き込み後に編集可能）', 'Combo keys (editable after flashing updated firmware)')}</strong>
                  <span class="pill">${L(`編集中: コンボ #${activeCombo.rtIndex}`, `Editing: Combo #${activeCombo.rtIndex}`)}</span>
                </div>
                <span class="combo-dot-legend">
                  <span class="mini-key-combo-dot-inline" aria-hidden="true"></span>
                  ${L('有効コンボ登録キー', 'Used by enabled combo')}
                </span>
              </div>
              <div class="mini-keyboard combo-shared-kb">
                <div class="mini-half combo-shared-half">${renderComboMiniHalf('left', new Set(activeCombo.positions || []))}</div>
                <div class="mini-half combo-shared-half">${renderComboMiniHalf('right', new Set(activeCombo.positions || []))}</div>
              </div>
            </div>
          ` : ''}
          <section class="panel">
          ${activeCombo ? `
            <div class="panel-title panel-title-sticky">
              <span>${L(`コンボ #${activeCombo.rtIndex}`, `Combo #${activeCombo.rtIndex}`)}</span>
              <div class="row-gap">
                <button type="button" class="btn btn-sm" data-action="rt-reset-combo">${L('↺ 初期値に戻す', '↺ Reset to defaults')}</button>
                <button type="button" class="btn btn-sm btn-success nav-save-btn key-save-btn" data-action="rt-save-combo" ${!isComboDirty || this.device.rtCombos.saving ? 'disabled' : ''}>
                  ${this.device.rtCombos.saving ? L('保存中…', 'Saving…') : L('保存', 'Save')}
                </button>
                <button type="button" class="btn btn-sm btn-primary key-save-btn" data-action="rt-enable-save-combo" ${!canEnableAndSave ? 'disabled' : ''}>
                  ${this.device.rtCombos.saving ? L('保存中…', 'Saving…') : L('有効して保存', 'Enable & Save')}
                </button>
              </div>
            </div>

            <div class="row-gap" style="align-items:flex-start; flex-wrap:wrap; gap:18px; margin-bottom:12px;">
              <div class="field" style="width:180px; margin-bottom:0;">
                <label class="field-label">${L('タイムアウト (ms)', 'Timeout (ms)')}</label>
                <input type="number" min="15" max="300" class="num-input" data-combo-prop="timeoutMs" value="${activeCombo.timeoutMs}" />
              </div>
              <div class="field" style="flex:1; min-width:260px; margin-bottom:0;">
                <label class="field-label">${L('有効レイヤー (未選択 = 全レイヤーで有効)', 'Active layers (none selected = all layers)')}</label>
                <div class="mod-toggle-row">
                  ${this.config.layers.map((l, idx) => {
                    const active = (activeCombo.layers || []).includes(idx);
                    return `<button type="button" class="mod-chip ${active ? 'active' : ''}" data-combo-layer-toggle="${idx}">${idx}: ${escapeHtml(l.short)}</button>`;
                  }).join('')}
                </div>
              </div>
            </div>

            <div class="combo-binding-box">
              <label class="field-label">${L('出力バインディング (キーマップタブと同様にボタンで選択)', 'Output binding (pick with the buttons, as on the Keymap tab)')}</label>
              <div class="combo-preview-row">
                <div class="combo-preview-cap">
                  <span>${escapeHtml(comboDisp?.tap || '▽')}</span>
                  ${comboDisp?.hold ? `<span class="cap-sub">${escapeHtml(comboDisp.hold)}</span>` : ''}
                </div>
                <div style="flex:1;">
                  <div style="font-weight:700; font-size:13px;">${L('現在の出力', 'Current output')}</div>
                  <div class="muted" style="font-family:var(--font-mono);">${escapeHtml(formatBindingZmk(activeCombo.binding))}</div>
                </div>
                <div class="raw-binding-pill">
                  <input type="text"
                         class="raw-binding-pill-input"
                         data-raw-binding-input="combo"
                         value="${escapeHtml(formatBindingZmk(activeCombo.binding))}"
                         aria-label="${L('ZMK直接編集 (Raw Devicetree)', 'Edit ZMK directly (raw devicetree)')}"
                         title="${L('ZMK直接編集 (Raw Devicetree) — 編集してEnterまたは「適用」で反映', 'Edit ZMK directly (raw devicetree) — press Enter or Apply')}" />
                  <button type="button" class="btn btn-sm raw-binding-pill-btn" data-action="apply-raw-binding" data-scope="combo">${L('適用', 'Apply')}</button>
                </div>
              </div>

              ${this.renderBindingControls(activeCombo.binding, 'combo', { includeRawEdit: false })}

              <div class="inline-picker-box">
                ${this.renderKeycodePicker(activeCombo.binding, 'combo', osLayout, false)}
              </div>
            </div>
          ` : L('<p class="muted">実機からコンボ枠が読み込まれませんでした。上の「🔄 実機再読込」を押してください。</p>', '<p class="muted">No combo slots were loaded from the keyboard. Press "🔄 Reload from keyboard" above.</p>')}
          </section>
        </div>
      </div>
    `;
  }

  renderMacrosTab() {
    const rtM = this.device.rtMacros.supported;
    if (!this.device.connected || !rtM) return this.renderRuntimeSetupBanner('macros');

    const macros = (this.config.macros || []).filter((m) => m.rtSlot !== undefined);
    const activeMacro = macros.find((m) => m.id === this.ui.editingMacroId) || macros[0] || null;
    const osLayout = this.config.meta?.osLayout || 'jis';
    const isLiveMacros = activeMacro !== null;
    const activeStepIdx = this.ui.editingMacroStepIdx;
    const activeMacroStep = (activeMacro && activeStepIdx !== null && activeMacro.steps?.[activeStepIdx])
      ? activeMacro.steps[activeStepIdx]
      : null;
    const baseMacro = activeMacro
      ? (this.savedBaseline?.macros || []).find((m) => m.id === activeMacro.id)
      : null;
    const isMacroDirty = Boolean(activeMacro) && (
      !baseMacro
      || JSON.stringify(activeMacro.steps || []) !== JSON.stringify(baseMacro.steps || [])
    );

    return `
      <div class="split-layout">
        <aside class="panel slot-sidebar">
          <div class="panel-title">
            <span>${L('マクロ', 'Macros')}</span>
            <span class="pill">${L(`実機 ${macros.length}枠`, `${macros.length} slots`)}</span>
          </div>
          <div class="slot-list">
            ${macros.map((m) => `
              <button type="button" class="slot-item ${activeMacro?.id === m.id ? 'active' : ''}" data-select-macro="${m.id}">
                <span class="slot-num">${m.rtSlot}</span>
                <span class="slot-main">
                  <span class="slot-keys">${escapeHtml(m.name)}</span>
                  <span class="slot-out">${L(`${(m.steps || []).length} ステップ`, `${(m.steps || []).length} steps`)}</span>
                </span>
              </button>
            `).join('')}
          </div>
        </aside>
        <section class="panel">
          ${isLiveMacros ? `
            <div class="panel-title panel-title-sticky">
              <span>${L(`マクロ Slot ${activeMacro.rtSlot}`, `Macro slot ${activeMacro.rtSlot}`)}: ${escapeHtml(activeMacro.name)}</span>
              <div class="row-gap">
                <button type="button" class="btn btn-sm btn-success nav-save-btn key-save-btn" data-action="rt-save-macro" ${!isMacroDirty || this.device.rtMacros.saving ? 'disabled' : ''}>
                  ${this.device.rtMacros.saving ? L('保存中…', 'Saving…') : L('保存', 'Save')}
                </button>
              </div>
            </div>
            <div class="macro-text-box">
              <div class="row-between" style="margin-bottom:6px; gap:8px; flex-wrap:wrap;">
                <label class="field-label" style="margin-bottom:0;" for="macro-text-input">
                  ${L(`テキスト入力から一括作成（配列: ${osLayout === 'us' ? 'US' : 'JIS'} / 半角英数・記号・改行対応）`, `Type text to generate steps (${osLayout === 'us' ? 'US' : 'JIS'} layout / ASCII & newline)`)}
                </label>
                <span class="muted" style="font-size:11px;" data-macro-text-count>0 ${L('文字', 'chars')}</span>
              </div>
              <textarea id="macro-text-input" class="macro-text-input" rows="2" data-macro-text-input
                        placeholder="${L('例: hello@example.com や定型文を入力…', 'e.g. hello@example.com ...')}"></textarea>
              <div class="row-gap" style="margin-top:8px; justify-content:flex-end;">
                <button type="button" class="btn btn-sm" data-action="macro-text-append">${L('+ 末尾に追加', '+ Append steps')}</button>
                <button type="button" class="btn btn-sm btn-primary" data-action="macro-text-replace">${L('テキストで上書き', 'Replace with text')}</button>
              </div>
            </div>
            <div class="field">
              <label class="field-label">
                ${L(`ステップ (キーマップ・コンボからは「マクロ (&amp;macro) → Slot ${activeMacro.rtSlot}」で割り当てできます)`, `Steps (assign from the keymap or combos with "Macro (&amp;macro) → Slot ${activeMacro.rtSlot}")`)}
              </label>
              ${(activeMacro.steps || []).map((st, idx) => {
                const isEditing = activeStepIdx === idx;
                return `
                  <div class="macro-step-row ${isEditing ? 'active' : ''}">
                    <select class="select-input" data-macro-step-action="${idx}">
                      <option value="tap" ${st.action === 'tap' ? 'selected' : ''}>Tap</option>
                      <option value="press" ${st.action === 'press' ? 'selected' : ''}>Press</option>
                      <option value="release" ${st.action === 'release' ? 'selected' : ''}>Release</option>
                    </select>
                    <button type="button" class="btn btn-sm ${isEditing ? 'btn-primary' : ''}" style="flex:1; justify-content:space-between;" data-select-macro-step="${idx}">
                      <strong>${escapeHtml(getKeyLabel(st.key || 'SPACE', osLayout))}</strong>
                      <span style="font-family:var(--font-mono); opacity:0.8;">${escapeHtml(st.key || 'SPACE')}</span>
                    </button>
                    <button type="button" class="btn btn-sm btn-danger" data-macro-del-step="${idx}">✕</button>
                  </div>
                `;
              }).join('')}
              <div class="row-gap" style="margin-top:8px;">
                <button type="button" class="btn btn-sm" data-action="add-macro-step">${L('+ ステップ追加', '+ Add step')}</button>
                <button type="button" class="btn btn-sm" data-action="clear-macro-steps">${L('ステップを空にする', 'Clear steps')}</button>
              </div>
            </div>
            ${activeMacroStep ? `
              <div class="inline-picker-box">
                <div class="row-between" style="margin-bottom:8px;">
                  <strong style="font-size:12px;">${L(`ステップ #${activeStepIdx + 1} のキーを選択`, `Choose a key for step #${activeStepIdx + 1}`)}</strong>
                  <div class="row-gap">
                    <button type="button" class="btn btn-sm" data-action="close-macro-picker">${L('閉じる', 'Close')}</button>
                  </div>
                </div>
                <div class="mod-toggle-row" style="margin-bottom:10px;">
                  ${['LC', 'LS', 'LA', 'LG'].map((w) => {
                    const active = splitModWrappers(activeMacroStep.key || '').mods.includes(w);
                    const nameMap = { LC: 'Ctrl+', LS: 'Shift+', LA: 'Alt+', LG: 'Win+' };
                    return `<button type="button" class="mod-chip mod-chip-${MOD_WRAP_INFO[w].cls} ${active ? 'active' : ''}" data-toggle-wrap="${w}" data-scope="macro">${nameMap[w]}</button>`;
                  }).join('')}
                </div>
                ${this.renderKeycodePicker({ type: 'kp', key: activeMacroStep.key }, 'macro', osLayout, true)}
              </div>
            ` : ''}
          ` : L('<p class="muted">実機からマクロスロットが読み込まれませんでした。</p>', '<p class="muted">No macro slots were loaded from the keyboard.</p>')}
        </section>
      </div>
    `;
  }

  // Hold-Tap timing lives on the keymap tab; edits go to the keyboard straight away (debounced).
  renderHoldTapPanel() {
    const ht = this.device.rtHoldTap;
    if (!this.device.connected || !ht.supported || ht.slots.length === 0) return '';
    const activeHtSlotObj = ht.slots.find((s) => s.slot === ht.activeSlot) || ht.slots[0];
    return `
      <section class="panel holdtap-panel">
        <div class="panel-title">
          <span>⏱ Hold-Tap (&amp;mt_rt / &amp;lt_rt) ${L('タイミング調整', 'timing')}</span>
          <div class="row-gap">
            ${ht.saving || ht.pending
              ? `<span class="autosave-note saving">${L('保存中…', 'Saving…')}</span>`
              : `<span class="autosave-note">${L('✓ 変更は自動で保存されます', '✓ Changes are saved automatically')}</span>`}
            <button type="button" class="btn btn-sm" data-action="rt-reset-holdtap">${L('↺ 初期値に戻す', '↺ Reset to defaults')}</button>
          </div>
        </div>
        ${ht.slots.length > 1 ? `
          <div class="rip-mode-seg ht-slot-seg">
            ${ht.slots.map((sl) => {
              const bInfo = this.device.behaviorCatalog?.byId?.get(sl.behaviorId);
              const label = bInfo?.displayName || (sl.slot === 0 ? 'mt_rt (Mod-Tap)' : sl.slot === 1 ? 'lt_rt (Layer-Tap)' : `Slot ${sl.slot}`);
              return `<button type="button" class="rip-mode-btn ${activeHtSlotObj?.slot === sl.slot ? 'active' : ''}" data-select-ht-slot="${sl.slot}">${escapeHtml(label)}</button>`;
            }).join('')}
          </div>
        ` : ''}
          <div class="ht-grid">
            <div class="field">
              <label class="field-label">Tapping Term (ms)</label>
              <input type="number" min="80" max="500" step="10" class="num-input" data-beh-prop="tappingTermMs" value="${activeHtSlotObj.tappingTermMs}" />
            </div>
            <div class="field">
              <label class="field-label">Quick Tap (ms)</label>
              <input type="number" min="0" max="400" step="10" class="num-input" data-beh-prop="quickTapMs" value="${activeHtSlotObj.quickTapMs}" />
            </div>
            <div class="field">
              <label class="field-label">Flavor</label>
              <select class="select-input" style="width:100%" data-beh-prop="flavor">
                ${RT_HOLDTAP_FLAVOR_NAMES.map((flName) => {
                  const curFl = flavorIndexToName(activeHtSlotObj.flavor);
                  return `<option value="${flName}" ${curFl === flName ? 'selected' : ''}>${flName}${flName === 'balanced' ? L(' (推奨)', ' (recommended)') : ''}</option>`;
                }).join('')}
              </select>
            </div>
            <div class="field">
              <label class="field-label">Require Prior Idle (ms)</label>
              <input type="number" min="-1" max="400" step="10" class="num-input" data-beh-prop="requirePriorIdleMs" value="${activeHtSlotObj.requirePriorIdleMs}" />
            </div>
          </div>
      </section>
    `;
  }

  renderExportTab() {
    const kbName = this.config.meta?.keyboardName || 'dual_trackball_40';
    const keymapCode = generateZmkKeymap(this.config, {
      includeTrackballs: this.ui.includeTrackballsInKeymap
    });
    const confCode = generateZmkConf(this.config);
    const activeCode = this.ui.exportView === 'keymap' ? keymapCode : confCode;
    const activeFilename = this.ui.exportView === 'keymap' ? `${kbName}.keymap` : `${kbName}.conf`;

    return `
      <div class="panel">
        <div class="panel-title">
          <div class="row-gap">
            <button type="button" class="btn btn-sm ${this.ui.exportView === 'keymap' ? 'btn-primary' : ''}" data-export-view="keymap">${escapeHtml(kbName)}.keymap</button>
            <button type="button" class="btn btn-sm ${this.ui.exportView === 'conf' ? 'btn-primary' : ''}" data-export-view="conf">${escapeHtml(kbName)}.conf</button>
            <label class="checkbox-row" style="margin-left:8px;">
              <input type="checkbox" data-include-tb ${this.ui.includeTrackballsInKeymap ? 'checked' : ''} />
              <span>${this.t('includeTrackballsInKeymap')}</span>
            </label>
          </div>
          <div class="row-gap">
            <button type="button" class="btn btn-sm" data-action="copy-code">${L('📋 コピー', '📋 Copy')}</button>
            <button type="button" class="btn btn-sm btn-primary" data-action="download-active">⬇ ${escapeHtml(activeFilename)}</button>
            <button type="button" class="btn btn-sm" data-action="download-json">⬇ Project (.json)</button>
          </div>
        </div>
        <pre class="code-block">${escapeHtml(activeCode)}</pre>
      </div>
    `;
  }

  renderDeviceBar() {
    if (!this.device.connected) return '';
    const isUnlocked = this.device.lockState === LOCK_STATE.UNLOCKED;
    const diffs = computeKeymapDiff(this.config.layers, this.device.snapshotLayers);
    const secDiff = computeConfigSectionDiff(this.config, this.savedBaseline);
    const hasKeymapChanges = diffs.totalChanges > 0 || this.device.unsavedOnDevice;
    const hasNonKeymapChanges = secDiff.totalNonKeymapChanges > 0;
    const barClass = !isUnlocked ? 'locked' : (hasKeymapChanges || hasNonKeymapChanges) ? 'dirty' : 'synced';
    const transportBadge = this.device.transportType === 'ble' ? 'BLE' : 'USB';

    return `
      <div class="device-bar device-bar-inline ${barClass}">
          <div class="device-bar-status">
            <button type="button" class="btn btn-sm nav-reload-btn" data-action="reload-device">${L('🔄 実機再読込', '🔄 Reload from keyboard')}</button>
            <span class="pill">
              <span class="dot" style="background:${isUnlocked ? 'var(--emerald)' : 'var(--amber)'}"></span>
              ${escapeHtml(this.device.name)} (${transportBadge})
            </span>
            ${this.renderBatteryPill()}
            ${!isUnlocked
              ? `<span style="color:var(--amber); font-weight:600; font-size:12px;">${L('🔒 ロック中 — キーボードの', '🔒 Locked — press the')} <code>&amp;studio_unlock</code> ${L('キーを押してください', 'key on the keyboard')}</span>`
              : hasKeymapChanges
                ? `<button type="button" class="device-bar-diff-toggle" data-action="toggle-diff-list" title="${this.device.showDiffList ? L('変更一覧を隠す', 'Hide changes') : L('変更箇所を確認', 'Show changes')}">${L(`未保存の変更 ${diffs.totalChanges} 件`, `${diffs.totalChanges} unsaved changes`)} ${this.device.showDiffList ? '▴' : '▾'}</button>`
                : ''
            }
            ${hasNonKeymapChanges
              ? `<span class="pill" style="border-color:var(--amber); color:var(--amber);">${L(`トラックボール/コンボ等 変更 ${secDiff.totalNonKeymapChanges} 件`, `${secDiff.totalNonKeymapChanges} trackball/combo changes`)}</span>`
              : ''
            }
          </div>
        <div class="device-bar-actions">
          ${isUnlocked ? `
          ` : `
            <button type="button" class="btn btn-sm btn-primary" data-action="check-unlock">${L('🔓 ロック状態を再確認', '🔓 Check lock again')}</button>
          `}
          ${hasNonKeymapChanges ? `
            <button type="button" class="btn btn-sm btn-primary" data-action="save-local-files" data-section-label="${L('トラックボール・コンボ設定', 'trackball & combo settings')}">${L('💾 .keymapへ保存', '💾 Save to .keymap')}</button>
          ` : ''}
          <button type="button" class="btn btn-sm btn-danger" data-action="disconnect-device">${L('切断', 'Disconnect')}</button>
        </div>
      </div>
    `;
  }

  // Publish the pinned header + tab row height as --sticky-top-h so other
  // sticky panels (slot sidebars) sit below it instead of under it.
  trackStickyTopHeight() {
    const el = this.root.querySelector('[data-sticky-top]');
    if (!el) return;
    const apply = () => document.documentElement.style.setProperty('--sticky-top-h', `${el.offsetHeight}px`);
    apply();
    if (typeof ResizeObserver === 'undefined') return;
    if (this._stickyObserver) this._stickyObserver.disconnect();
    this._stickyObserver = new ResizeObserver(apply);
    this._stickyObserver.observe(el);
  }

  // Big save button in the middle of the title row (header) (only while connected and unlocked).
  renderNavSaveButton() {
    return '<div class="nav-center"></div>';
  }

  // Battery levels of both halves via the firmware's "pyuron_batt" Studio RPC.
  // The split central reports its own level (USB-powered while connected here) and peripheral 0 is
  // the other half. Pyuron's central is the right half, OrthoBall's is the left half.
  renderBatteryPill() {
    const b = this.device.battery;
    if (!b) return '';
    const parts = [];
    const leftName = L('左', 'L');
    const rightName = L('右', 'R');
    const centralIsLeft = ACTIVE_LAYOUT.centralHalf === 'left';
    const sideName = (i) => (i === 0 ? (centralIsLeft ? rightName : leftName) : `P${i + 1}`);
    (b.peripherals || []).forEach((lvl, i) => parts.push({
      name: sideName(i),
      level: lvl,
      charging: Boolean(b.peripheralsCharging?.[i])
    }));
    if (b.central !== null && b.central !== undefined) {
      parts[centralIsLeft ? 'unshift' : 'push']({
        name: centralIsLeft ? leftName : rightName,
        level: b.central,
        charging: b.centralCharging !== undefined
          ? Boolean(b.centralCharging)
          : (this.device.connected && this.device.transportType === 'serial')
      });
    }
    if (parts.length === 0) return '';

    return parts.map((p) => {
      const hasLvl = p.level !== null && p.level !== undefined;
      const pct = hasLvl ? Math.max(0, Math.min(100, Math.round(Number(p.level)))) : null;
      const isCharging = Boolean(p.charging);
      const tone = isCharging
        ? 'battery-charging'
        : pct === null ? 'battery-unknown' : pct <= 20 ? 'battery-low' : pct <= 50 ? 'battery-mid' : 'battery-ok';
      const fillW = pct === null ? 0 : Math.max(pct > 0 ? 1.4 : 0, (pct / 100) * 14.1);
      const icon = isCharging
        ? `<svg class="battery-icon battery-icon-charging" viewBox="0 0 24 14" aria-hidden="true"><rect x="1" y="2" width="18.5" height="10" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="20.5" y="4.8" width="2.2" height="4.4" rx="1" fill="currentColor"/>${fillW > 0 ? `<rect x="3.2" y="4.2" width="${fillW.toFixed(1)}" height="5.6" rx="1" fill="currentColor" opacity="0.32"/>` : ''}<path d="M11.6 0.8L6.8 7.5h3.5L9.1 13.2l5.2-6.8h-3.5l0.8-5.6z" fill="currentColor" stroke="#ffffff" stroke-width="0.9" stroke-linejoin="round" paint-order="stroke"/></svg>`
        : `<svg class="battery-icon" viewBox="0 0 24 14" aria-hidden="true"><rect x="1" y="2" width="18.5" height="10" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="20.5" y="4.8" width="2.2" height="4.4" rx="1" fill="currentColor"/>${fillW > 0 ? `<rect x="3.2" y="4.2" width="${fillW.toFixed(1)}" height="5.6" rx="1" fill="currentColor"/>` : ''}</svg>`;
      const label = `${p.name} ${pct === null ? '—' : `${pct}%`}`;
      const title = isCharging
        ? L(`${p.name}: 充電中`, `${p.name}: Charging`)
        : L('電池残量（左右）。「—」のときは、その側がまだつながっていないか、残量をまだ送っていません。', 'Battery level of each half. "—" means that half is not connected yet or has not reported a level.');
      return `<span class="pill battery-pill ${tone}" title="${escapeHtml(title)}">${icon}<span>${escapeHtml(label)}</span></span>`;
    }).join('');
  }

  // The device bar sits in the tab row; the optional change list opens below it in the page body.
  renderDeviceDiffList() {
    if (!this.device.connected || !this.device.showDiffList) return '';
    const diffs = computeKeymapDiff(this.config.layers, this.device.snapshotLayers);
    if (diffs.totalChanges === 0) return '';
    const items = [
      ...diffs.renamedLayers.map((r) => L(`Layer ${r.layerIndex} 名前: "${r.from}" → "${r.to}"`, `Layer ${r.layerIndex} name: "${r.from}" → "${r.to}"`)),
      ...diffs.addedLayers.map((a) => L(`Layer ${a.layerIndex} 追加: ${a.layer.name}`, `Layer ${a.layerIndex} added: ${a.layer.name}`)),
      ...diffs.removedLayerIndices.map((idx) => L(`Layer ${idx} 削除`, `Layer ${idx} removed`)),
      ...diffs.changedBindings.map((c) => `L${c.layerIndex} Key#${c.keyPosition}: ${c.from} → ${c.to}`)
    ];
    return `<div class="diff-list device-diff-list">${items.map((it) => `<div>• ${escapeHtml(it)}</div>`).join('')}</div>`;
  }

  renderConnectModal() {
    if (!this.device.connectModalOpen) return '';
    const { isSecure, hasSerial, hasBle } = checkTransportSupport();
    const busy = this.device.connecting;
    const wb = this.device.winBle || { available: false, loading: false, devices: [], error: '' };
    const studioDevices = (wb.devices || []).filter((d) => d.hasStudioService);
    const otherPairedDevices = (wb.devices || []).filter((d) => !d.hasStudioService);

    return `
      <div class="modal-backdrop" data-modal-backdrop>
        <div class="modal-card">
          <div class="panel-title">
            <span class="row-gap">${USB_CABLE_ICON}${L('キーボードに接続 (ZMK Studio RPC)', 'Connect keyboard (ZMK Studio RPC)')}</span>
            <button type="button" class="btn btn-sm" data-action="close-connect">✕</button>
          </div>
          <p class="muted">
            ${L('<code>CONFIG_ZMK_STUDIO=y</code> を有効にしたZMKキーボードに USB または Bluetooth で接続し、設定を読み込んで実機Flashへ保存します。', 'Connect to a ZMK keyboard with <code>CONFIG_ZMK_STUDIO=y</code> over USB or Bluetooth to load and save settings to flash.')}
          </p>
          ${wb.available ? `
            <div class="info-banner" style="margin-bottom:12px;">
              <div class="row-between" style="margin-bottom:8px;">
                <strong>📶 ${L('Windows ペアリング済み Bluetooth（プロファイル切替不要）', 'Windows paired Bluetooth (no profile switch needed)')}</strong>
                <button type="button" class="btn btn-sm" data-action="refresh-winble" ${wb.loading || busy ? 'disabled' : ''}>${wb.loading ? L('検索中…', 'Scanning…') : L('🔄 再検索', '🔄 Rescan')}</button>
              </div>
              ${wb.loading
                ? `<p class="muted" style="margin:0;">${L('Windows にペアリング済みの Bluetooth キーボードを検索中…', 'Scanning paired Windows Bluetooth keyboards…')}</p>`
                : studioDevices.length > 0
                  ? `<div class="row-gap" style="flex-wrap:wrap;">
                      ${studioDevices.map((d) => `
                        <button type="button" class="btn btn-primary" data-connect-winble="${escapeHtml(d.id)}" data-connect-winble-name="${escapeHtml(d.name || 'Pyuron')}" ${busy ? 'disabled' : ''}>
                          📶 ${escapeHtml(d.name || 'ZMK Keyboard')}${d.connected ? L('（接続中）', ' (connected)') : ''} に接続
                        </button>
                      `).join('')}
                    </div>`
                  : otherPairedDevices.length > 0
                    ? `<p class="muted" style="margin:0 0 6px;">${L('ZMK Studio 対応デバイスが見つかりませんでした（電源ONを確認して再検索してください）。', 'No ZMK Studio device detected yet. Check keyboard power and rescan.')}</p>
                       <div class="row-gap" style="flex-wrap:wrap;">
                         ${otherPairedDevices.slice(0, 6).map((d) => `
                           <button type="button" class="btn btn-sm" data-connect-winble="${escapeHtml(d.id)}" data-connect-winble-name="${escapeHtml(d.name || 'BLE Keyboard')}" ${busy ? 'disabled' : ''}>
                             ${escapeHtml(d.name || d.id)}
                           </button>
                         `).join('')}
                       </div>`
                    : `<p class="muted" style="margin:0;">${L('ペアリング済みの Bluetooth LE デバイスが見つかりませんでした。', 'No paired Bluetooth LE devices found.')}</p>`
              }
              ${wb.error ? `<p style="color:var(--rose); font-size:12px; margin:6px 0 0;">${escapeHtml(wb.error)}</p>` : ''}
            </div>
          ` : ''}
          <div class="connect-option-grid">
            <button type="button" class="connect-card" data-action="connect-serial" ${!hasSerial || busy ? 'disabled' : ''}>
              <strong class="row-gap">${USB_CABLE_ICON}${L('USBケーブル接続 (Web Serial)', 'USB cable (Web Serial)')}</strong>
              <span class="muted">${L('USBでPCに繋いでいる場合（親機側を接続。Pyuronは右、OrthoBallは左）', 'When connected to the PC by USB (connect the central half: right on Pyuron, left on OrthoBall)')}</span>
              <span class="pill">${hasSerial ? L('利用可能', 'Available') : L('非対応ブラウザ (Chrome/Edge推奨)', 'Unsupported browser (use Chrome/Edge)')}</span>
            </button>
            <button type="button" class="connect-card" data-action="connect-ble" ${!isSecure || !hasBle || busy ? 'disabled' : ''}>
              <strong class="row-gap">📶 ${L('Bluetooth接続 (Web BLE)', 'Bluetooth (Web BLE)')}</strong>
              <span class="muted">${L('ZMK Studio BLEサービス経由でワイヤレス接続', 'Connect wirelessly via ZMK Studio BLE service')}</span>
              <span class="pill">${isSecure && hasBle ? L('利用可能', 'Available') : L('非対応ブラウザ (Chrome/Edge推奨)', 'Unsupported browser (use Chrome/Edge)')}</span>
            </button>
          </div>
          ${isSecure && hasBle ? `
            <div style="margin:-4px 0 10px; text-align:right;">
              <button type="button" class="btn btn-sm" data-action="connect-ble-all" ${busy ? 'disabled' : ''} style="font-size:11px;">
                ${L('一覧に出ない場合：すべてのBluetoothデバイスから選択', 'Not listed? Show all Bluetooth devices')}
              </button>
            </div>
          ` : ''}
          ${busy ? `<p class="muted">${L('接続中…', 'Connecting…')}</p>` : ''}
          ${this.device.connectError ? `<p style="color:var(--rose); font-size:12px;">${escapeHtml(this.device.connectError)}</p>` : ''}
          ${!wb.available ? `
            <div class="info-banner" style="margin-bottom:0;">
              <strong>${L('Windows でペアリング済み Bluetooth にそのまま繋ぐには:', 'Connect directly to already-paired Windows Bluetooth:')}</strong><br/>
              ${L('フォルダ内の <strong>start.bat</strong> を起動しておくと、GitHub Pages 上からでもプロファイル切替なしで Windows 接続済みの <code>Pyuron</code> を1クリック接続できます。', 'Run <strong>start.bat</strong> locally so even GitHub Pages can connect directly to your paired Windows <code>Pyuron</code> keyboard in 1 click without switching profiles.')}
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }

  renderImportModal() {
    if (!this.ui.importModalOpen) return '';
    return `
      <div class="modal-backdrop" data-modal-backdrop>
        <div class="modal-card">
          <div class="panel-title">
            <span>${L('.keymap / .json インポート', 'Import .keymap / .json')}</span>
            <button type="button" class="btn btn-sm" data-action="close-import">✕</button>
          </div>
          <p class="muted">${L('既存の ZMK <code>.keymap</code> ファイルまたはこのツールで保存した <code>.json</code> を読み込めます。', 'Load an existing ZMK <code>.keymap</code> file or a <code>.json</code> saved by this tool.')}</p>
          <div class="field">
            <input type="file" accept=".keymap,.dtsi,.json,.txt" data-import-file />
          </div>
          <div class="field">
            <label class="field-label">${L('または内容を直接貼り付け', 'Or paste the contents')}</label>
            <textarea class="text-input" rows="10" style="font-family:var(--font-mono);" data-import-textarea placeholder="/ { keymap { ... }; };">${escapeHtml(this.ui.importText)}</textarea>
          </div>
          ${this.ui.importError ? `<p style="color:var(--rose); font-size:12px;">${escapeHtml(this.ui.importError)}</p>` : ''}
          <div class="row-between">
            <button type="button" class="btn" data-action="close-import">${L('キャンセル', 'Cancel')}</button>
            <button type="button" class="btn btn-primary" data-action="run-import">${L('読み込む', 'Load')}</button>
          </div>
        </div>
      </div>
    `;
  }

  render() {
    // The keymap being edited decides the layout (undo, file import and other keyboards can all change it).
    useLayoutForKeyCount(this.config.layers[0]?.bindings?.length);
    if (this.ui.selection.kind === 'key' && !KEY_LAYOUT[this.ui.selection.index]) this.ui.selection.index = 0;
    const osLayout = this.config.meta?.osLayout || 'jis';

    let mainBody = '';
    if (this.ui.activeTab === 'keymap') {
      mainBody = `
        ${this.renderLayerBar()}
        ${this.renderKeyboardStage()}
        ${this.renderKeyInspector()}
      `;
    } else if (this.ui.activeTab === 'combos') {
      mainBody = this.renderCombosTab();
    } else if (this.ui.activeTab === 'macros') {
      mainBody = this.renderMacrosTab();
    } else if (this.ui.activeTab === 'test') {
      mainBody = '<div class="tt-host" data-tt-host></div>';
    } else {
      mainBody = this.renderExportTab();
    }

    this.root.innerHTML = `
      <div class="app-shell">
        <div class="sticky-top" data-sticky-top>
        <header class="app-header">
          <div class="brand">
            <div class="brand-icon">40</div>
            <div>
              <div class="brand-title">${this.t('appTitle')}</div>
              <div class="brand-sub"><span class="brand-version">${APP_VERSION}</span></div>
            </div>
          </div>
          ${this.renderNavSaveButton()}
          <div class="header-controls">
            <button type="button" class="btn" data-action="undo" ${this.undoStack.length === 0 ? 'disabled' : ''}>↶ ${this.t('undo')}</button>
            <button type="button" class="btn" data-action="redo" ${this.redoStack.length === 0 ? 'disabled' : ''}>↷ ${this.t('redo')}</button>
            <label class="header-select" title="${L('OSのキーボード配列 (JIS日本語 / US英語)', 'Keyboard layout of your OS (Japanese JIS / US English)')}">
              <span class="header-select-label">${this.t('osLayoutLabel')}</span>
              <select class="select-input" data-os-layout-select>
                <option value="jis" ${osLayout === 'jis' ? 'selected' : ''}>${L('JIS (日本語)', 'JIS (Japanese)')}</option>
                <option value="us" ${osLayout === 'us' ? 'selected' : ''}>${L('US (英語)', 'US (English)')}</option>
              </select>
            </label>
            <label class="header-select">
              <span class="header-select-label">${this.t('langLabel')}</span>
              <select class="select-input" data-lang-select>
                <option value="ja" ${this.ui.lang === 'ja' ? 'selected' : ''}>日本語</option>
                <option value="en" ${this.ui.lang === 'en' ? 'selected' : ''}>English</option>
              </select>
            </label>
            <button type="button" class="btn" data-action="open-import">📥 ${this.t('importBtn')}</button>
            <button type="button" class="btn" data-action="export-keymap" title="${L('.keymap ファイルをダウンロード', 'Download .keymap file')}">📤 ${this.t('exportBtn')}</button>
          </div>
        </header>

        <nav class="nav-bar ${this.device.connected ? '' : 'is-disconnected'}" ${this.device.connected ? '' : 'inert aria-disabled="true"'}>
          <div class="nav-tabs">
            <button type="button" class="nav-tab ${this.ui.activeTab === 'keymap' ? 'active' : ''}" data-goto-tab="keymap">${this.t('tabKeymap')}</button>
            <button type="button" class="nav-tab ${this.ui.activeTab === 'combos' ? 'active' : ''}" data-goto-tab="combos">${this.t('tabCombos')}</button>
            <button type="button" class="nav-tab ${this.ui.activeTab === 'macros' ? 'active' : ''}" data-goto-tab="macros">${this.t('tabMacros')}</button>
            <button type="button" class="nav-tab ${this.ui.activeTab === 'test' ? 'active' : ''}" data-goto-tab="test">${this.t('tabTest')}</button>
          </div>
          ${this.renderDeviceBar()}
        </nav>
        </div>

        <main class="main-content ${this.device.connected ? '' : 'is-disconnected'}" ${this.device.connected ? '' : 'inert aria-disabled="true"'}>
          ${this.renderDeviceDiffList()}
          ${mainBody}
        </main>
        ${!this.device.connected && !this.device.connectModalOpen && !this.ui.importModalOpen ? `
          <div class="disconnected-connect-overlay">
            <button type="button" class="btn btn-primary disconnected-connect-btn" data-action="open-connect">
              ${USB_CABLE_ICON}${this.t('connectBtn')}
            </button>
          </div>
        ` : ''}
        ${this.renderImportModal()}
        ${this.renderConnectModal()}
      </div>
    `;

    this.attachEventHandlers();
    this.renderToastOnly();
    this.trackStickyTopHeight();

    if (!this.typingTest) this.typingTest = new TypingTest(this);
    const ttHost = this.root.querySelector('[data-tt-host]');
    if (ttHost) this.typingTest.mount(ttHost);
    else this.typingTest.unmount();
  }

  attachEventHandlers() {
    const q = (sel) => this.root.querySelector(sel);
    const qAll = (sel) => this.root.querySelectorAll(sel);

    // Header actions
    q('[data-action="undo"]')?.addEventListener('click', () => this.undo());
    q('[data-action="redo"]')?.addEventListener('click', () => this.redo());
    q('[data-os-layout-select]')?.addEventListener('change', (e) => {
      const next = e.target.value === 'us' ? 'us' : 'jis';
      if ((this.config.meta?.osLayout || 'jis') === next) return;
      this.commitChange((c) => {
        c.meta.osLayout = next;
        c.meta.osLayoutExplicit = true;
      });
    });
    q('[data-lang-select]')?.addEventListener('change', (e) => {
      this.ui.lang = e.target.value === 'en' ? 'en' : 'ja';
      setLang(this.ui.lang);
      try {
        localStorage.setItem('zmk-studio-lang', this.ui.lang);
      } catch {
        // ignore storage failures
      }
      this.render();
    });

    qAll('[data-goto-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ui.activeTab = btn.dataset.gotoTab;
        this.render();
      });
    });

    // Layer actions
    const promptRenameLayer = (idx) => {
      const cur = this.config.layers[idx];
      if (!cur) return;
      const next = window.prompt(L(`レイヤー ${idx} の名前を入力`, `Layer ${idx} name`), cur.name);
      if (next && next.trim()) {
        this.commitChange((c) => {
          const l = c.layers[idx];
          if (!l) return;
          l.name = next.trim().toUpperCase();
          l.short = l.name.slice(0, 6);
        });
      }
    };

    qAll('[data-layer-idx]').forEach((btn) => {
      const idx = Number(btn.dataset.layerIdx);
      btn.addEventListener('click', () => {
        this.ui.activeLayer = idx;
        this.render();
      });
      btn.addEventListener('dblclick', (e) => {
        e.preventDefault();
        promptRenameLayer(idx);
      });
    });

    qAll('[data-rename-layer-idx]').forEach((el) => {
      const idx = Number(el.dataset.renameLayerIdx);
      el.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        promptRenameLayer(idx);
      });
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          promptRenameLayer(idx);
        }
      });
    });

    // Layer LED live controls
    q('[data-led-mode-select]')?.addEventListener('change', (e) => {
      this.updateLayerLedMode(Number(e.target.value));
    });
    q('[data-led-blink-ms]')?.addEventListener('change', (e) => {
      this.updateLayerLedBlinkMs(Number(e.target.value));
    });
    qAll('[data-led-layer-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const layerIdx = Number(btn.dataset.ledLayer);
        const colorId = Number(btn.dataset.ledLayerColor);
        this.updateLayerLedColor(layerIdx, colorId);
      });
    });
    qAll('[data-led-pop-wrap]').forEach((wrap) => {
      const idx = Number(wrap.dataset.ledPopWrap);
      wrap.addEventListener('mouseenter', () => {
        this.ui.ledPopLayer = idx;
        qAll('[data-led-pop-wrap].open').forEach((w) => { if (w !== wrap) w.classList.remove('open'); });
        wrap.classList.add('open');
      });
      wrap.addEventListener('mouseleave', () => {
        if (this.ui.ledPopLayer === idx) this.ui.ledPopLayer = null;
        wrap.classList.remove('open');
      });
    });
    q('[data-action="led-reset"]')?.addEventListener('click', () => this.resetLayerLedOnDevice());

    // Keyboard selection & ball placement
    qAll('[data-select-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ui.selection = { kind: 'key', index: Number(btn.dataset.selectKey) };
        this.render();
      });
    });

    qAll('[data-select-ball]').forEach((el) => {
      el.addEventListener('click', () => {
        this.ui.selection = { kind: 'trackball', side: el.dataset.selectBall };
        this.render();
      });
    });

    q('[data-action="ball-placement"]')?.addEventListener('change', (e) => {
      this.commitChange((c) => {
        c.trackballs.placement = e.target.value;
        c.trackballs.placementExplicit = true;
      });
    });

    // Scoped Binding Editor & Picker (works for keymap 'key', combo 'combo', macro 'macro')
    qAll('[data-set-behavior]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const scope = btn.dataset.scope || 'key';
        this.applyBehaviorTypeForScope(scope, btn.dataset.setBehavior);
      });
    });

    qAll('[data-toggle-wrap]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const scope = btn.dataset.scope || 'key';
        this.toggleModWrapperForScope(scope, btn.dataset.toggleWrap);
      });
    });

    qAll('[data-binding-layer]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const scope = el.dataset.scope || 'key';
        const cur = this.getBindingForScope(scope);
        this.setBindingForScope(scope, { ...cur, layer: Number(e.target.value) });
      });
    });

    qAll('[data-binding-mod]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const scope = el.dataset.scope || 'key';
        const cur = this.getBindingForScope(scope);
        this.setBindingForScope(scope, { ...cur, mod: e.target.value });
      });
    });

    qAll('[data-binding-ball]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const scope = el.dataset.scope || 'key';
        const cur = this.getBindingForScope(scope);
        this.setBindingForScope(scope, { ...cur, ball: Number(e.target.value) === 1 ? 1 : 0 });
      });
    });

    qAll('[data-binding-macro]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const scope = el.dataset.scope || 'key';
        const val = e.target.value;
        if (val.startsWith('rt_slot:')) {
          const [, slotStr, ...nameParts] = val.split(':');
          const slot = Number(slotStr) || 0;
          this.setBindingForScope(scope, {
            type: 'macro',
            name: nameParts.join(':') || `rt_macro_${slot}`,
            slot
          });
        } else {
          this.setBindingForScope(scope, { type: 'macro', name: val });
        }
      });
    });

    const applyRawBinding = (scope) => {
      const raw = q(`[data-raw-binding-input="${scope}"]`)?.value?.trim();
      if (!raw) return;
      this.setBindingForScope(scope, parseSingleBinding(raw));
    };

    qAll('[data-action="apply-raw-binding"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyRawBinding(btn.dataset.scope || 'key');
      });
    });

    qAll('[data-raw-binding-input]').forEach((input) => {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          applyRawBinding(input.dataset.rawBindingInput || 'key');
        }
      });
    });

    // Picker categories (scoped)
    qAll('[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const scope = btn.dataset.scope || 'key';
        if (scope === 'combo') {
          this.ui.comboCategory = btn.dataset.cat;
        } else if (scope === 'macro') {
          this.ui.macroCategory = btn.dataset.cat;
        } else if (scope === 'gesture') {
          this.ui.gestureCategory = btn.dataset.cat;
        } else {
          this.ui.category = btn.dataset.cat;
        }
        this.render();
      });
    });

    qAll('[data-pick-kp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const scope = btn.dataset.scope || 'key';
        this.assignKeycodeForScope(scope, btn.dataset.pickKp);
      });
    });
    qAll('[data-pick-mkp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const scope = btn.dataset.scope || 'key';
        this.setBindingForScope(scope, { type: 'mkp', button: btn.dataset.pickMkp });
      });
    });
    qAll('[data-pick-msc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const scope = btn.dataset.scope || 'key';
        this.setBindingForScope(scope, { type: 'msc', direction: btn.dataset.pickMsc });
      });
    });
    qAll('[data-pick-bt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const scope = btn.dataset.scope || 'key';
        this.setBindingForScope(scope, { type: 'bt', action: btn.dataset.pickBt });
      });
    });
    qAll('[data-pick-out]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const scope = btn.dataset.scope || 'key';
        this.setBindingForScope(scope, { type: 'out', action: btn.dataset.pickOut });
      });
    });
    qAll('[data-pick-layer-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const scope = btn.dataset.scope || 'key';
        const [type, layer] = btn.dataset.pickLayerAction.split(':');
        this.setBindingForScope(scope, { type, layer: Number(layer) });
      });
    });
    qAll('[data-pick-macro]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const scope = btn.dataset.scope || 'key';
        const name = btn.dataset.pickMacro;
        const slotAttr = btn.dataset.pickMacroSlot;
        const b = { type: 'macro', name };
        if (slotAttr !== undefined && slotAttr !== '') b.slot = Number(slotAttr);
        this.setBindingForScope(scope, b);
      });
    });

    // Section Save & Local File Sync handlers (Trackballs / Combos & Macros)
    qAll('[data-action="open-local-keymap"]').forEach((btn) => {
      btn.addEventListener('click', () => this.openLocalKeymapFile(btn.dataset.preserveDevice === '1'));
    });
    qAll('[data-action="open-local-folder"]').forEach((btn) => {
      btn.addEventListener('click', () => this.openLocalConfigFolder(btn.dataset.preserveDevice === '1'));
    });
    qAll('[data-action="save-local-files"]').forEach((btn) => {
      btn.addEventListener('click', () => this.saveLocalConfigFiles(btn.dataset.sectionLabel || L('設定', 'settings')));
    });
    qAll('[data-action="revert-section"]').forEach((btn) => {
      btn.addEventListener('click', () => this.revertNonKeymapChanges(btn.dataset.section));
    });

    // Trackball handlers
    qAll('[data-tb-toggle]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const side = el.dataset.tbToggle;
        this.commitChange((c) => { c.trackballs[side].enabled = e.target.checked; });
      });
    });

    qAll('[data-tb-prop]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const [side, prop] = el.dataset.tbProp.split(':');
        this.commitChange((c) => { c.trackballs[side][prop] = e.target.value; });
      });
    });

    qAll('[data-tb-num]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const [side, prop] = el.dataset.tbNum.split(':');
        this.commitChange((c) => { c.trackballs[side][prop] = Math.max(1, Number(e.target.value) || 1); });
      });
    });

    qAll('[data-tb-bool]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const [side, prop] = el.dataset.tbBool.split(':');
        this.commitChange((c) => { c.trackballs[side][prop] = e.target.checked; });
      });
    });

    qAll('[data-tb-cpi]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const side = el.dataset.tbCpi;
        this.commitChange((c) => { c.trackballs[side].cpi = Number(e.target.value); });
      });
    });

    qAll('[data-tb-rot]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const side = el.dataset.tbRot;
        this.commitChange((c) => { c.trackballs[side].rotationDegrees = Number(e.target.value) || 0; });
      });
    });

    // Live Runtime Input Processor (cormoran_rip) handlers
    q('[data-action="toggle-rip-setup"]')?.addEventListener('click', () => {
      this.ui.ripSetupOpen = !this.ui.ripSetupOpen;
      this.render();
    });
    qAll('[data-rip-setup-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ui.ripSetupTab = btn.dataset.ripSetupTab;
        this.render();
      });
    });
    q('[data-action="copy-rip-setup"]')?.addEventListener('click', () => {
      const t = this.ui.ripSetupTab || 'west';
      const code = t === 'west' ? generateRipWestYml() : t === 'conf' ? generateRipConf(this.config) : generateRipKeymapSnippet(this.config);
      this.copyText(code);
    });
    q('[data-action="download-rip-setup"]')?.addEventListener('click', (e) => {
      const t = this.ui.ripSetupTab || 'west';
      const code = t === 'west' ? generateRipWestYml() : t === 'conf' ? generateRipConf(this.config) : generateRipKeymapSnippet(this.config);
      const filename = e.currentTarget.dataset.filename || 'west.yml';
      this.downloadFile(filename, code);
    });

    q('[data-action="rip-reload"]')?.addEventListener('click', () => this.loadRipFromDevice());
    q('[data-action="rip-save-all"]')?.addEventListener('click', () => this.saveAllTrackballSettings());
    qAll('[data-rip-reset]').forEach((btn) => {
      btn.addEventListener('click', () => this.resetRipProcessor(Number(btn.dataset.ripReset)));
    });
    qAll('[data-rip-ball-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [side, tab] = btn.dataset.ripBallTab.split(':');
        this.ui.ripBallTab[side] = tab;
        this.ui.ripNumpad = null;
        this.render();
      });
    });
    qAll('[data-select-gesture]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [side, dirStr] = btn.dataset.selectGesture.split(':');
        const dir = Number(dirStr);
        const cur = this.ui.editingGesture;
        this.ui.editingGesture = cur && cur.side === side && cur.dir === dir ? null : { side, dir };
        this.render();
      });
    });
    qAll('[data-clear-gesture]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [side, dirStr] = btn.dataset.clearGesture.split(':');
        this.updateTrackballGesture(side, Number(dirStr), 0);
      });
    });
    qAll('[data-close-gesture]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ui.editingGesture = null;
        this.render();
      });
    });
    qAll('[data-gest-thresh]').forEach((el) => {
      el.addEventListener('change', (e) => {
        this.updateTrackballGestureThreshold(e.target.value);
      });
    });
    qAll('[data-gest-stop-ms]').forEach((el) => {
      el.addEventListener('change', (e) => {
        this.updateTrackballGestureStopDelay(e.target.value);
      });
    });
    qAll('[data-rip-pct]').forEach((el) => {
      const id = Number(el.dataset.ripPct);
      const side = el.dataset.ripSide || null;
      const modeKey = el.dataset.ripModeKey || null;
      el.addEventListener('click', () => this.openRipNumpad(id, 'speed', el.value, side, modeKey));
      el.addEventListener('focus', () => this.openRipNumpad(id, 'speed', el.value, side, modeKey));
      el.addEventListener('input', (e) => {
        const cleaned = sanitizeIntInput(e.target.value, false);
        e.target.value = cleaned;
        if (this.ui.ripNumpad && this.ui.ripNumpad.procId === id && this.ui.ripNumpad.field === 'speed') {
          this.ui.ripNumpad.value = cleaned;
          this.ui.ripNumpad.fresh = false;
          this.syncRipNumpadDom();
        }
      });
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.commitRipNumpad(e.target.value);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          this.ui.ripNumpad = null;
          this.render();
        }
      });
    });
    qAll('[data-rip-pct-range]').forEach((el) => {
      const id = Number(el.dataset.ripPctRange);
      const side = el.dataset.ripSide;
      const modeKey = el.dataset.ripModeKey;
      el.addEventListener('input', (e) => {
        const val = Math.max(1, Math.min(1000, Math.round(Number(e.target.value) || 1)));
        const numEl = this.root.querySelector(`[data-rip-pct="${id}"][data-rip-mode-key="${modeKey}"]`);
        if (numEl) numEl.value = String(val);
      });
      el.addEventListener('change', (e) => {
        const val = Math.max(1, Math.min(1000, Math.round(Number(e.target.value) || 1)));
        this.updateTrackballProfileField(id, side, modeKey, { speedPct: val });
      });
    });
    qAll('[data-rip-rot]').forEach((el) => {
      const id = Number(el.dataset.ripRot);
      const side = el.dataset.ripSide || null;
      const modeKey = el.dataset.ripModeKey || null;
      el.addEventListener('click', () => this.openRipNumpad(id, 'rot', el.value, side, modeKey));
      el.addEventListener('focus', () => this.openRipNumpad(id, 'rot', el.value, side, modeKey));
      el.addEventListener('input', (e) => {
        const cleaned = sanitizeIntInput(e.target.value, true);
        e.target.value = cleaned;
        if (this.ui.ripNumpad && this.ui.ripNumpad.procId === id && this.ui.ripNumpad.field === 'rot') {
          this.ui.ripNumpad.value = cleaned;
          this.ui.ripNumpad.fresh = false;
          this.syncRipNumpadDom();
        }
      });
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.commitRipNumpad(e.target.value);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          this.ui.ripNumpad = null;
          this.render();
        }
      });
    });
    qAll('[data-rip-rot-reset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.updateTrackballProfileField(Number(btn.dataset.ripRotReset), btn.dataset.ripSide, btn.dataset.ripModeKey, { rotationDegrees: 0 });
      });
    });
    qAll('[data-rip-rot-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.ripRotStep);
        const side = btn.dataset.ripSide;
        const modeKey = btn.dataset.ripModeKey;
        const step = Number(btn.dataset.step) || 0;
        const prof = this.device.tbProf[side]?.[modeKey];
        const cur = Math.round(Number(prof?.rotationDegrees) || 0);
        let next = Math.round((cur + step) / 15) * 15;
        if (next > 180) next -= 360;
        if (next < -180) next += 360;
        this.updateTrackballProfileField(id, side, modeKey, { rotationDegrees: next });
      });
    });
    qAll('[data-rip-rot-dial]').forEach((svg) => {
      const id = Number(svg.dataset.ripRotDial);
      const side = svg.dataset.ripSide;
      const modeKey = svg.dataset.ripModeKey;
      const hand = svg.querySelector('.rot-dial-hand');
      const knob = svg.querySelector('.rot-dial-knob');
      const arc = svg.querySelector('.rot-dial-arc');
      const inputEl = this.root.querySelector(`[data-rip-rot="${id}"][data-rip-mode-key="${modeKey}"]`);
      let curDeg = Number(svg.getAttribute('aria-valuenow')) || 0;
      let dragging = false;
      const calcDeg = (e) => {
        const rect = svg.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        let deg = Math.round(Math.atan2(e.clientY - cy, e.clientX - cx) * 180 / Math.PI + 90);
        if (deg > 180) deg -= 360;
        if (deg < -180) deg += 360;
        const nearest15 = Math.round(deg / 15) * 15;
        if (Math.abs(deg - nearest15) <= 5) {
          deg = nearest15;
          if (deg > 180) deg = 180;
          if (deg < -180) deg = -180;
        }
        return deg;
      };
      const applyVisual = (deg) => {
        curDeg = deg;
        const rad = (deg - 90) * Math.PI / 180;
        const kx = (44 + 28 * Math.cos(rad)).toFixed(1);
        const ky = (44 + 28 * Math.sin(rad)).toFixed(1);
        if (hand) { hand.setAttribute('x2', kx); hand.setAttribute('y2', ky); }
        if (knob) { knob.setAttribute('cx', kx); knob.setAttribute('cy', ky); }
        if (arc) {
          if (deg === 0) {
            arc.setAttribute('d', '');
          } else {
            const ad = deg === 180 ? 179.9 : (deg === -180 ? -179.9 : deg);
            const ar = (ad - 90) * Math.PI / 180;
            const ax = (44 + 34 * Math.cos(ar)).toFixed(1);
            const ay = (44 + 34 * Math.sin(ar)).toFixed(1);
            arc.setAttribute('d', `M 44 10 A 34 34 0 0 ${deg > 0 ? 1 : 0} ${ax} ${ay}`);
          }
        }
        svg.setAttribute('aria-valuenow', String(deg));
        if (inputEl) inputEl.value = String(deg);
      };
      svg.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        dragging = true;
        try { svg.setPointerCapture(e.pointerId); } catch (_) {}
        applyVisual(calcDeg(e));
      });
      svg.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        applyVisual(calcDeg(e));
      });
      const finish = (e) => {
        if (!dragging) return;
        dragging = false;
        try { svg.releasePointerCapture(e.pointerId); } catch (_) {}
        this.updateTrackballProfileField(id, side, modeKey, { rotationDegrees: curDeg });
      };
      svg.addEventListener('pointerup', finish);
      svg.addEventListener('pointercancel', finish);
    });
    qAll('[data-numpad-key]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.applyRipNumpadKey(btn.dataset.numpadKey);
      });
    });
    qAll('[data-rip-mode]').forEach((el) => {
      el.addEventListener('click', () => {
        const [idStr, side, mode] = el.dataset.ripMode.split(':');
        this.switchDefaultBallMode(Number(idStr), side, mode);
      });
    });
    qAll('[data-rip-swap]').forEach((el) => {
      el.addEventListener('change', (e) => {
        this.updateTrackballProfileField(Number(el.dataset.ripSwap), el.dataset.ripSide, el.dataset.ripModeKey, { xySwap: e.target.checked });
      });
    });
    qAll('[data-rip-invx]').forEach((el) => {
      el.addEventListener('change', (e) => {
        this.updateTrackballProfileField(Number(el.dataset.ripInvx), el.dataset.ripSide, el.dataset.ripModeKey, { xInvert: e.target.checked });
      });
    });
    qAll('[data-rip-invy]').forEach((el) => {
      el.addEventListener('change', (e) => {
        this.updateTrackballProfileField(Number(el.dataset.ripInvy), el.dataset.ripSide, el.dataset.ripModeKey, { yInvert: e.target.checked });
      });
    });
    qAll('[data-rip-snap-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [idStr, side, modeKey, snapStr] = btn.dataset.ripSnapBtn.split(':');
        this.updateTrackballProfileField(Number(idStr), side, modeKey, { axisSnapMode: Number(snapStr) || 0 });
      });
    });
    qAll('[data-rip-inertia]').forEach((el) => {
      el.addEventListener('change', (e) => {
        this.updateTrackballProfileField(Number(el.dataset.ripInertia), el.dataset.ripSide, el.dataset.ripModeKey, { inertiaEnabled: e.target.checked });
      });
    });
    qAll('[data-rip-inertia-decay]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const id = Number(el.dataset.ripInertiaDecay);
        const val = Math.max(1, Math.min(99, Math.round(Number(e.target.value) || 8)));
        const rangeEl = this.root.querySelector(`[data-rip-inertia-decay-range="${id}"]`);
        if (rangeEl) rangeEl.value = String(val);
        this.updateRipField(id, { setInertiaDecay: { id, decayPercent: val, writeMode: RIP_WRITE_MODE.MEMORY } }, { inertiaDecayPercent: val });
      });
    });
    qAll('[data-rip-inertia-decay-range]').forEach((el) => {
      const id = Number(el.dataset.ripInertiaDecayRange);
      el.addEventListener('input', (e) => {
        const val = Math.max(1, Math.min(99, Math.round(Number(e.target.value) || 8)));
        const numEl = this.root.querySelector(`[data-rip-inertia-decay="${id}"]`);
        if (numEl) numEl.value = String(val);
      });
      el.addEventListener('change', (e) => {
        const val = Math.max(1, Math.min(99, Math.round(Number(e.target.value) || 8)));
        this.updateRipField(id, { setInertiaDecay: { id, decayPercent: val, writeMode: RIP_WRITE_MODE.MEMORY } }, { inertiaDecayPercent: val });
      });
    });
    qAll('[data-rip-accel-reset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.updateAccelCurve(btn.dataset.ripAccelReset, [0, 0, 0]);
      });
    });
    qAll('[data-rip-accel-graph]').forEach((svg) => {
      if (svg.dataset.disabled === '1') return;
      const side = svg.dataset.ripAccelGraph;
      const area = svg.querySelector('.accel-area');
      const line = svg.querySelector('.accel-line');
      const handles = [0, 1, 2].map((i) => svg.querySelector(`[data-accel-pt="${i}"]`));
      const halos = [0, 1, 2].map((i) => svg.querySelector(`[data-accel-halo="${i}"]`));
      const hits = [0, 1, 2].map((i) => svg.querySelector(`[data-accel-hit="${i}"]`));
      const ptValLbls = [0, 1, 2].map((i) => svg.querySelector(`[data-accel-val-lbl="${i}"]`));
      const ptXs = [116, 206, 296];
      const valEl = this.root.querySelector(`[data-rip-accel-val="${side}"]`);
      const curPts = (svg.dataset.accelPts || '0,0,0').split(',').map((v) => Math.max(0, Math.min(100, Number(v) || 0)));
      while (curPts.length < 3) curPts.push(0);
      let activeIdx = -1;
      const getSvgCoords = (e) => {
        const ctm = svg.getScreenCTM && svg.getScreenCTM();
        if (ctm) {
          const pt = svg.createSVGPoint();
          pt.x = e.clientX;
          pt.y = e.clientY;
          const loc = pt.matrixTransform(ctm.inverse());
          return { x: loc.x, y: loc.y };
        }
        const rect = svg.getBoundingClientRect();
        return {
          x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * 320,
          y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * 132
        };
      };
      const calcVal = (svgY) => Math.max(0, Math.min(100, Math.round(((104 - svgY) / 84) * 100)));
      const applyVisual = () => {
        const ys = curPts.map((v) => (104 - (v / 100) * 84).toFixed(1));
        if (area) area.setAttribute('d', `M 36 104 L 54 104 L 116 ${ys[0]} L 206 ${ys[1]} L 296 ${ys[2]} L 296 104 Z`);
        if (line) line.setAttribute('points', `36,104 54,104 116,${ys[0]} 206,${ys[1]} 296,${ys[2]}`);
        handles.forEach((h, i) => {
          if (h) {
            h.setAttribute('cy', ys[i]);
            h.classList.toggle('is-active', i === activeIdx);
          }
          if (halos[i]) {
            halos[i].setAttribute('cy', ys[i]);
            halos[i].classList.toggle('is-active', i === activeIdx);
          }
          if (hits[i]) {
            hits[i].setAttribute('cy', ys[i]);
          }
          if (ptValLbls[i]) {
            ptValLbls[i].setAttribute('y', (Number(ys[i]) - 11).toFixed(1));
            ptValLbls[i].textContent = `${(1 + curPts[i] * 0.02).toFixed(1)}x`;
          }
        });
        svg.dataset.accelPts = curPts.join(',');
        if (valEl) {
          const anyOn = curPts[0] > 0 || curPts[1] > 0 || curPts[2] > 0;
          valEl.textContent = anyOn
            ? curPts.map((v) => `${(1 + v * 0.02).toFixed(1)}x`).join(' · ')
            : L('無効 (1.0x)', 'Off (1.0x)');
        }
      };
      svg.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const pt = getSvgCoords(e);
        const hitAttr = e.target?.dataset?.accelHit ?? e.target?.dataset?.accelPt;
        if (hitAttr !== undefined) {
          activeIdx = Number(hitAttr);
        } else {
          let best = 0;
          let bestDist = Infinity;
          ptXs.forEach((hx, i) => {
            const d = Math.abs(pt.x - hx);
            if (d < bestDist) { bestDist = d; best = i; }
          });
          activeIdx = best;
        }
        try { svg.setPointerCapture(e.pointerId); } catch (_) {}
        curPts[activeIdx] = calcVal(pt.y);
        applyVisual();
      });
      svg.addEventListener('pointermove', (e) => {
        if (activeIdx < 0) return;
        curPts[activeIdx] = calcVal(getSvgCoords(e).y);
        applyVisual();
      });
      const finish = (e) => {
        if (activeIdx < 0) return;
        activeIdx = -1;
        applyVisual();
        try { svg.releasePointerCapture(e.pointerId); } catch (_) {}
        this.updateAccelCurve(side, curPts);
      };
      svg.addEventListener('pointerup', finish);
      svg.addEventListener('pointercancel', finish);
    });
    qAll('[data-rip-aml-en]').forEach((el) => {
      el.addEventListener('change', async (e) => {
        const id = Number(el.dataset.ripAmlEn);
        const side = el.dataset.ripSide || 'right';
        const enabled = e.target.checked;
        await this.updateTrackballProfileField(id, side, 'cursor', { amlEnabled: enabled });
        if (enabled) {
          const proc = (this.device.rip.processors || []).find((p) => p.id === id);
          if (proc && Number(proc.tempLayerLayer) === 0 && this.config.layers.length > 1) {
            const mouseIdx = this.config.layers.findIndex((l) => /mouse/i.test(l.name || ''));
            const targetLayer = mouseIdx > 0 ? mouseIdx : (this.config.layers.length - 1);
            await this.updateRipField(id, { setTempLayerLayer: { id, layer: targetLayer, writeMode: RIP_WRITE_MODE.MEMORY } }, { tempLayerLayer: targetLayer });
          }
        }
      });
    });
    qAll('[data-rip-aml-layer]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const id = Number(el.dataset.ripAmlLayer);
        const layer = Number(e.target.value) || 0;
        this.updateRipField(id, { setTempLayerLayer: { id, layer, writeMode: RIP_WRITE_MODE.MEMORY } }, { tempLayerLayer: layer });
      });
    });
    qAll('[data-rip-aml-act]').forEach((el) => {
      const id = Number(el.dataset.ripAmlAct);
      el.addEventListener('click', () => this.openRipNumpad(id, 'amlAct', el.value));
      el.addEventListener('focus', () => this.openRipNumpad(id, 'amlAct', el.value));
      el.addEventListener('input', (e) => {
        const cleaned = sanitizeIntInput(e.target.value, false);
        e.target.value = cleaned;
        if (this.ui.ripNumpad && this.ui.ripNumpad.procId === id && this.ui.ripNumpad.field === 'amlAct') {
          this.ui.ripNumpad.value = cleaned;
          this.ui.ripNumpad.fresh = false;
          this.syncRipNumpadDom();
        }
      });
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.commitRipNumpad(e.target.value);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          this.ui.ripNumpad = null;
          this.render();
        }
      });
    });
    qAll('[data-rip-aml-deact]').forEach((el) => {
      const id = Number(el.dataset.ripAmlDeact);
      el.addEventListener('click', () => this.openRipNumpad(id, 'amlDeact', el.value));
      el.addEventListener('focus', () => this.openRipNumpad(id, 'amlDeact', el.value));
      el.addEventListener('input', (e) => {
        const cleaned = sanitizeIntInput(e.target.value, false);
        e.target.value = cleaned;
        if (this.ui.ripNumpad && this.ui.ripNumpad.procId === id && this.ui.ripNumpad.field === 'amlDeact') {
          this.ui.ripNumpad.value = cleaned;
          this.ui.ripNumpad.fresh = false;
          this.syncRipNumpadDom();
        }
      });
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.commitRipNumpad(e.target.value);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          this.ui.ripNumpad = null;
          this.render();
        }
      });
    });
    qAll('[data-rip-dz]').forEach((el) => {
      const side = el.dataset.ripDz;
      el.addEventListener('input', (e) => {
        const v = Number(e.target.value) || 0;
        const valEl = this.root.querySelector(`[data-rip-dz-val="${side}"]`);
        if (valEl) valEl.textContent = v > 0 ? `${v} ${L('カウント', 'cnt')}` : L('0 (無効)', '0 (off)');
      });
      el.addEventListener('change', (e) => {
        this.updateDeadzone(side, e.target.value);
      });
    });

    qAll('[data-tb-default-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [side, mode] = btn.dataset.tbDefaultMode.split(':');
        this.commitChange((c) => { c.trackballs[side].defaultMode = mode; });
      });
    });

    qAll('[data-tb-layer-mode]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const side = el.dataset.tbLayerMode;
        const mode = e.target.value;
        const layerIdx = this.ui.activeLayer;
        this.setTrackballLayerOverride(side, layerIdx, mode);
      });
    });

    qAll('[data-tb-layer-mul]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const side = el.dataset.tbLayerMul;
        const layerIdx = this.ui.activeLayer;
        this.commitChange((c) => {
          const ov = c.trackballs[side].layerOverrides[layerIdx];
          if (ov) ov.scaleMul = Math.max(0, Number(e.target.value) || 0);
        });
      });
    });

    qAll('[data-tb-layer-div]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const side = el.dataset.tbLayerDiv;
        const layerIdx = this.ui.activeLayer;
        this.commitChange((c) => {
          const ov = c.trackballs[side].layerOverrides[layerIdx];
          if (ov) ov.scaleDiv = Math.max(1, Number(e.target.value) || 1);
        });
      });
    });

    qAll('[data-tb-automouse-toggle]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const side = el.dataset.tbAutomouseToggle;
        this.commitChange((c) => { c.trackballs[side].autoMouse.enabled = e.target.checked; });
      });
    });
    qAll('[data-tb-automouse-layer]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const side = el.dataset.tbAutomouseLayer;
        this.commitChange((c) => { c.trackballs[side].autoMouse.layer = Number(e.target.value); });
      });
    });
    qAll('[data-tb-automouse-timeout]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const side = el.dataset.tbAutomouseTimeout;
        this.commitChange((c) => { c.trackballs[side].autoMouse.timeoutMs = Math.max(100, Number(e.target.value) || 800); });
      });
    });

    qAll('[data-toggle-excluded]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [side, posStr] = btn.dataset.toggleExcluded.split(':');
        const pos = Number(posStr);
        this.commitChange((c) => {
          const arr = c.trackballs[side].autoMouse.excludedPositions || [];
          const idx = arr.indexOf(pos);
          if (idx === -1) arr.push(pos);
          else arr.splice(idx, 1);
          c.trackballs[side].autoMouse.excludedPositions = arr;
        });
      });
    });

    q('[data-smooth-scroll]')?.addEventListener('change', (e) => {
      this.commitChange((c) => { c.trackballs.smoothScrolling = e.target.checked; });
    });

    qAll('[data-matrix-mode]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const [side, idxStr] = el.dataset.matrixMode.split(':');
        this.setTrackballLayerOverride(side, Number(idxStr), e.target.value);
      });
    });
    qAll('[data-matrix-mul]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const [side, idxStr] = el.dataset.matrixMul.split(':');
        this.commitChange((c) => {
          const ov = c.trackballs[side].layerOverrides[Number(idxStr)];
          if (ov) ov.scaleMul = Math.max(0, Number(e.target.value) || 0);
        });
      });
    });
    qAll('[data-matrix-div]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const [side, idxStr] = el.dataset.matrixDiv.split(':');
        this.commitChange((c) => {
          const ov = c.trackballs[side].layerOverrides[Number(idxStr)];
          if (ov) ov.scaleDiv = Math.max(1, Number(e.target.value) || 1);
        });
      });
    });

    q('[data-sim-layer]')?.addEventListener('change', (e) => {
      this.ui.activeLayer = Number(e.target.value);
      this.render();
    });

    // Combos & Macros
    qAll('[data-select-combo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ui.editingComboId = btn.dataset.selectCombo;
        this.render();
      });
    });
    q('[data-action="add-combo"]')?.addEventListener('click', () => {
      const id = `combo_${Date.now()}`;
      this.commitChange((c) => {
        c.combos.push({
          id,
          name: `combo_${c.combos.length + 1}`,
          positions: [0, 1],
          binding: { type: 'kp', key: 'ESC' },
          timeoutMs: 50,
          layers: []
        });
      });
      this.ui.editingComboId = id;
      this.render();
    });
    q('[data-action="del-combo"]')?.addEventListener('click', () => {
      const id = this.ui.editingComboId;
      this.commitChange((c) => {
        c.combos = c.combos.filter((x) => x.id !== id);
      });
      this.ui.editingComboId = this.config.combos?.[0]?.id || null;
      this.render();
    });
    qAll('[data-combo-pos]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pos = Number(btn.dataset.comboPos);
        this.commitChange((c) => {
          const combo = c.combos.find((x) => x.id === this.ui.editingComboId);
          if (!combo) return;
          const idx = combo.positions.indexOf(pos);
          if (idx === -1) {
            if (combo.positions.length < 4) combo.positions.push(pos);
          } else if (combo.positions.length > 2) {
            combo.positions.splice(idx, 1);
          }
          combo.positions.sort((a, b) => a - b);
        });
      });
    });
    qAll('[data-combo-prop]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const prop = el.dataset.comboProp;
        this.commitChange((c) => {
          const combo = c.combos.find((x) => x.id === this.ui.editingComboId);
          if (!combo) return;
          if (prop === 'timeoutMs' || prop === 'requirePriorIdleMs') {
            combo[prop] = Number(e.target.value);
          } else {
            combo[prop] = e.target.value;
          }
        });
      });
    });
    q('[data-combo-enabled]')?.addEventListener('change', (e) => {
      const enabled = e.target.checked;
      this.commitChange((c) => {
        const combo = c.combos.find((x) => x.id === this.ui.editingComboId);
        if (combo) combo.enabled = enabled;
      });
      const activeCombo = this.getActiveCombo();
      if (this.device.connected && this.device.rtCombos.supported && activeCombo?.rtIndex !== undefined) {
        this.saveRtComboToDevice(activeCombo);
      }
    });
    q('[data-combo-slow-release]')?.addEventListener('change', (e) => {
      const slow = e.target.checked;
      this.commitChange((c) => {
        const combo = c.combos.find((x) => x.id === this.ui.editingComboId);
        if (combo) combo.slowRelease = slow;
      });
    });
    qAll('[data-toggle-combo-enabled]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleRtComboEnabled(btn.dataset.toggleComboEnabled);
      });
    });
    qAll('[data-action="rt-save-combo"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const activeCombo = this.getActiveCombo();
        if (activeCombo) this.saveRtComboToDevice(activeCombo);
      });
    });
    qAll('[data-action="rt-enable-save-combo"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const activeCombo = this.getActiveCombo();
        if (!activeCombo) return;
        activeCombo.enabled = true;
        this.saveRtComboToDevice(activeCombo);
      });
    });
    q('[data-action="rt-reset-combo"]')?.addEventListener('click', () => {
      const activeCombo = this.getActiveCombo();
      if (activeCombo) this.resetRtComboOnDevice(activeCombo);
    });
    qAll('[data-action="import-pyuron-repo"]').forEach((btn) => {
      btn.addEventListener('click', () => this.importFromPyuronRepo());
    });
    qAll('[data-action="sync-combos-repo"]').forEach((btn) => {
      btn.addEventListener('click', () => this.syncCombosToPyuronRepo());
    });
    qAll('[data-combo-layer-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lIdx = Number(btn.dataset.comboLayerToggle);
        this.commitChange((c) => {
          const combo = c.combos.find((x) => x.id === this.ui.editingComboId);
          if (!combo) return;
          if (!Array.isArray(combo.layers)) combo.layers = [];
          const i = combo.layers.indexOf(lIdx);
          if (i === -1) combo.layers.push(lIdx);
          else combo.layers.splice(i, 1);
          combo.layers.sort((a, b) => a - b);
        });
      });
    });

    qAll('[data-select-ht-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.device.rtHoldTap.activeSlot = Number(btn.dataset.selectHtSlot) || 0;
        this.render();
      });
    });
    q('[data-action="rt-reset-holdtap"]')?.addEventListener('click', () => {
      this.resetRtHoldTapOnDevice(this.device.rtHoldTap.activeSlot);
    });

    qAll('[data-beh-prop]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const prop = el.dataset.behProp;
        const val = prop === 'flavor' ? e.target.value : Number(e.target.value);
        if (this.device.connected && this.device.rtHoldTap.supported && this.device.rtHoldTap.slots.length > 0) {
          const target = this.device.rtHoldTap.slots.find((s) => s.slot === this.device.rtHoldTap.activeSlot) || this.device.rtHoldTap.slots[0];
          if (target) {
            if (prop === 'flavor') target.flavor = flavorNameToIndex(val);
            else target[prop] = val;
            this.scheduleHoldTapAutoSave(target.slot);
          }
        }
        this.commitChange((c) => {
          c.behaviorSettings[prop] = val;
        });
      });
    });

    // Macros
    const applyMacroText = (mode) => {
      const textarea = q('[data-macro-text-input]');
      const raw = textarea ? textarea.value : '';
      if (!raw) {
        this.showToast(L('変換するテキストを入力してください', 'Enter text to convert'));
        return;
      }
      const osLayout = this.config.meta?.osLayout || 'jis';
      const { steps, skipped } = textToMacroSteps(raw, osLayout);
      if (steps.length === 0) {
        this.showToast(L('変換できる半角英数・記号がありません（日本語の全角文字は直接送信できません）', 'No convertible ASCII characters found'));
        return;
      }
      this.commitChange((c) => {
        const m = c.macros.find((x) => x.id === this.ui.editingMacroId);
        if (!m) return;
        m.steps = mode === 'replace' ? steps : [...(m.steps || []), ...steps];
      });
      this.ui.editingMacroStepIdx = null;
      this.render();
      if (skipped.length > 0) {
        this.showToast(L(`${steps.length} ステップに変換しました（全角など ${skipped.length} 文字はスキップ）`, `Converted ${steps.length} steps (${skipped.length} unsupported chars skipped)`));
      } else {
        this.showToast(L(`${steps.length} ステップに変換しました`, `Converted ${steps.length} steps`));
      }
    };
    q('[data-macro-text-input]')?.addEventListener('input', (e) => {
      const cntEl = q('[data-macro-text-count]');
      if (cntEl) cntEl.textContent = `${e.target.value.length} ${L('文字', 'chars')}`;
    });
    q('[data-action="macro-text-append"]')?.addEventListener('click', () => applyMacroText('append'));
    q('[data-action="macro-text-replace"]')?.addEventListener('click', () => applyMacroText('replace'));
    q('[data-action="rt-save-macro"]')?.addEventListener('click', () => {
      const activeMacro = this.getActiveMacro();
      if (activeMacro) this.saveRtMacroToDevice(activeMacro);
    });
    q('[data-action="clear-macro-steps"]')?.addEventListener('click', () => {
      this.commitChange((c) => {
        const m = c.macros.find((x) => x.id === this.ui.editingMacroId);
        if (m) m.steps = [];
      });
      this.ui.editingMacroStepIdx = null;
      this.render();
    });
    qAll('[data-select-macro]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ui.editingMacroId = btn.dataset.selectMacro;
        this.ui.editingMacroStepIdx = null;
        this.render();
      });
    });
    q('[data-action="add-macro"]')?.addEventListener('click', () => {
      const id = `macro_${Date.now()}`;
      this.commitChange((c) => {
        c.macros.push({ id, name: `macro_${c.macros.length + 1}`, steps: [{ action: 'tap', key: 'SPACE' }] });
      });
      this.ui.editingMacroId = id;
      this.ui.editingMacroStepIdx = 0;
      this.render();
    });
    q('[data-action="del-macro"]')?.addEventListener('click', () => {
      const id = this.ui.editingMacroId;
      this.commitChange((c) => { c.macros = c.macros.filter((m) => m.id !== id); });
      this.ui.editingMacroId = this.config.macros?.[0]?.id || null;
      this.ui.editingMacroStepIdx = null;
      this.render();
    });
    q('[data-macro-name]')?.addEventListener('change', (e) => {
      this.commitChange((c) => {
        const m = c.macros.find((x) => x.id === this.ui.editingMacroId);
        if (m) m.name = e.target.value.trim().replace(/[^a-zA-Z0-9_]/g, '_') || 'macro_0';
      });
    });
    q('[data-action="add-macro-step"]')?.addEventListener('click', () => {
      let nextIdx = 0;
      this.commitChange((c) => {
        const m = c.macros.find((x) => x.id === this.ui.editingMacroId);
        if (m) {
          m.steps.push({ action: 'tap', key: 'SPACE' });
          nextIdx = m.steps.length - 1;
        }
      });
      this.ui.editingMacroStepIdx = nextIdx;
      this.render();
    });
    qAll('[data-select-macro-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.selectMacroStep);
        this.ui.editingMacroStepIdx = this.ui.editingMacroStepIdx === idx ? null : idx;
        this.render();
      });
    });
    q('[data-action="close-macro-picker"]')?.addEventListener('click', () => {
      this.ui.editingMacroStepIdx = null;
      this.render();
    });
    qAll('[data-macro-step-action]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const idx = Number(el.dataset.macroStepAction);
        this.commitChange((c) => {
          const m = c.macros.find((x) => x.id === this.ui.editingMacroId);
          if (m) m.steps[idx] = e.target.value === 'wait' ? { action: 'wait', ms: 20 } : { action: e.target.value, key: 'SPACE' };
        });
        if (e.target.value === 'wait' && this.ui.editingMacroStepIdx === idx) {
          this.ui.editingMacroStepIdx = null;
          this.render();
        }
      });
    });
    qAll('[data-macro-step-ms]').forEach((el) => {
      el.addEventListener('change', (e) => {
        const idx = Number(el.dataset.macroStepMs);
        this.commitChange((c) => {
          const m = c.macros.find((x) => x.id === this.ui.editingMacroId);
          if (m) m.steps[idx].ms = Number(e.target.value) || 20;
        });
      });
    });
    qAll('[data-macro-del-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.macroDelStep);
        this.commitChange((c) => {
          const m = c.macros.find((x) => x.id === this.ui.editingMacroId);
          if (m) m.steps.splice(idx, 1);
        });
        if (this.ui.editingMacroStepIdx === idx) this.ui.editingMacroStepIdx = null;
        this.render();
      });
    });

    // Export
    qAll('[data-export-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ui.exportView = btn.dataset.exportView;
        this.render();
      });
    });
    q('[data-include-tb]')?.addEventListener('change', (e) => {
      this.ui.includeTrackballsInKeymap = e.target.checked;
      this.render();
    });
    q('[data-action="copy-code"]')?.addEventListener('click', () => {
      const code = this.ui.exportView === 'keymap'
        ? generateZmkKeymap(this.config, { includeTrackballs: this.ui.includeTrackballsInKeymap })
        : generateZmkConf(this.config);
      this.copyText(code);
    });
    q('[data-action="export-keymap"]')?.addEventListener('click', () => {
      const kbName = this.config.meta?.keyboardName || 'dual_trackball_40';
      this.downloadFile(`${kbName}.keymap`, generateZmkKeymap(this.config, { includeTrackballs: this.ui.includeTrackballsInKeymap }));
      this.showToast(L(`${kbName}.keymap をエクスポートしました`, `Exported ${kbName}.keymap`));
    });
    q('[data-action="download-active"]')?.addEventListener('click', () => {
      const kbName = this.config.meta?.keyboardName || 'dual_trackball_40';
      if (this.ui.exportView === 'keymap') {
        this.downloadFile(`${kbName}.keymap`, generateZmkKeymap(this.config, { includeTrackballs: this.ui.includeTrackballsInKeymap }));
      } else {
        this.downloadFile(`${kbName}.conf`, generateZmkConf(this.config));
      }
    });
    q('[data-action="download-json"]')?.addEventListener('click', () => {
      const kbName = this.config.meta?.keyboardName || 'dual_trackball_40';
      this.downloadFile(`${kbName}.json`, JSON.stringify(this.config, null, 2));
    });

    // Device connection & save handlers
    qAll('[data-action="open-connect"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.device.connectModalOpen = true;
        this.device.connectError = '';
        this.render();
        this.refreshWinBleDevices();
      });
    });
    q('[data-action="close-connect"]')?.addEventListener('click', () => {
      this.device.connectModalOpen = false;
      this.render();
    });
    q('[data-action="refresh-winble"]')?.addEventListener('click', () => this.refreshWinBleDevices());
    qAll('[data-connect-winble]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.connectDevice('winble', {
          deviceId: btn.dataset.connectWinble,
          deviceName: btn.dataset.connectWinbleName
        });
      });
    });
    q('[data-action="connect-serial"]')?.addEventListener('click', () => this.connectDevice('serial'));
    q('[data-action="connect-ble"]')?.addEventListener('click', () => this.connectDevice('ble'));
    q('[data-action="connect-ble-all"]')?.addEventListener('click', () => this.connectDevice('ble', { acceptAll: true }));
    q('[data-action="disconnect-device"]')?.addEventListener('click', () => this.disconnectDevice());
    q('[data-action="reload-device"]')?.addEventListener('click', () => this.reloadFromDevice());
    q('[data-action="save-device"]')?.addEventListener('click', () => this.saveToDevice());
    q('[data-action="discard-device"]')?.addEventListener('click', () => this.discardDeviceChanges());
    q('[data-action="toggle-diff-list"]')?.addEventListener('click', () => {
      this.device.showDiffList = !this.device.showDiffList;
      this.render();
    });
    q('[data-action="check-unlock"]')?.addEventListener('click', async () => {
      if (!this.device.client) return;
      try {
        this.device.lockState = await this.device.client.getLockState();
        if (this.device.lockState === LOCK_STATE.UNLOCKED) {
          await this.loadFromDevice();
        } else {
          this.showToast(L('まだロックされています。キーボードの &studio_unlock を押してください', 'Still locked. Press &studio_unlock on the keyboard.'));
          this.render();
        }
      } catch (err) {
        this.showToast(err?.message || L('確認に失敗しました', 'Check failed'));
      }
    });

    // Import Modal
    q('[data-action="open-import"]')?.addEventListener('click', () => {
      this.ui.importModalOpen = true;
      this.ui.importError = '';
      this.render();
    });
    qAll('[data-action="close-import"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ui.importModalOpen = false;
        this.render();
      });
    });
    q('[data-modal-backdrop]')?.addEventListener('click', (e) => {
      if (e.target.hasAttribute('data-modal-backdrop')) {
        this.ui.importModalOpen = false;
        this.device.connectModalOpen = false;
        this.render();
      }
    });
    q('[data-import-file]')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      this.ui.importText = await file.text();
      this.render();
    });
    q('[data-import-textarea]')?.addEventListener('input', (e) => {
      this.ui.importText = e.target.value;
    });
    q('[data-action="run-import"]')?.addEventListener('click', () => {
      const text = (this.ui.importText || '').trim();
      if (!text) {
        this.ui.importError = L('インポートする内容を入力または選択してください。', 'Enter or choose something to import.');
        this.render();
        return;
      }
      try {
        if (text.startsWith('{')) {
          const parsed = JSON.parse(text);
          if (!Array.isArray(parsed.layers) || !parsed.trackballs) {
            throw new Error(L('無効なJSONプロジェクト形式です。', 'Invalid JSON project format.'));
          }
          this.commitChange(() => { this.config = parsed; });
          this.savedBaseline = clone(this.config);
          this.sources.dts = 'file';
          this.sources.dtsLabel = L('インポート (.json)', 'Import (.json)');
          this.ui.importModalOpen = false;
          this.ui.activeLayer = 0;
          this.showToast(L('JSONプロジェクトを読み込みました', 'JSON project loaded'));
        } else {
          this.applyParsedKeymapFromFile(text, '', L('インポート (.keymap)', 'Import (.keymap)'), false);
          this.ui.importModalOpen = false;
        }
      } catch (err) {
        this.ui.importError = err.message || L('パースに失敗しました。', 'Failed to parse.');
        this.render();
      }
    });
  }

  setTrackballLayerOverride(side, layerIdx, mode) {
    this.commitChange((c) => {
      const ball = c.trackballs[side];
      if (!ball.layerOverrides) ball.layerOverrides = {};
      if (mode === 'inherit') {
        delete ball.layerOverrides[layerIdx];
      } else {
        ball.layerOverrides[layerIdx] = {
          mode,
          scaleMul: defaultMulForMode(ball, mode),
          scaleDiv: defaultDivForMode(ball, mode)
        };
      }
    });
  }
}

if (typeof document !== 'undefined') {
  const root = document.getElementById('app');
  if (root) {
    new StudioApp(root);
  }
}
