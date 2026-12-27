import test from 'node:test';
import assert from 'node:assert/strict';

import * as layout from '../src/keymap/layout.js';
import { convertDeviceKeymapToLayers } from '../src/device/zmkStudioClient.js';
import { generateZmkKeymap } from '../src/keymap/zmkGenerator.js';
import { parseZmkKeymap } from '../src/keymap/zmkParser.js';
import { createStandardPreset } from '../src/keymap/presets.js';

test('OrthoBall 40 layout puts the encoder pushes at 15 and 16', () => {
  const ob = layout.layoutForKeyCount(42);
  assert.equal(ob.id, 'orthoball40');
  assert.equal(ob.centralHalf, 'left');
  assert.deepEqual(ob.keys.filter((k) => k.isEncoder).map((k) => [k.id, k.half]), [[15, 'left'], [16, 'right']]);
  // Same physical key, shifted by the two encoders.
  assert.equal(ob.keys[17].label, layout.layoutForKeyCount(40).keys[15].label);
  assert.equal(ob.keys[41].label, layout.layoutForKeyCount(40).keys[39].label);
  assert.ok(ob.keys.every((k, i) => k.id === i));
  // No two keys share a grid cell.
  assert.equal(new Set(ob.keys.map((k) => `${k.half}${k.row}${k.col}`)).size, 42);
});

test('unknown key counts fall back to the 40-key layout', () => {
  assert.equal(layout.layoutForKeyCount(undefined).keys.length, 40);
  assert.equal(layout.layoutForKeyCount(36).id, 'pyuron');
});

test('useLayoutForKeyCount switches the live layout both ways', () => {
  layout.useLayoutForKeyCount(42);
  assert.equal(layout.KEY_COUNT, 42);
  assert.equal(layout.KEY_LAYOUT.length, 42);
  layout.useLayoutForKeyCount(40);
  assert.equal(layout.KEY_COUNT, 40);
});

test('device keymaps keep every position of the connected keyboard', () => {
  const device = (n) => ({ layers: [{ id: 0, name: 'BASE', bindings: Array.from({ length: n }, () => ({ behaviorId: 0, param1: 0, param2: 0 })) }] });
  const catalog = { byId: new Map(), list: [], byName: new Map() };
  assert.equal(convertDeviceKeymapToLayers(device(42), catalog)[0].bindings.length, 42);
  assert.equal(convertDeviceKeymapToLayers(device(40), catalog)[0].bindings.length, 40);
});

test('42-position keymaps survive export and import in the same order', () => {
  const cfg = createStandardPreset();
  const names = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').concat(Array.from({ length: 10 }, (_, i) => `N${i}`), ['F1', 'F2', 'F3', 'F4', 'F5', 'F6']);
  cfg.layers = [{ name: 'BASE', short: 'BASE', color: '#000', bindings: names.map((key) => ({ type: 'kp', key })) }];
  const { config } = parseZmkKeymap(generateZmkKeymap(cfg));
  assert.deepEqual(config.layers[0].bindings.map((b) => b.key), names);
});
