/**
 * Firmware Setup Generator for Live Browser Trackball Configuration
 * Generates ready-to-use west.yml, .conf, and .keymap snippets for
 * cormoran/zmk-module-runtime-input-processor so the user can tune
 * dual trackballs live in this browser tool without reflashing.
 */

import { defaultDivForMode, defaultMulForMode } from './trackballConfig.js';
import { sanitizeIdentifier } from '../keymap/zmkGenerator.js';

export function generateRipWestYml() {
  return `manifest:
  remotes:
    - name: zmkfirmware
      url-base: https://github.com/zmkfirmware
    - name: cormoran
      url-base: https://github.com/cormoran
    - name: qtrnmr
      url-base: https://github.com/qtrnmr
  projects:
    - name: zmk
      remote: cormoran
      revision: main+custom-studio-protocol
      import: app/west.yml
    - name: zmk-feature-custom-settings
      remote: cormoran
      revision: main
    - name: zmk-module-runtime-input-processor
      remote: cormoran
      revision: main
    - name: zmk-module-runtime-config
      remote: qtrnmr
      revision: main
  self:
    path: config
`;
}

export function generateRipConf(config) {
  const kb = config?.meta?.keyboardName || 'dual_trackball_40';
  const left = config?.trackballs?.left;
  const right = config?.trackballs?.right;
  const cpi = right?.enabled ? (right.cpi || 800) : (left?.cpi || 600);

  return `# ${kb}.conf — ブラウザからの実機トラックボール直接設定を有効化
CONFIG_ZMK_POINTING=y
CONFIG_ZMK_POINTING_SMOOTH_SCROLLING=${config?.trackballs?.smoothScrolling ? 'y' : 'n'}
CONFIG_PMW3610_CPI=${cpi}

# Runtime Input Processor + ZMK Studio Custom RPC
CONFIG_ZMK_STUDIO=y
CONFIG_ZMK_RUNTIME_INPUT_PROCESSOR=y
CONFIG_ZMK_RUNTIME_INPUT_PROCESSOR_STUDIO_RPC=y
# 必須: Studio RPC通知でのスタック不足を防止
CONFIG_ZMK_LOW_PRIORITY_THREAD_STACK_SIZE=2048
`;
}

function buildRipNode(ball, nodeName, label) {
  const mode = ball?.defaultMode || 'cursor';
  const mul = defaultMulForMode(ball, mode);
  const div = defaultDivForMode(ball, mode);
  const isScroll = mode === 'scroll';
  const rot = Number(ball?.rotationDegrees) || 0;
  const invX = isScroll ? Boolean(ball?.invertX) !== Boolean(ball?.scrollInvertX) : Boolean(ball?.invertX);
  const invY = isScroll ? Boolean(ball?.invertY) !== Boolean(ball?.scrollInvertY) : Boolean(ball?.invertY);

  const lines = [
    `    ${nodeName}: ${nodeName} {`,
    `        compatible = "zmk,input-processor-runtime";`,
    `        #input-processor-cells = <0>;`,
    `        processor-label = "${label}";`,
    `        type = <INPUT_EV_REL>;`,
    `        x-codes = <INPUT_REL_X>;`,
    `        y-codes = <INPUT_REL_Y>;`,
    `        scale-multiplier = <${mul}>;`,
    `        scale-divisor = <${div}>;`,
    `        rotation-degrees = <${rot}>;`,
    `        track-remainders;`
  ];

  if (isScroll) lines.push(`        xy-to-scroll-enabled;`);
  if (ball?.swapXY) lines.push(`        xy-swap-enabled;`);
  if (invX) lines.push(`        x-invert;`);
  if (invY) lines.push(`        y-invert;`);
  if (ball?.autoMouse?.enabled && !isScroll) {
    lines.push(`        temp-layer-enabled;`);
    lines.push(`        temp-layer = <${ball.autoMouse.layer ?? 3}>;`);
    lines.push(`        temp-layer-activation-delay-ms = <0>;`);
    lines.push(`        temp-layer-deactivation-delay-ms = <${ball.autoMouse.timeoutMs ?? 800}>;`);
  }
  lines.push(`    };`);
  return lines.join('\n');
}

export function generateRipKeymapSnippet(config) {
  const left = config?.trackballs?.left;
  const right = config?.trackballs?.right;
  const leftListener = sanitizeIdentifier(left?.listenerNode, 'trackball_left_listener');
  const rightListener = sanitizeIdentifier(right?.listenerNode, 'trackball_right_listener');

  return `/* .keymap 先頭の #include に以下を追加 */
#include <dt-bindings/zmk/input.h>
#include <input/processors.dtsi>
#include <input/processors/runtime-input-processor.dtsi>

/* ルート / { ... }; 内にデュアルトラックボール用 Runtime Input Processor を定義 */
/ {
${buildRipNode(left, 'left_ball_rip', 'L-BALL')}

${buildRipNode(right, 'right_ball_rip', 'R-BALL')}
};

/* 左右トラックボールの input-listener へ接続 */
&${leftListener} {
    status = "okay";
    input-processors = <&left_ball_rip>;
};

&${rightListener} {
    status = "okay";
    input-processors = <&right_ball_rip>;
};
`;
}
