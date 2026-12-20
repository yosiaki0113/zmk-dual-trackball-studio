import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ProtoWriter,
  decodeStudioResponse,
  encodeStudioRequest
} from '../src/device/zmkProto.js';
import {
  RIP_SUBSYSTEM_ID,
  RIP_WRITE_MODE,
  decodeRipNotification,
  decodeRipResponse,
  encodeRipRequest
} from '../src/device/ripProto.js';
import {
  generateRipConf,
  generateRipKeymapSnippet,
  generateRipWestYml
} from '../src/trackball/ripSetupGenerator.js';
import { createStandardPreset } from '../src/keymap/presets.js';

test('zmk.custom ListCustomSubsystems & CallRequest encode/decode cleanly at field 100', () => {
  const listReqBytes = encodeStudioRequest({
    requestId: 12,
    custom: { listCustomSubsystems: {} }
  });
  assert.ok(listReqBytes.length > 0);

  // Build simulated device response: RequestResponse { requestId: 12, custom: { listCustomSubsystems: { subsystems: [{ index: 0, identifier: 'cormoran_rip' }] } } }
  const w = new ProtoWriter();
  w.subMessage(1, (rr) => {
    rr.uint32Field(1, 12, true);
    rr.subMessage(100, (cust) => {
      cust.subMessage(1, (list) => {
        list.subMessage(1, (info) => {
          info.uint32Field(1, 0, true);
          info.stringField(2, RIP_SUBSYSTEM_ID);
          info.stringField(3, 'https://cormoran.github.io/zmk-module-runtime-input-processor/');
        });
      });
    });
  });

  const decoded = decodeStudioResponse(w.finish());
  assert.equal(decoded.requestResponse.requestId, 12);
  assert.equal(decoded.requestResponse.custom.listCustomSubsystems.subsystems.length, 1);
  assert.equal(decoded.requestResponse.custom.listCustomSubsystems.subsystems[0].identifier, RIP_SUBSYSTEM_ID);
});

test('cormoran.rip Request encoding & Response/Notification decoding preserves all trackball fields', () => {
  const setReq = encodeRipRequest({
    setRotation: { id: 1, value: -90, writeMode: RIP_WRITE_MODE.MEMORY }
  });
  assert.ok(setReq.length > 0);

  const saveReq = encodeRipRequest({ saveAllSettings: {} });
  assert.ok(saveReq.length > 0);

  // Build simulated GetInputProcessorResponse with InputProcessorInfo
  const respW = new ProtoWriter();
  respW.subMessage(3, (getResp) => {
    getResp.subMessage(1, (p) => {
      p.uint32Field(1, 1, true);
      p.stringField(2, 'R-BALL');
      p.uint32Field(3, 3); // scaleMultiplier
      p.uint32Field(4, 2); // scaleDivisor
      p.int32Field(5, -45); // rotationDegrees (negative int32!)
      p.boolField(6, true); // tempLayerEnabled
      p.uint32Field(7, 3); // tempLayerLayer
      p.uint32Field(9, 900); // tempLayerDeactivationDelayMs
      p.uint32Field(10, 0b0101); // activeLayers
      p.boolField(14, false); // xyToScrollEnabled
      p.boolField(16, true); // xInvert
      p.boolField(28, true); // inertiaEnabled
      p.uint32Field(21, 15); // inertiaDecayPercent
    });
  });

  const decodedResp = decodeRipResponse(respW.finish());
  const proc = decodedResp.getInputProcessor.processor;
  assert.equal(proc.id, 1);
  assert.equal(proc.name, 'R-BALL');
  assert.equal(proc.scaleMultiplier, 3);
  assert.equal(proc.scaleDivisor, 2);
  assert.equal(proc.rotationDegrees, -45);
  assert.equal(proc.tempLayerEnabled, true);
  assert.equal(proc.tempLayerLayer, 3);
  assert.equal(proc.tempLayerDeactivationDelayMs, 900);
  assert.equal(proc.activeLayers, 0b0101);
  assert.equal(proc.xInvert, true);
  assert.equal(proc.inertiaEnabled, true);
  assert.equal(proc.inertiaDecayPercent, 15);

  // Build simulated InputProcessorChangedNotification wrapped inside Studio Notification field 100
  const notifInner = new ProtoWriter();
  notifInner.subMessage(1, (ch) => {
    ch.subMessage(1, (p) => {
      p.uint32Field(1, 0, true);
      p.stringField(2, 'L-BALL');
      p.boolField(14, true); // xyToScrollEnabled
    });
  });

  const studioNotifW = new ProtoWriter();
  studioNotifW.subMessage(2, (n) => {
    n.subMessage(100, (cn) => {
      cn.subMessage(1, (inner) => {
        inner.uint32Field(1, 0, true);
        inner.bytesField(2, notifInner.finish());
      });
    });
  });

  const decodedStudio = decodeStudioResponse(studioNotifW.finish());
  const payload = decodedStudio.notification.custom.customNotification.payload;
  const ripNotif = decodeRipNotification(payload);
  assert.equal(ripNotif.inputProcessorChanged.processor.name, 'L-BALL');
  assert.equal(ripNotif.inputProcessorChanged.processor.xyToScrollEnabled, true);
});

test('RIP firmware setup generator produces valid west.yml, .conf, and dual-trackball .keymap snippet', () => {
  const preset = createStandardPreset();
  preset.trackballs.right.rotationDegrees = 15;

  const west = generateRipWestYml();
  const conf = generateRipConf(preset);
  const keymap = generateRipKeymapSnippet(preset);

  assert.ok(west.includes('zmk-module-runtime-input-processor'));
  assert.ok(west.includes('main+custom-studio-protocol'));
  assert.ok(west.includes('zmk-module-runtime-config'));
  assert.ok(conf.includes('CONFIG_ZMK_RUNTIME_INPUT_PROCESSOR_STUDIO_RPC=y'));
  assert.ok(conf.includes('CONFIG_ZMK_LOW_PRIORITY_THREAD_STACK_SIZE=2048'));
  assert.ok(keymap.includes('left_ball_rip'));
  assert.ok(keymap.includes('right_ball_rip'));
  assert.ok(keymap.includes('rotation-degrees = <15>'));
  assert.ok(keymap.includes('xy-to-scroll-enabled;'));
});
