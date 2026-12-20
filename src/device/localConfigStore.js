/**
 * Local Config File Sync (File System Access API) & Full Config Diff Engine
 * Tracks changes across Trackballs, Combos, Macros, Hold-Tap, and Keymap,
 * and allows 1-click loading & overwriting of local .keymap / .conf files.
 */

import { L } from '../i18n.js';
import { formatBindingZmk } from '../keymap/keycodes.js';

export function hasFileSystemAccess() {
  return typeof window !== 'undefined' && typeof window.showOpenFilePicker === 'function';
}

export function computeConfigSectionDiff(current, baseline) {
  const result = {
    trackballChanges: [],
    comboChanges: [],
    macroChanges: [],
    behaviorChanges: [],
    totalNonKeymapChanges: 0
  };
  if (!current || !baseline) return result;

  // 1. Trackballs
  const curTb = current.trackballs || {};
  const baseTb = baseline.trackballs || {};
  if (Boolean(curTb.smoothScrolling) !== Boolean(baseTb.smoothScrolling)) {
    result.trackballChanges.push(`スムーズスクロール: ${baseTb.smoothScrolling ? 'ON' : 'OFF'} → ${curTb.smoothScrolling ? 'ON' : 'OFF'}`);
  }
  for (const side of ['left', 'right']) {
    const label = side === 'left' ? '左ボール' : '右ボール';
    const c = curTb[side] || {};
    const b = baseTb[side] || {};
    const checks = [
      ['enabled', '有効状態'],
      ['listenerNode', 'ノード名'],
      ['sensorDriver', 'センサー'],
      ['cpi', 'CPI'],
      ['rotationDegrees', '回転角度'],
      ['defaultMode', '基本モード'],
      ['cursorScaleMul', 'カーソル倍率(Mul)'],
      ['cursorScaleDiv', 'カーソル倍率(Div)'],
      ['scrollScaleMul', 'スクロール倍率(Mul)'],
      ['scrollScaleDiv', 'スクロール倍率(Div)'],
      ['swapXY', 'X/Y入替'],
      ['invertX', 'X反転'],
      ['invertY', 'Y反転'],
      ['scrollInvertY', 'ナチュラルスクロール']
    ];
    for (const [k, name] of checks) {
      if (c[k] !== b[k]) {
        result.trackballChanges.push(`${label} ${name}: ${b[k]} → ${c[k]}`);
      }
    }
    if (JSON.stringify(c.autoMouse || {}) !== JSON.stringify(b.autoMouse || {})) {
      result.trackballChanges.push(`${label} オートマウス設定を変更`);
    }
    if (JSON.stringify(c.layerOverrides || {}) !== JSON.stringify(b.layerOverrides || {})) {
      result.trackballChanges.push(`${label} レイヤー別動作オーバーライドを変更`);
    }
  }

  // 2. Combos
  const curCombos = current.combos || [];
  const baseCombos = baseline.combos || [];
  const baseComboMap = new Map(baseCombos.map((c) => [c.id, c]));
  const curComboMap = new Map(curCombos.map((c) => [c.id, c]));

  for (const c of curCombos) {
    const b = baseComboMap.get(c.id);
    if (!b) {
      result.comboChanges.push(`コンボ追加: ${c.name} (${formatBindingZmk(c.binding)})`);
    } else if (
      c.name !== b.name ||
      c.timeoutMs !== b.timeoutMs ||
      JSON.stringify(c.positions) !== JSON.stringify(b.positions) ||
      JSON.stringify(c.layers) !== JSON.stringify(b.layers) ||
      formatBindingZmk(c.binding) !== formatBindingZmk(b.binding)
    ) {
      result.comboChanges.push(`コンボ変更: ${c.name} (${formatBindingZmk(b.binding)} → ${formatBindingZmk(c.binding)})`);
    }
  }
  for (const b of baseCombos) {
    if (!curComboMap.has(b.id)) {
      result.comboChanges.push(`コンボ削除: ${b.name}`);
    }
  }

  // 3. Macros
  const curMacros = current.macros || [];
  const baseMacros = baseline.macros || [];
  const baseMacroMap = new Map(baseMacros.map((m) => [m.id, m]));
  const curMacroMap = new Map(curMacros.map((m) => [m.id, m]));
  for (const m of curMacros) {
    const b = baseMacroMap.get(m.id);
    if (!b) {
      result.macroChanges.push(`マクロ追加: &${m.name}`);
    } else if (m.name !== b.name || JSON.stringify(m.steps) !== JSON.stringify(b.steps)) {
      result.macroChanges.push(`マクロ変更: &${m.name}`);
    }
  }
  for (const b of baseMacros) {
    if (!curMacroMap.has(b.id)) {
      result.macroChanges.push(`マクロ削除: &${b.name}`);
    }
  }

  // 4. Behavior settings (&mt / &lt)
  const cb = current.behaviorSettings || {};
  const bb = baseline.behaviorSettings || {};
  for (const [k, name] of [
    ['tappingTermMs', 'Tapping Term'],
    ['quickTapMs', 'Quick Tap'],
    ['flavor', 'Flavor'],
    ['requirePriorIdleMs', 'Prior Idle']
  ]) {
    if (cb[k] !== bb[k]) {
      result.behaviorChanges.push(`Hold-Tap ${name}: ${bb[k]} → ${cb[k]}`);
    }
  }

  result.totalNonKeymapChanges =
    result.trackballChanges.length +
    result.comboChanges.length +
    result.macroChanges.length +
    result.behaviorChanges.length;

  return result;
}

