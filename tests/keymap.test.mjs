import test from 'node:test';
import assert from 'node:assert/strict';

import { KEY_COUNT, KEY_LAYOUT } from '../src/keymap/layout.js';
import {
  formatBindingZmk,
  getBindingDisplay,
  getKeyLabel,
  getPickerKeycodes,
  isPickerKeycodeActive,
  normalizeKeycode,
  searchPickerKeycodes,
  splitModWrappers,
  textToMacroSteps
} from '../src/keymap/keycodes.js';
import { createStandardPreset, createScreenshotBasePreset } from '../src/keymap/presets.js';
import { generateZmkConf, generateZmkKeymap } from '../src/keymap/zmkGenerator.js';
import { parseSingleBinding, parseZmkKeymap } from '../src/keymap/zmkParser.js';
import { buildProcessorList, getEffectiveTrackballMode } from '../src/trackball/trackballConfig.js';

test('40-key layout has exact 20 left + 20 right keys matching screenshot matrix', () => {
  assert.equal(KEY_COUNT, 40);
  assert.equal(KEY_LAYOUT.length, 40);

  const left = KEY_LAYOUT.filter((k) => k.half === 'left');
  const right = KEY_LAYOUT.filter((k) => k.half === 'right');
  assert.equal(left.length, 20);
  assert.equal(right.length, 20);

  // Verify row counts: 5+5=10, 5+5=10, 6+6=12, 4+4=8
  assert.equal(KEY_LAYOUT.filter((k) => k.row === 0).length, 10);
  assert.equal(KEY_LAYOUT.filter((k) => k.row === 1).length, 10);
  assert.equal(KEY_LAYOUT.filter((k) => k.row === 2).length, 12);
  assert.equal(KEY_LAYOUT.filter((k) => k.row === 3).length, 8);
});

test('Screenshot preset matches exact labels shown in user layout', () => {
  const preset = createScreenshotBasePreset();
  const l0 = preset.layers[0].bindings;
  assert.equal(formatBindingZmk(l0[0]), '&kp Q');
  assert.equal(formatBindingZmk(l0[13]), '&kp F');
  assert.equal(formatBindingZmk(l0[26]), '&kp BSLH');
  assert.equal(formatBindingZmk(l0[32]), '&kp LCTRL');
  assert.equal(formatBindingZmk(l0[33]), '&kp LGUI');
  assert.equal(formatBindingZmk(l0[36]), '&kp BSPC');
  assert.equal(formatBindingZmk(l0[38]), '&kp LCTRL');
  assert.equal(formatBindingZmk(l0[39]), '&kp DEL');
});

test('Keycode normalization and display handles modifiers and layers', () => {
  assert.equal(normalizeKeycode('ENTER'), 'RET');
  assert.equal(normalizeKeycode('LCLK'), 'MB1');
  const disp = getBindingDisplay({ type: 'lt', layer: 1, key: 'SPACE' }, [{ short: 'BASE' }, { short: 'NUM' }]);
  assert.equal(disp.tap, 'Space');
  assert.equal(disp.hold, 'NUM');
});

test('Dual trackball processor builder generates valid ZMK input processors', () => {
  const preset = createStandardPreset();
  const left = preset.trackballs.left;
  const right = preset.trackballs.right;

  const leftProcs = buildProcessorList(left, 'scroll', 1, 6, true);
  assert.ok(leftProcs.includes('&zip_xy_to_scroll_mapper'));
  assert.ok(leftProcs.includes('&zip_scroll_scaler 1 6'));

  const rightProcs = buildProcessorList(right, 'cursor', 1, 1, true);
  assert.ok(rightProcs.some((p) => p.startsWith('&zip_temp_layer 3 800')));

  const effR2 = getEffectiveTrackballMode(right, 2);
  assert.equal(effR2.mode, 'sniper');
  assert.equal(effR2.scaleMul, 1);
  assert.equal(effR2.scaleDiv, 3);
});

