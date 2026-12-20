import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FrameDecoder,
  ProtoWriter,
  decodeStudioResponse,
  encodeFrame,
  encodeStudioRequest
} from '../src/device/zmkProto.js';
import {
  appBindingToDeviceBinding,
  buildBehaviorRoleMap,
  deviceBindingToAppBinding,
  hidUsageToKeycode,
  keycodeToHidUsage
} from '../src/keymap/hidUsage.js';
import {
  computeKeymapDiff,
  convertDeviceKeymapToLayers,
  syncAndSaveChangesToDevice
} from '../src/device/zmkStudioClient.js';

test('Framing escapes 0xAB, 0xAC, 0xAD and ignores leading noise', () => {
  const payload = new Uint8Array([0x01, 0xab, 0xac, 0xad, 0x42]);
  const framed = encodeFrame(payload);
  assert.equal(framed[0], 0xab);
  assert.equal(framed[framed.length - 1], 0xad);

  const dec = new FrameDecoder();
  // Push noisy prefix + split frame into two chunks
  const noisy = new Uint8Array([0x00, 0xff, ...framed.slice(0, 4)]);
  assert.equal(dec.push(noisy).length, 0);
  const frames = dec.push(framed.slice(4));
  assert.equal(frames.length, 1);
  assert.deepEqual(Array.from(frames[0]), Array.from(payload));
});

test('HID usage conversion handles keys, shifted symbols, media, and modifier wrappers', () => {
  assert.equal(keycodeToHidUsage('Q'), 0x00070014);
  assert.equal(hidUsageToKeycode(0x00070014), 'Q');

  assert.equal(keycodeToHidUsage('LC(C)'), 0x01070006);
  assert.equal(hidUsageToKeycode(0x01070006), 'LC(C)');

  assert.equal(keycodeToHidUsage('EXCL'), 0x0207001e);
  assert.equal(hidUsageToKeycode(0x0207001e), 'EXCL');

  assert.equal(keycodeToHidUsage('C_VOL_UP'), 0x000c00e9);
  assert.equal(hidUsageToKeycode(0x000c00e9), 'C_VOL_UP');
});

test('Protobuf StudioRequest encodes SetLayerBindingRequest with ZigZag sint32 behaviorId', () => {
  const bytes = encodeStudioRequest({
    requestId: 7,
    keymap: {
      setLayerBinding: {
        layerId: 1,
        keyPosition: 13,
        binding: { behaviorId: 2, param1: 0x070009, param2: 0 }
      }
    }
  });
  assert.ok(bytes.length > 0);

  // Verify encoding of Response -> RequestResponse -> keymap -> getKeymap
  const w = new ProtoWriter();
  w.subMessage(1, (rr) => {
    rr.uint32Field(1, 7, true);
    rr.subMessage(5, (km) => {
      km.subMessage(1, (gkm) => {
        gkm.subMessage(1, (lay) => {
          lay.uint32Field(1, 0, true);
          lay.stringField(2, 'BASE');
          lay.subMessage(3, (bb) => {
            bb.sint32Field(1, 1, true); // behaviorId = 1 (sint32 -> zigzag 2)
            bb.uint32Field(2, 0x070014); // Q
          });
        });
        gkm.uint32Field(2, 6);
        gkm.uint32Field(3, 16);
      });
    });
  });

  const decoded = decodeStudioResponse(w.finish());
  assert.equal(decoded.requestResponse.requestId, 7);
  assert.equal(decoded.requestResponse.keymap.getKeymap.layers[0].name, 'BASE');
  assert.equal(decoded.requestResponse.keymap.getKeymap.layers[0].bindings[0].behaviorId, 1);
  assert.equal(decoded.requestResponse.keymap.getKeymap.layers[0].bindings[0].param1, 0x070014);
});

