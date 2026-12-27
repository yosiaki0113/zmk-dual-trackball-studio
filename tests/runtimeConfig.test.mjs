import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { ProtoReader, ProtoWriter } from '../src/device/zmkProto.js';
import {
  CS_WRITE_MODE,
  createDefaultTrackballModeProfile,
  decodeCustomSettingsResponse,
  decodeTrackballProfileBlob,
  encodeCustomSettingsRequest,
  encodeTrackballProfileBlob
} from '../src/device/customSettingsProto.js';
import {
  RT_COMBO_DISABLED_LAYER_MASK,
  RT_MACRO_STEP_TYPE,
  decodeRtCombosResponse,
  decodeRtHoldTapResponse,
  decodeRtMacrosResponse,
  encodeRtCombosRequest,
  encodeRtHoldTapRequest,
  encodeRtMacrosRequest,
  flavorIndexToName,
  flavorNameToIndex
} from '../src/device/runtimeConfigProto.js';
import {
  appBindingToDeviceBinding,
  buildBehaviorRoleMap,
  deviceBindingToAppBinding,
  keycodeToHidUsage
} from '../src/keymap/hidUsage.js';
import { parseZmkConf, parseZmkKeymap } from '../src/keymap/zmkParser.js';

test('zmk__combos request/response codec preserves zero layerMask oneof and packed positions', () => {
  // Set layerMask = 0 (all layers) MUST emit tag for field 5 in oneof!
  const setZeroMask = encodeRtCombosRequest({ set: { index: 5, layerMask: 0 } });
  assert.ok(setZeroMask.length >= 4, 'layerMask=0 must still be encoded on wire for nanopb oneof');

  const setSlowFalse = encodeRtCombosRequest({ set: { index: 2, slowRelease: false } });
  assert.ok(setSlowFalse.length >= 4, 'slowRelease=false must still be encoded on wire for nanopb oneof');

  // Build simulated GetResponse from firmware
  const respWriter = new ProtoWriter();
  respWriter.subMessage(2, (gw) => {
    gw.subMessage(1, (iw) => {
      iw.uint32Field(1, 5); // index = 5
      // packed key_positions = [16, 17]
      iw.subMessage(2, (pw) => {
        pw.varint(16).varint(17);
      });
      iw.subMessage(3, (bw) => {
        bw.uint32Field(1, 0, true); // untouched runtime override
      });
      iw.int32Field(4, 50);
      iw.int32Field(5, -1);
      iw.uint32Field(6, RT_COMBO_DISABLED_LAYER_MASK);
      iw.boolField(7, true);
      iw.boolField(8, true);
      iw.subMessage(9, (dbw) => {
        dbw.uint32Field(1, 9);
        dbw.uint32Field(2, 0x01);
      });
    });
  });

  const decoded = decodeRtCombosResponse(respWriter.finish());
  assert.equal(decoded.get.info.index, 5);
  assert.deepEqual(decoded.get.info.keyPositions, [16, 17]);
  assert.equal(decoded.get.info.timeoutMs, 50);
  assert.equal(decoded.get.info.requirePriorIdleMs, -1);
  assert.equal(decoded.get.info.layerMask, RT_COMBO_DISABLED_LAYER_MASK);
  assert.equal(decoded.get.info.slowRelease, true);
  assert.equal(decoded.get.info.found, true);
  assert.equal(decoded.get.info.dtBinding.behaviorId, 9);
  assert.equal(decoded.get.info.dtBinding.param1, 1);
});

test('zmk__macros request/response codec encodes and decodes multi-step chords', () => {
  const ctrlC = keycodeToHidUsage('LC(C)');
  const reqBytes = encodeRtMacrosRequest({
    setMacro: {
      slot: 3,
      steps: [
        { type: RT_MACRO_STEP_TYPE.TAP, keycode: ctrlC, waitMs: 40, tapMs: 30 }
      ]
    }
  });
  assert.ok(reqBytes.length > 6);

  const w = new ProtoWriter();
  w.subMessage(1, (gw) => {
    gw.subMessage(1, (sw) => {
      sw.uint32Field(1, RT_MACRO_STEP_TYPE.TAP, true);
      sw.uint32Field(2, ctrlC);
      sw.uint32Field(3, 40);
      sw.uint32Field(4, 30);
    });
  });
  const dec = decodeRtMacrosResponse(w.finish());
  assert.equal(dec.getMacro.steps.length, 1);
  assert.equal(dec.getMacro.steps[0].keycode, ctrlC);
  assert.equal(dec.getMacro.steps[0].waitMs, 40);
  assert.equal(dec.getMacro.steps[0].tapMs, 30);
});