test('ZMK generator and parser round-trip preserves layers, combos, macros, and trackballs', () => {
  const preset = createStandardPreset();
  const keymapText = generateZmkKeymap(preset, { includeTrackballs: true });
  const confText = generateZmkConf(preset);

  assert.ok(keymapText.includes('#include <dt-bindings/zmk/pointing.h>'));
  assert.ok(keymapText.includes('&trackball_left_listener'));
  assert.ok(keymapText.includes('&trackball_right_listener'));
  assert.ok(confText.includes('CONFIG_ZMK_POINTING=y'));

  const { config: parsed, warnings } = parseZmkKeymap(keymapText);
  assert.equal(warnings.length, 0);
  assert.equal(parsed.layers.length, preset.layers.length);
  assert.equal(parsed.layers[0].bindings.length, 40);
  assert.equal(formatBindingZmk(parsed.layers[0].bindings[0]), '&kp Q');
  assert.equal(formatBindingZmk(parsed.layers[0].bindings[34]), '&lt 1 SPACE');
  assert.equal(parsed.combos.length, preset.combos.length);
  assert.equal(parsed.macros.length, preset.macros.length);
  assert.equal(parsed.trackballs.left.defaultMode, 'scroll');
  assert.equal(parsed.trackballs.right.defaultMode, 'cursor');
  assert.equal(parsed.trackballs.right.autoMouse.enabled, true);
  assert.equal(parsed.trackballs.right.autoMouse.layer, 3);
});

test('parseSingleBinding handles custom wrappers and raw behaviors', () => {
  assert.deepEqual(parseSingleBinding('&kp LC(C)'), { type: 'kp', key: 'LC(C)' });
  assert.deepEqual(parseSingleBinding('&mkp MB2'), { type: 'mkp', button: 'MB2' });
  assert.deepEqual(parseSingleBinding('&bt BT_SEL 2'), { type: 'bt', action: 'BT_SEL 2' });
});

test('JIS Japanese keyboard layout is default and maps symbols & IME keys accurately', () => {
  const preset = createStandardPreset();
  assert.equal(preset.meta.osLayout, 'jis');

  // Verify exact JIS output labels for ZMK keycodes
  assert.equal(getKeyLabel('LBKT', 'jis'), '@');
  assert.equal(getKeyLabel('RBKT', 'jis'), '[');
  assert.equal(getKeyLabel('BSLH', 'jis'), ']');
  assert.equal(getKeyLabel('SQT', 'jis'), ':');
  assert.equal(getKeyLabel('EQUAL', 'jis'), '^');
  assert.equal(getKeyLabel('UNDER', 'jis'), '=');
  assert.equal(getKeyLabel('LS(INT1)', 'jis'), '_');
  assert.equal(getKeyLabel('INT3', 'jis'), '¥');
  assert.equal(getKeyLabel('LS(INT3)', 'jis'), '|');
  assert.equal(getKeyLabel('AT', 'jis'), '"');
  assert.equal(getKeyLabel('CARET', 'jis'), '&');
  assert.equal(getKeyLabel('AMPS', 'jis'), "'");
  assert.equal(getKeyLabel('ASTRK', 'jis'), '(');
  assert.equal(getKeyLabel('LPAR', 'jis'), ')');
  assert.equal(getKeyLabel('GRAVE', 'jis'), '半/全');
  assert.equal(getKeyLabel('INT5', 'jis'), '無変換');
  assert.equal(getKeyLabel('INT4', 'jis'), '変換');
  assert.equal(getKeyLabel('INT2', 'jis'), 'かな/ひら');

  // Verify JIS symbol picker maps desired JIS symbol -> correct ZMK keycode
  const jisSymbols = getPickerKeycodes('symbol', 'jis');
  assert.equal(jisSymbols.find((s) => s.main === '=')?.code, 'UNDER');
  assert.equal(jisSymbols.find((s) => s.main === '_')?.code, 'LS(INT1)');
  assert.equal(jisSymbols.find((s) => s.main === '@')?.code, 'LBKT');
  assert.equal(jisSymbols.find((s) => s.main === '[')?.code, 'RBKT');
  assert.equal(jisSymbols.find((s) => s.main === ']')?.code, 'BSLH');
  assert.equal(jisSymbols.find((s) => s.main === ':')?.code, 'SQT');
  assert.equal(jisSymbols.find((s) => s.main === '*')?.code, 'DQT');
  assert.equal(jisSymbols.find((s) => s.main === '¥')?.code, 'INT3');
  assert.equal(jisSymbols.find((s) => s.main === '|')?.code, 'LS(INT3)');

  // Verify Japanese keyword search works
  const searchHenkan = searchPickerKeycodes('変換', 'jis');
  assert.ok(searchHenkan.some((k) => k.code === 'INT4'));
  assert.ok(searchHenkan.some((k) => k.code === 'INT5'));
});

