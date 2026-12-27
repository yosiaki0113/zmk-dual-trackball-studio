/**
 * ZMK .keymap Parser
 * Parses Devicetree .keymap text into the editor's structured configuration.
 */

import { L } from '../i18n.js';
import { layoutForKeyCount } from './layout.js';
import { normalizeKeycode } from './keycodes.js';
import { createStandardPreset } from './presets.js';

function stripComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
}

function parseDefines(rawText) {
  const defines = new Map();
  const re = /^\s*#define\s+([A-Za-z_][A-Za-z0-9_]*)\s+([0-9]+)\b/gm;
  let m;
  while ((m = re.exec(rawText)) !== null) {
    defines.set(m[1], Number(m[2]));
  }
  return defines;
}

function resolveLayerRef(token, defines) {
  if (token == null) return 0;
  const trimmed = token.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  if (defines.has(trimmed)) return defines.get(trimmed);
  return 0;
}

export function parseSingleBinding(rawToken, defines = new Map()) {
  const cleaned = rawToken.trim().replace(/\s+/g, ' ');
  if (!cleaned) return { type: 'trans' };

  const parts = cleaned.split(' ');
  const behavior = parts[0];
  const args = parts.slice(1);

  switch (behavior) {
    case '&trans':
      return { type: 'trans' };
    case '&none':
      return { type: 'none' };
    case '&bootloader':
      return { type: 'bootloader' };
    case '&sys_reset':
      return { type: 'sys_reset' };
    case '&studio_unlock':
      return { type: 'studio_unlock' };
    case '&ball_mode_L':
    case '&ball_mode_l':
      return { type: 'ball_mode_l' };
    case '&ball_mode_R':
    case '&ball_mode_r':
      return { type: 'ball_mode_r' };
    case '&ball_gest_L':
    case '&ball_gest_l':
      return { type: 'ball_gest_l' };
    case '&ball_gest_R':
    case '&ball_gest_r':
      return { type: 'ball_gest_r' };
    case '&ht_gest':
      return {
        type: 'ht_gest',
        ball: Number(args[0]) === 1 ? 1 : 0,
        key: normalizeKeycode(args.slice(1).join(' ') || 'SPACE')
      };
    case '&ht_bmode':
      return {
        type: 'ht_bmode',
        ball: Number(args[0]) === 1 ? 1 : 0,
        key: normalizeKeycode(args.slice(1).join(' ') || 'SPACE')
      };
    case '&kp':
      return { type: 'kp', key: normalizeKeycode(args.join(' ') || 'NONE') };
    case '&lt':
    case '&lt_rt':
    case '&lt_runtime':
      return {
        type: 'lt',
        layer: resolveLayerRef(args[0], defines),
        key: normalizeKeycode(args.slice(1).join(' ') || 'SPACE')
      };
    case '&mt':
    case '&mt_rt':
    case '&mt_runtime':
      return {
        type: 'mt',
        mod: normalizeKeycode(args[0] || 'LCTRL'),
        key: normalizeKeycode(args.slice(1).join(' ') || 'A')
      };
    case '&rt_macro': {
      const slot = Number(args[0]) || 0;
      return { type: 'macro', name: `rt_macro_${slot}`, slot };
    }
    case '&mo':
      return { type: 'mo', layer: resolveLayerRef(args[0], defines) };
    case '&to':
      return { type: 'to', layer: resolveLayerRef(args[0], defines) };
    case '&tog':
      return { type: 'tog', layer: resolveLayerRef(args[0], defines) };
    case '&sl':
      return { type: 'sl', layer: resolveLayerRef(args[0], defines) };
    case '&mkp':
      return { type: 'mkp', button: normalizeKeycode(args[0] || 'MB1') };
    case '&msc':
      return { type: 'msc', direction: args[0] || 'SCRL_UP' };
    case '&bt':
      return { type: 'bt', action: args.join(' ') || 'BT_SEL 0' };
    case '&out':
      return { type: 'out', action: args.join(' ') || 'OUT_TOG' };
    default:
      if (/^&[a-zA-Z0-9_]+$/.test(behavior) && args.length === 0) {
        return { type: 'macro', name: behavior.slice(1) };
      }
      return { type: 'raw', raw: cleaned };
  }
}