export class LocalConfigFileStore {
  constructor() {
    this.keymapHandle = null;
    this.confHandle = null;
    this.dirHandle = null;
    this.keymapFilename = '';
    this.confFilename = '';
  }

  isLinked() {
    return Boolean(this.keymapHandle);
  }

  getSummary() {
    if (!this.keymapHandle) return '';
    return this.confFilename
      ? `${this.keymapFilename} + ${this.confFilename}`
      : this.keymapFilename;
  }

  async openKeymapFile() {
    if (!hasFileSystemAccess()) {
      throw new Error(L('このブラウザはローカルファイル直接連携に非対応です（Chrome / Edge 推奨）。インポート機能をご利用ください。', 'This browser cannot open local files directly (use Chrome / Edge). Use Import instead.'));
    }
    const [handle] = await window.showOpenFilePicker({
      multiple: false,
      types: [
        {
          description: 'ZMK Keymap / Config',
          accept: { 'text/plain': ['.keymap', '.dtsi', '.conf'] }
        }
      ]
    });
    const file = await handle.getFile();
    const text = await file.text();
    if (file.name.endsWith('.conf')) {
      this.confHandle = handle;
      this.confFilename = file.name;
      return { kind: 'conf', filename: file.name, text };
    }
    this.keymapHandle = handle;
    this.keymapFilename = file.name;
    return { kind: 'keymap', filename: file.name, text };
  }

  async openConfigDirectory() {
    if (typeof window === 'undefined' || typeof window.showDirectoryPicker !== 'function') {
      throw new Error(L('このブラウザはフォルダ直接連携に非対応です（Chrome / Edge 推奨）。', 'This browser cannot open folders directly (use Chrome / Edge).'));
    }
    const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
    this.dirHandle = dirHandle;
    let keymapHandle = null;
    let confHandle = null;
    let keymapText = '';
    let confText = '';

    for await (const entry of dirHandle.values()) {
      if (entry.kind !== 'file') continue;
      if (!keymapHandle && entry.name.endsWith('.keymap')) {
        keymapHandle = entry;
      } else if (!confHandle && entry.name.endsWith('.conf') && !entry.name.startsWith('west')) {
        confHandle = entry;
      }
    }

    if (!keymapHandle) {
      throw new Error(L('選択したフォルダ内に .keymap ファイルが見つかりませんでした（config フォルダを選択してください）。', 'No .keymap file was found in the selected folder (choose your config folder).'));
    }

    this.keymapHandle = keymapHandle;
    this.keymapFilename = keymapHandle.name;
    keymapText = await (await keymapHandle.getFile()).text();

    if (confHandle) {
      this.confHandle = confHandle;
      this.confFilename = confHandle.name;
      confText = await (await confHandle.getFile()).text();
    } else {
      this.confHandle = null;
      this.confFilename = '';
    }

    return {
      keymapFilename: this.keymapFilename,
      confFilename: this.confFilename,
      keymapText,
      confText
    };
  }

  async saveToLinkedFiles(keymapText, confText, suggestedBaseName = 'dual_trackball_40') {
    if (!this.keymapHandle) {
      if (typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
        this.keymapHandle = await window.showSaveFilePicker({
          suggestedName: `${suggestedBaseName}.keymap`,
          types: [{ description: 'ZMK Keymap', accept: { 'text/plain': ['.keymap'] } }]
        });
        this.keymapFilename = this.keymapHandle.name;
      } else {
        return { mode: 'fallback' };
      }
    }

    const kw = await this.keymapHandle.createWritable();
    await kw.write(keymapText);
    await kw.close();

    let savedConf = false;
    if (this.confHandle) {
      const cw = await this.confHandle.createWritable();
      await cw.write(confText);
      await cw.close();
      savedConf = true;
    }

    return {
      mode: 'written',
      keymapFilename: this.keymapFilename,
      confFilename: savedConf ? this.confFilename : ''
    };
  }
}