test('isPickerKeycodeActive keeps base key highlighted across all Shift/Ctrl/Alt/Win combinations', () => {
  const alphaItems = getPickerKeycodes('alpha', 'jis');
  const navItems = getPickerKeycodes('nav', 'jis');
  const jisSymbols = getPickerKeycodes('symbol', 'jis');

  // Every combination of Ctrl/Shift/Alt/Win (single or nested) highlights the base letter
  const combos = [
    'O',
    'LC(O)', 'LS(O)', 'LA(O)', 'LG(O)',
    'LC(LS(O))', 'LC(LA(O))', 'LC(LG(O))', 'LS(LA(O))', 'LS(LG(O))', 'LA(LG(O))',
    'LC(LS(LA(O)))', 'LC(LS(LG(O)))', 'LC(LA(LG(O)))', 'LS(LA(LG(O)))',
    'LC(LS(LA(LG(O))))',
    'RC(RS(RA(RG(O))))'
  ];
  for (const key of combos) {
    assert.equal(isPickerKeycodeActive(key, 'O', alphaItems), true, `expected ${key} to highlight O`);
    assert.equal(isPickerKeycodeActive(key, 'A', alphaItems), false, `expected ${key} not to highlight A`);
  }

  // Aliased keycodes still highlight their canonical picker button
  assert.equal(isPickerKeycodeActive('LC(LS(ENTER))', 'RET', navItems), true);

  // Explicit shifted JIS symbols (LS(INT3) = "|", LS(INT1) = "_") match only the shifted item
  assert.deepEqual(splitModWrappers('LC(LS(INT3))'), { mods: ['LC', 'LS'], base: 'INT3' });
  assert.equal(isPickerKeycodeActive('LS(INT3)', 'LS(INT3)', jisSymbols), true);
  assert.equal(isPickerKeycodeActive('LS(INT3)', 'INT3', jisSymbols), false);
  assert.equal(isPickerKeycodeActive('LC(LS(INT3))', 'LS(INT3)', jisSymbols), true);
  assert.equal(isPickerKeycodeActive('LC(LS(INT3))', 'INT3', jisSymbols), false);
  assert.equal(isPickerKeycodeActive('LC(INT3)', 'INT3', jisSymbols), true);
  assert.equal(isPickerKeycodeActive('LC(INT3)', 'LS(INT3)', jisSymbols), false);
});

test('textToMacroSteps converts ASCII strings accurately for JIS and US layouts', () => {
  const jis = textToMacroSteps('Hi@a_1=\n', 'jis');
  assert.deepEqual(jis.skipped, []);
  assert.deepEqual(jis.steps.map((s) => s.key), ['LS(H)', 'I', 'LBKT', 'A', 'LS(INT1)', 'N1', 'UNDER', 'RET']);

  const us = textToMacroSteps('Hi@a_1=\n', 'us');
  assert.deepEqual(us.skipped, []);
  assert.deepEqual(us.steps.map((s) => s.key), ['LS(H)', 'I', 'AT', 'A', 'UNDER', 'N1', 'EQUAL', 'RET']);

  const mixed = textToMacroSteps('okあ!', 'jis');
  assert.deepEqual(mixed.steps.map((s) => s.key), ['O', 'K', 'EXCL']);
  assert.deepEqual(mixed.skipped, ['あ']);
});
