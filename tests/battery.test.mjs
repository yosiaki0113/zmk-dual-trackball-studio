import test from 'node:test';
import assert from 'node:assert/strict';

import { classifyBatteryLevels } from '../src/device/zmkStudioClient.js';

test('classifyBatteryLevels splits central and labelled split peripherals', () => {
  const b = classifyBatteryLevels([
    { label: '', level: 87 },
    { label: 'Peripheral 0', level: 64 }
  ]);
  assert.deepEqual(b, { central: 87, peripherals: [64] });
});

test('classifyBatteryLevels treats an unreported peripheral (0) as unknown and orders unlabelled extras', () => {
  assert.deepEqual(
    classifyBatteryLevels([{ label: 'Peripheral 0', level: 0 }, { label: '', level: 100 }]),
    { central: 100, peripherals: [null] }
  );
  assert.deepEqual(
    classifyBatteryLevels([{ level: 50 }, { level: 40 }, { level: 130 }]),
    { central: 50, peripherals: [40, 100] }
  );
  assert.deepEqual(classifyBatteryLevels([]), { central: null, peripherals: [] });
});

test('decodePyuronBatteryPayload reads the pyuron_batt RPC payload', async () => {
  const { decodePyuronBatteryPayload } = await import('../src/device/zmkStudioClient.js');
  const entries = decodePyuronBatteryPayload(new Uint8Array([1, 91, 1, 47]));
  assert.deepEqual(classifyBatteryLevels(entries), { central: 91, peripherals: [47] });
  assert.deepEqual(classifyBatteryLevels(decodePyuronBatteryPayload(new Uint8Array([1, 80, 1, 0]))), { central: 80, peripherals: [null] });
  assert.equal(decodePyuronBatteryPayload(new Uint8Array([2, 1, 0])), null);
  assert.equal(decodePyuronBatteryPayload(new Uint8Array([])), null);

  // Extended 5-byte payload with hardware charging bitmask (bit 0 = central, bit 1 = peripheral 0)
  const bothChg = decodePyuronBatteryPayload(new Uint8Array([1, 88, 1, 52, 0b11]));
  assert.deepEqual(classifyBatteryLevels(bothChg), {
    central: 88,
    peripherals: [52],
    centralCharging: true,
    peripheralsCharging: [true]
  });
  const leftOnlyChg = decodePyuronBatteryPayload(new Uint8Array([1, 100, 1, 45, 0b10]));
  assert.deepEqual(classifyBatteryLevels(leftOnlyChg), {
    central: 100,
    peripherals: [45],
    centralCharging: false,
    peripheralsCharging: [true]
  });
});