export function splitBindingsStream(streamText, defines = new Map()) {
  const normalized = streamText.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  // Split at each '&' behavior invocation while keeping paren-nested args intact
  const tokens = normalized.split(/(?=&[a-zA-Z0-9_]+)/).map((t) => t.trim()).filter(Boolean);
  return tokens.map((tok) => parseSingleBinding(tok, defines));
}

function findMatchingBrace(text, openBraceIdx) {
  let depth = 0;
  let inString = false;
  for (let i = openBraceIdx; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' && text[i - 1] !== '\\') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function extractBlock(text, blockNamePattern) {
  const re = new RegExp(blockNamePattern + '\\s*\\{', 'g');
  const m = re.exec(text);
  if (!m) return null;
  const openIdx = text.indexOf('{', m.index);
  const closeIdx = findMatchingBrace(text, openIdx);
  if (openIdx === -1 || closeIdx === -1) return null;
  return {
    full: text.slice(m.index, closeIdx + 1),
    body: text.slice(openIdx + 1, closeIdx),
    start: m.index,
    end: closeIdx + 1
  };
}

function extractChildNodes(bodyText) {
  const nodes = [];
  let i = 0;
  while (i < bodyText.length) {
    const openIdx = bodyText.indexOf('{', i);
    if (openIdx === -1) break;
    // Find header preceding '{' since previous ';' or '}' or start
    let headerStart = openIdx - 1;
    while (headerStart >= i && bodyText[headerStart] !== ';' && bodyText[headerStart] !== '}') {
      headerStart--;
    }
    const header = bodyText.slice(headerStart + 1, openIdx).trim();
    const closeIdx = findMatchingBrace(bodyText, openIdx);
    if (closeIdx === -1) break;
    const body = bodyText.slice(openIdx + 1, closeIdx);
    if (header) {
      const nameParts = header.split(':').map((s) => s.trim());
      nodes.push({ name: nameParts[nameParts.length - 1], rawHeader: header, body });
    }
    i = closeIdx + 1;
  }
  return nodes;
}

function parseProcessorStream(procText, ball, targetObj, defines = new Map()) {
  const tokens = procText.split(/(?=&[a-zA-Z0-9_]+)/).map((t) => t.trim()).filter(Boolean);
  let isScroll = false;
  let scalerMul = 1;
  let scalerDiv = 1;
  let hasZeroScaler = false;

  for (const tok of tokens) {
    if (tok.startsWith('&zip_xy_to_scroll_mapper')) {
      isScroll = true;
    } else if (tok.startsWith('&zip_xy_scaler') || tok.startsWith('&zip_scroll_scaler')) {
      const nums = tok.match(/-?\d+/g);
      if (nums && nums.length >= 2) {
        scalerMul = Number(nums[0]);
        scalerDiv = Math.max(1, Number(nums[1]));
        if (scalerMul === 0) hasZeroScaler = true;
      }
    } else if (tok.startsWith('&zip_xy_transform') && targetObj === ball) {
      ball.swapXY = tok.includes('INPUT_TRANSFORM_XY_SWAP');
      ball.invertX = tok.includes('INPUT_TRANSFORM_X_INVERT');
      ball.invertY = tok.includes('INPUT_TRANSFORM_Y_INVERT');
    } else if (tok.startsWith('&zip_scroll_transform') && targetObj === ball) {
      ball.scrollInvertX = tok.includes('INPUT_TRANSFORM_X_INVERT');
      ball.scrollInvertY = tok.includes('INPUT_TRANSFORM_Y_INVERT');
    } else if (tok.startsWith('&zip_temp_layer') && targetObj === ball) {
      const parts = tok.replace(/^&zip_temp_layer\s*/, '').trim().split(/\s+/).filter(Boolean);
      if (parts.length >= 2) {
        ball.autoMouse = {
          ...(ball.autoMouse || {}),
          enabled: true,
          layer: resolveLayerRef(parts[0], defines),
          timeoutMs: Number(parts[1]) || 800
        };
      }
    }
  }

  let mode = 'cursor';
  if (hasZeroScaler) mode = 'disabled';
  else if (isScroll) mode = 'scroll';
  else if (scalerMul < scalerDiv) mode = 'sniper';

  return { mode, scaleMul: scalerMul, scaleDiv: scalerDiv };
}

export function parseZmkConf(confText, targetConfig) {
  const parsed = { cpi: null, smoothScrolling: null };
  if (!confText) return parsed;
  const cpiMatch = /^\s*CONFIG_PMW3610_CPI\s*=\s*(\d+)/m.exec(confText);
  if (cpiMatch) {
    parsed.cpi = Number(cpiMatch[1]);
    if (targetConfig?.trackballs) {
      if (targetConfig.trackballs.right) targetConfig.trackballs.right.cpi = parsed.cpi;
      if (targetConfig.trackballs.left) targetConfig.trackballs.left.cpi = parsed.cpi;
    }
  }
  const smoothMatch = /^\s*CONFIG_ZMK_POINTING_SMOOTH_SCROLLING\s*=\s*([yn])/m.exec(confText);
  if (smoothMatch) {
    parsed.smoothScrolling = smoothMatch[1] === 'y';
    if (targetConfig?.trackballs) {
      targetConfig.trackballs.smoothScrolling = parsed.smoothScrolling;
    }
  }
  return parsed;
}

export function parseZmkKeymap(rawText) {
  const warnings = [];
  const defines = parseDefines(rawText);
  const clean = stripComments(rawText);

  const base = createStandardPreset();
  const layerColors = ['#7c6eff', '#38bdf8', '#34d399', '#fbbf24', '#f472b6', '#a78bfa', '#fb7185', '#2dd4bf'];

  // 1. Keymap layers
  const keymapBlock = extractBlock(clean, 'keymap');
  if (!keymapBlock) {
    throw new Error(L('keymap { ... }; ブロックが見つかりませんでした。有効なZMK .keymapファイルか確認してください。', 'No keymap { ... }; block was found. Check that this is a valid ZMK .keymap file.'));
  }

  const layerNodes = extractChildNodes(keymapBlock.body);
  if (layerNodes.length === 0) {
    throw new Error(L('keymap ブロック内にレイヤーが見つかりませんでした。', 'No layers were found in the keymap block.'));
  }

  const parsedLayers = layerNodes.map((node, idx) => {
    const labelMatch = /(?:label|display-name)\s*=\s*"([^"]+)"/.exec(node.body);
    const bindingsMatch = /bindings\s*=\s*<([\s\S]*?)>\s*;/.exec(node.body);
    const parsedBindings = bindingsMatch ? splitBindingsStream(bindingsMatch[1], defines) : [];
    const keyCount = layoutForKeyCount(parsedBindings.length).keys.length;
    if (parsedBindings.length !== keyCount) {
      warnings.push(
        L(`レイヤー ${idx} (${labelMatch?.[1] || node.name}): バインディング数が ${parsedBindings.length} 個です（${keyCount}キーに合わせて補正しました）。`, `Layer ${idx} (${labelMatch?.[1] || node.name}): has ${parsedBindings.length} bindings (adjusted to ${keyCount} keys).`)
      );
    }
    const normalized = Array.from({ length: keyCount }, (_, k) => parsedBindings[k] || { type: 'trans' });
    const rawName = (labelMatch?.[1] || node.name.replace(/_layer$/i, '') || `LAYER_${idx}`).toUpperCase();
    const shortName = rawName.replace(/^LAYER_(\d+)$/i, 'L$1').replace(/^DEFAULT$/i, 'BASE').slice(0, 6);
    return {
      name: rawName,
      short: shortName,
      color: layerColors[idx % layerColors.length],
      bindings: normalized
    };
  });
  base.layers = parsedLayers;

  // 2. Behavior settings (&mt)
  const mtBlock = extractBlock(clean, '&mt');
  if (mtBlock) {
    const tt = /tapping-term-ms\s*=\s*<(\d+)>/.exec(mtBlock.body);
    const qt = /quick-tap-ms\s*=\s*<(\d+)>/.exec(mtBlock.body);
    const fl = /flavor\s*=\s*"([^"]+)"/.exec(mtBlock.body);
    const ri = /require-prior-idle-ms\s*=\s*<(\d+)>/.exec(mtBlock.body);
    if (tt) base.behaviorSettings.tappingTermMs = Number(tt[1]);
    if (qt) base.behaviorSettings.quickTapMs = Number(qt[1]);
    if (fl) base.behaviorSettings.flavor = fl[1];
    if (ri) base.behaviorSettings.requirePriorIdleMs = Number(ri[1]);
  }

  // 3. Combos
  const combosBlock = extractBlock(clean, 'combos');
  if (combosBlock) {
    const comboNodes = extractChildNodes(combosBlock.body);
    base.combos = comboNodes.map((cNode, idx) => {
      const posMatch = /key-positions\s*=\s*<([^>]+)>/.exec(cNode.body);
      const binMatch = /bindings\s*=\s*<([^>]+)>/.exec(cNode.body);
      const toMatch = /timeout-ms\s*=\s*<(\d+)>/.exec(cNode.body);
      const layMatch = /layers\s*=\s*<([^>]+)>/.exec(cNode.body);
      const positions = posMatch ? posMatch[1].trim().split(/\s+/).map(Number).filter((n) => !Number.isNaN(n)) : [];
      const rawLayers = layMatch ? layMatch[1].trim().split(/\s+/).map((t) => resolveLayerRef(t, defines)) : [];
      const disabled = rawLayers.length === 1 && rawLayers[0] === 31;
      const layers = disabled ? [] : rawLayers;
      return {
        id: `combo_${idx}_${cNode.name}`,
        name: cNode.name,
        positions,
        binding: binMatch ? parseSingleBinding(binMatch[1], defines) : { type: 'kp', key: 'ESC' },
        timeoutMs: toMatch ? Number(toMatch[1]) : 50,
        layers,
        enabled: !disabled
      };
    });
  } else {
    base.combos = [];
  }

  // 4. Macros
  const macrosBlock = extractBlock(clean, 'macros');
  if (macrosBlock) {
    const macroNodes = extractChildNodes(macrosBlock.body);
    base.macros = macroNodes.map((mNode, idx) => {
      const binMatch = /bindings\s*=\s*([^;]+);/.exec(mNode.body);
      const steps = [];
      if (binMatch) {
        const chunks = binMatch[1].match(/<[^>]+>/g) || [];
        let curAction = 'tap';
        for (const chunk of chunks) {
          const inner = chunk.slice(1, -1).trim();
          if (inner === '&macro_tap') curAction = 'tap';
          else if (inner === '&macro_press') curAction = 'press';
          else if (inner === '&macro_release') curAction = 'release';
          else if (inner.startsWith('&macro_wait_time')) {
            const ms = Number(inner.match(/\d+/)?.[0] || 20);
            steps.push({ action: 'wait', ms });
          } else if (inner.startsWith('&kp ')) {
            steps.push({ action: curAction, key: normalizeKeycode(inner.slice(4).trim()) });
          }
        }
      }
      return {
        id: `macro_${idx}_${mNode.name}`,
        name: mNode.name,
        steps
      };
    });
  } else {
    base.macros = [];
  }

  // 5. Trackball input-listeners & zip_temp_layer excluded-positions
  const parsedMeta = {
    foundMtSettings: Boolean(mtBlock),
    foundCombos: Boolean(combosBlock),
    foundMacros: Boolean(macrosBlock),
    foundTrackballListeners: 0
  };

  let excludedPositions = null;
  const tempLayerBlock = extractBlock(clean, '&zip_temp_layer');
  if (tempLayerBlock) {
    const exMatch = /excluded-positions\s*=\s*<([^>]+)>/.exec(tempLayerBlock.body);
    if (exMatch) {
      excludedPositions = exMatch[1].trim().split(/\s+/).map(Number).filter((n) => !Number.isNaN(n));
    }
  }

  const listenerEntries = [];
  const refMatches = [...clean.matchAll(/&([a-zA-Z0-9_]*(?:trackball|tball|tb|ball|pmw3610|glidepoint|pointing|listener)[a-zA-Z0-9_]*)\s*\{/gi)];
  for (const m of refMatches) {
    const nodeName = m[1];
    if (/^zip_/i.test(nodeName)) continue;
    const openIdx = clean.indexOf('{', m.index);
    const closeIdx = findMatchingBrace(clean, openIdx);
    if (closeIdx === -1) continue;
    const body = clean.slice(openIdx + 1, closeIdx);
    if (!/input-processors|compatible\s*=\s*"zmk,input-listener"/.test(body)) continue;
    listenerEntries.push({ nodeName, body });
  }

  // 5b. Also parse zmk,input-processor-runtime definitions if referenced by input-listeners
  const ripNodes = new Map();
  const ripRegex = /([a-zA-Z0-9_]+)\s*:\s*[a-zA-Z0-9_]+\s*\{([\s\S]*?compatible\s*=\s*"zmk,input-processor-runtime"[\s\S]*?)\}\s*;/g;
  let rm;
  while ((rm = ripRegex.exec(clean)) !== null) {
    ripNodes.set(rm[1], rm[2]);
  }

  for (const { nodeName, body } of listenerEntries) {
    parsedMeta.foundTrackballListeners++;
    const side = /left|_l\b/i.test(nodeName) ? 'left' : 'right';
    const ball = base.trackballs[side];
    ball.listenerNode = nodeName;
    ball.enabled = true;
    ball.swapXY = false;
    ball.invertX = false;
    ball.invertY = false;
    ball.scrollInvertX = false;
    ball.scrollInvertY = false;
    ball.layerOverrides = {};

    const topBody = body.replace(/[a-zA-Z0-9_]+\s*\{[\s\S]*?\}\s*;/g, '');
    const topProcMatch = /input-processors\s*=\s*([^;]+);/i.exec(topBody);
    if (topProcMatch) {
      const procExpr = topProcMatch[1];
      const refMatches = [...procExpr.matchAll(/&([a-zA-Z0-9_]+)/g)].map((m) => m[1]);
      const ripRefName = refMatches.find((name) => ripNodes.has(name));
      if (ripRefName) {
        const ripBody = ripNodes.get(ripRefName);
        const mul = Number(/scale-multiplier\s*=\s*<(\d+)>/i.exec(ripBody)?.[1] ?? 1);
        const div = Math.max(1, Number(/scale-divisor\s*=\s*<(\d+)>/i.exec(ripBody)?.[1] ?? 1));
        const rot = Number(/rotation-degrees\s*=\s*<(-?\d+)>/i.exec(ripBody)?.[1] ?? 0);
        const isScroll = /\bxy-to-scroll-enabled\s*;/.test(ripBody);
        ball.rotationDegrees = rot;
        ball.swapXY = /\bxy-swap-enabled\s*;/.test(ripBody) || /INPUT_TRANSFORM_XY_SWAP/.test(procExpr);
        ball.invertX = /\bx-invert\s*;/.test(ripBody);
        ball.invertY = /\by-invert\s*;/.test(ripBody);
        ball.defaultMode = isScroll ? 'scroll' : 'cursor';
        if (isScroll) {
          ball.scrollScaleMul = mul;
          ball.scrollScaleDiv = div;
        } else {
          ball.cursorScaleMul = mul;
          ball.cursorScaleDiv = div;
        }
        const tempEnabled = /\btemp-layer-enabled\s*;/.test(ripBody);
        const tempLay = resolveLayerRef(/temp-layer\s*=\s*<([^>]+)>/i.exec(ripBody)?.[1], defines);
        const tempTo = Number(/temp-layer-deactivation-delay-ms\s*=\s*<(\d+)>/i.exec(ripBody)?.[1] ?? 600);
        ball.autoMouse = {
          ...(ball.autoMouse || {}),
          enabled: tempEnabled,
          layer: tempLay,
          timeoutMs: tempTo
        };
      } else {
        ball.autoMouse.enabled = false;
        const parsed = parseProcessorStream(procExpr.replace(/[<>]/g, ' '), ball, ball, defines);
        ball.defaultMode = parsed.mode;
        if (parsed.mode === 'scroll') {
          ball.scrollScaleMul = parsed.scaleMul;
          ball.scrollScaleDiv = parsed.scaleDiv;
        } else if (parsed.mode === 'sniper') {
          ball.sniperScaleMul = parsed.scaleMul;
          ball.sniperScaleDiv = parsed.scaleDiv;
        } else if (parsed.mode === 'cursor') {
          ball.cursorScaleMul = parsed.scaleMul;
          ball.cursorScaleDiv = parsed.scaleDiv;
        }
      }
    }
    if (excludedPositions && ball.autoMouse) {
      ball.autoMouse.excludedPositions = [...excludedPositions];
    }

    const childNodes = extractChildNodes(body);
    for (const cNode of childNodes) {
      const layMatch = /layers\s*=\s*<([^>]+)>/.exec(cNode.body);
      const procMatch = /input-processors\s*=\s*<([^>]+)>/.exec(cNode.body);
      if (layMatch && procMatch) {
        const layerNums = layMatch[1].trim().split(/\s+/).map((t) => resolveLayerRef(t, defines));
        const parsed = parseProcessorStream(procMatch[1], ball, {}, defines);
        for (const lIdx of layerNums) {
          ball.layerOverrides[lIdx] = parsed;
        }
      }
    }
  }

  return { config: base, warnings, parsedMeta };
}