test('zmk__holdtap codec and rt_macro / mt_rt / lt_rt behavior mapping work end-to-end', () => {
  const htReq = encodeRtHoldTapRequest({
    set: {
      slot: 1,
      tappingTermMs: 185,
      quickTapMs: 120,
      requirePriorIdleMs: 50,
      flavor: flavorNameToIndex('tap-preferred')
    }
  });
  assert.ok(htReq.length > 5);

  const w = new ProtoWriter();
  w.subMessage(2, (hw) => {
    hw.uint32Field(1, 1);
    hw.int32Field(2, 185);
    hw.int32Field(3, 120);
    hw.int32Field(4, 50);
    hw.uint32Field(5, 2);
    hw.boolField(6, true);
    hw.uint32Field(7, 14);
  });
  const htDec = decodeRtHoldTapResponse(w.finish());
  assert.equal(htDec.get.slot, 1);
  assert.equal(htDec.get.tappingTermMs, 185);
  assert.equal(flavorIndexToName(htDec.get.flavor), 'tap-preferred');
  assert.equal(htDec.get.behaviorId, 14);

  // Behavior catalog prioritizes mt_rt / lt_rt and maps rt_macro slots
  const catalog = buildBehaviorRoleMap([
    { id: 1, displayName: 'Key Press' },
    { id: 2, displayName: 'Mod-Tap' },
    { id: 3, displayName: 'Layer-Tap' },
    { id: 13, displayName: 'mt_rt' },
    { id: 14, displayName: 'lt_rt' },
    { id: 15, displayName: 'rt_macro' }
  ]);
  assert.equal(catalog.byRole.get('mt').id, 13);
  assert.equal(catalog.byRole.get('lt').id, 14);
  assert.equal(catalog.byRole.get('rt_macro').id, 15);

  const devMacro = appBindingToDeviceBinding({ type: 'macro', name: 'rt_macro_4', slot: 4 }, catalog, []);
  assert.deepEqual(devMacro, { behaviorId: 15, param1: 4, param2: 0 });
  const appMacro = deviceBindingToAppBinding(devMacro, catalog, []);
  assert.deepEqual(appMacro, { type: 'macro', name: 'rt_macro_4', slot: 4 });
});

test('Rewritten Pyuron.keymap and Pyuron_R.conf parse cleanly with 7 layers, 12 runtime combos, and dual RIP trackballs', () => {
  const keymapPath = 'G:\\マイドライブ\\AI\\zmk-config-Pyuron\\zmk-config-mypyu\\config\\Pyuron.keymap';
  const confPath = 'G:\\マイドライブ\\AI\\zmk-config-Pyuron\\zmk-config-mypyu\\config\\boards\\shields\\Pyuron\\Pyuron_R.conf';
  if (!fs.existsSync(keymapPath)) return;

  const keymapText = fs.readFileSync(keymapPath, 'utf8');
  const confText = fs.readFileSync(confPath, 'utf8');
  const { config, warnings } = parseZmkKeymap(keymapText);
  parseZmkConf(confText, config);

  assert.equal(warnings.length, 0, `Unexpected keymap warnings: ${warnings.join(', ')}`);
  assert.equal(config.layers.length, 7);
  assert.equal(config.combos.length, 12);
  assert.equal(config.combos.every((c) => c.enabled === false), true);
  assert.equal(config.trackballs.left.defaultMode, 'scroll');
  assert.equal(config.trackballs.left.scrollScaleDiv, 16);
  assert.equal(config.trackballs.left.invertY, true);
  assert.equal(config.trackballs.right.defaultMode, 'cursor');
  assert.equal(config.trackballs.right.autoMouse.enabled, true);
  assert.equal(config.trackballs.right.autoMouse.layer, 6);
  assert.equal(config.trackballs.smoothScrolling, false);
});

test('cormoran_custom_settings codec encodes zero int32/subsystemIndex and decodes GetSetting/Status responses', () => {
  const getReq = encodeCustomSettingsRequest({
    getSetting: { setting: { customSubsystemIndex: 0, key: 'mode' } }
  });
  assert.ok(getReq.length > 0);
  // Ensure optional custom_subsystem_index=0 is explicitly present on the wire (field 1 varint = 0x08 0x00)
  const writeReq = encodeCustomSettingsRequest({
    writeSetting: {
      setting: { customSubsystemIndex: 0, key: 'mode' },
      value: { int32Value: 0 },
      mode: CS_WRITE_MODE.MEMORY
    }
  });
  assert.ok(writeReq.includes(0x08));

  const bytesReq = encodeCustomSettingsRequest({
    writeSetting: {
      setting: { customSubsystemIndex: 4, key: 'layer_colors' },
      value: { bytesValue: new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]) },
      mode: CS_WRITE_MODE.PERSIST
    }
  });
  assert.ok(bytesReq.length > 16);

  // Synthetic GetSettingResponse: field 3 -> field 1 (Setting: idx=4, key="layer_colors", has_unsaved=1, value={bytes=[0,1,2,3,4,5,6,7]})
  const w = new ProtoWriter();
  w.subMessage(3, (gr) => {
    gr.subMessage(1, (sr) => {
      sr.uint32Field(1, 4);
      sr.stringField(2, 'layer_colors');
      sr.boolField(8, true);
      sr.subMessage(9, (vr) => vr.bytesField(1, new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7])));
    });
  });
  const dec = decodeCustomSettingsResponse(w.finish());
  assert.equal(dec.getSetting.setting.customSubsystemIndex, 4);
  assert.equal(dec.getSetting.setting.key, 'layer_colors');
  assert.equal(dec.getSetting.setting.hasUnsavedValue, true);
  assert.deepEqual([...dec.getSetting.setting.value.bytesValue], [0, 1, 2, 3, 4, 5, 6, 7]);
});

