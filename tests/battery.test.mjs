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