test('Device keymap conversion, diffing, and save only send changed parts', async () => {
  const catalog = {
    list: [
      { id: 1, displayName: 'Key Press' },
      { id: 2, displayName: 'Layer-Tap' },
      { id: 3, displayName: 'Transparent' },
      { id: 4, displayName: 'Mouse Key Press' }
    ],
    ...buildBehaviorRoleMap([
      { id: 1, displayName: 'Key Press' },
      { id: 2, displayName: 'Layer-Tap' },
      { id: 3, displayName: 'Transparent' },
      { id: 4, displayName: 'Mouse Key Press' }
    ])
  };

  const deviceKeymap = {
    layers: [
      {
        id: 0,
        name: 'BASE',
        bindings: Array.from({ length: 40 }, (_, i) =>
          i === 0 ? { behaviorId: 1, param1: 0x070014, param2: 0 } : { behaviorId: 3, param1: 0, param2: 0 }
        )
      }
    ]
  };

  const snapshotLayers = convertDeviceKeymapToLayers(deviceKeymap, catalog);
  assert.equal(snapshotLayers[0].bindings[0].key, 'Q');

  const currentLayers = JSON.parse(JSON.stringify(snapshotLayers));
  currentLayers[0].name = 'MAIN';
  currentLayers[0].bindings[13] = { type: 'mkp', button: 'MB1' };

  const diff = computeKeymapDiff(currentLayers, snapshotLayers);
  assert.equal(diff.renamedLayers.length, 1);
  assert.equal(diff.changedBindings.length, 1);
  assert.equal(diff.changedBindings[0].keyPosition, 13);

  const calls = [];
  const mockClient = {
    async setLayerProps(layerId, name) {
      calls.push(['setLayerProps', layerId, name]);
    },
    async setLayerBinding(layerId, pos, binding) {
      calls.push(['setLayerBinding', layerId, pos, binding]);
    },
    async saveChanges() {
      calls.push(['saveChanges']);
    }
  };

  const { diffs, warnings } = await syncAndSaveChangesToDevice(mockClient, currentLayers, snapshotLayers, catalog);
  assert.equal(warnings.length, 0);
  assert.equal(diffs.totalChanges, 2);
  assert.deepEqual(calls[0], ['setLayerProps', 0, 'MAIN']);
  assert.deepEqual(calls[1], ['setLayerBinding', 0, 13, appBindingToDeviceBinding({ type: 'mkp', button: 'MB1' }, catalog, currentLayers)]);
  assert.deepEqual(calls[2], ['saveChanges']);

  // Verify round-trip of converted binding
  assert.deepEqual(deviceBindingToAppBinding({ behaviorId: 4, param1: 1, param2: 0 }, catalog, currentLayers), {
    type: 'mkp',
    button: 'MB1'
  });
});

import { computeConfigSectionDiff } from '../src/device/localConfigStore.js';
import { createStandardPreset } from '../src/keymap/presets.js';
import { parseZmkConf, parseZmkKeymap } from '../src/keymap/zmkParser.js';

test('parseZmkKeymap parses zip_temp_layer defines, excluded-positions, and parseZmkConf parses CPI', () => {
  const sampleKeymap = `
    #define BASE 0
    #define MOUSE 3
    &zip_temp_layer {
        excluded-positions = <16 17 18>;
    };
    &trackball_right_listener {
        input-processors = <&zip_xy_scaler 2 1 &zip_temp_layer MOUSE 1200>;
    };
    / {
        keymap {
            compatible = "zmk,keymap";
            base { bindings = <&kp Q &kp W>; };
        };
    };
  `;
  const { config, parsedMeta } = parseZmkKeymap(sampleKeymap);
  assert.equal(parsedMeta.foundTrackballListeners, 1);
  assert.equal(config.trackballs.right.autoMouse.enabled, true);
  assert.equal(config.trackballs.right.autoMouse.layer, 3);
  assert.equal(config.trackballs.right.autoMouse.timeoutMs, 1200);
  assert.deepEqual(config.trackballs.right.autoMouse.excludedPositions, [16, 17, 18]);

  const confResult = parseZmkConf('CONFIG_PMW3610_CPI=1200\nCONFIG_ZMK_POINTING_SMOOTH_SCROLLING=n\n', config);
  assert.equal(confResult.cpi, 1200);
  assert.equal(config.trackballs.right.cpi, 1200);
  assert.equal(config.trackballs.smoothScrolling, false);
});

test('computeConfigSectionDiff tracks trackball, combo, macro, and hold-tap changes', () => {
  const baseline = createStandardPreset();
  const current = JSON.parse(JSON.stringify(baseline));

  current.trackballs.left.cpi = 1000;
  current.combos[0].binding = { type: 'mkp', button: 'MB2' };
  current.macros[0].steps.push({ action: 'tap', key: 'RET' });
  current.behaviorSettings.tappingTermMs = 240;

  const diff = computeConfigSectionDiff(current, baseline);
  assert.ok(diff.trackballChanges.some((s) => s.includes('CPI')));
  assert.equal(diff.comboChanges.length, 1);
  assert.equal(diff.macroChanges.length, 1);
  assert.equal(diff.behaviorChanges.length, 1);
  assert.equal(diff.totalNonKeymapChanges, 4);
});