test('ProtoWriter.int32Field encodes -1 as valid 10-byte proto3 two-complement varint', () => {
  const w = new ProtoWriter();
  w.int32Field(4, -1, true);
  const bytes = w.finish();
  // tag = (4 << 3) | 0 = 0x20, followed by 9x 0xFF + 0x01
  assert.deepEqual(
    [...bytes],
    [0x20, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x01]
  );
  const r = new ProtoReader(bytes);
  assert.equal(r.varint() >>> 3, 4);
  assert.equal(r.int32(), -1);
});

test('Auto Mouse Layer (AML) is cursor-only in trackball profiles and firmware configs', () => {
  // 1. Default profiles: L-BALL cursor AML=false, R-BALL cursor AML=true, scroll AML always false
  const defL = createDefaultTrackballModeProfile(true);
  const defR = createDefaultTrackballModeProfile(false);
  assert.equal(defL.cursor.amlEnabled, false);
  assert.equal(defL.scroll.amlEnabled, false);
  assert.equal(defR.cursor.amlEnabled, true);
  assert.equal(defR.scroll.amlEnabled, false);

  // 2. Encoding/decoding preserves cursor AML (bit 4) and strips any scroll AML
  const blob = encodeTrackballProfileBlob({
    cursor: { ...defL.cursor, amlEnabled: true },
    scroll: { ...defL.scroll, amlEnabled: true }
  });
  assert.equal(blob.length, 12);
  assert.equal((blob[4] & 16) !== 0, true, 'cursor slot sets FLAG_AML (bit 4)');
  assert.equal((blob[10] & 16) !== 0, false, 'scroll slot never sets FLAG_AML');
  const dec = decodeTrackballProfileBlob(blob, true);
  assert.equal(dec.cursor.amlEnabled, true);
  assert.equal(dec.scroll.amlEnabled, false);

  // 3. Firmware files: Pyuron.keymap & behavior_ball_mode_toggle.c invariants
  const keymapPath = 'G:\\マイドライブ\\AI\\zmk-config-Pyuron\\zmk-config-mypyu\\config\\Pyuron.keymap';
  const togglePath = 'G:\\マイドライブ\\AI\\zmk-config-Pyuron\\zmk-config-mypyu\\src\\behavior_ball_mode_toggle.c';
  if (fs.existsSync(keymapPath) && fs.existsSync(togglePath)) {
    const km = fs.readFileSync(keymapPath, 'utf8');
    const lBlock = km.match(/trackball_rip_L:\s*trackball_rip_L\s*\{[\s\S]*?\};/)?.[0] || '';
    const rBlock = km.match(/trackball_rip_R:\s*trackball_rip_R\s*\{[\s\S]*?\};/)?.[0] || '';
    assert.match(lBlock, /xy-to-scroll-enabled;/, 'L-BALL defaults to scroll');
    assert.doesNotMatch(lBlock, /temp-layer-enabled;/, 'L-BALL scroll default must NOT enable AML');
    assert.match(lBlock, /temp-layer = <MOUSE>;/, 'L-BALL target temp-layer is MOUSE (6)');
    assert.doesNotMatch(rBlock, /xy-to-scroll-enabled;/, 'R-BALL defaults to cursor');
    assert.match(rBlock, /temp-layer-enabled;/, 'R-BALL cursor default enables AML');
    assert.match(rBlock, /temp-layer = <MOUSE>;/, 'R-BALL target temp-layer is MOUSE (6)');

    const cSrc = fs.readFileSync(togglePath, 'utf8');
    const restoreCalls = (cSrc.match(/zmk_input_processor_runtime_set_temp_layer_enabled\(/g) || []).length;
    assert.ok(restoreCalls >= 4, 'Both 0-param and 1-param toggle behaviors must disable AML on scroll and restore persistent AML on release');
  }
});
