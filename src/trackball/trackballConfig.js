/**
 * Dual Trackball Configuration Model & ZMK Input-Processor Helpers
 */

export const TRACKBALL_MODES = [
  { id: 'cursor',   ja: 'カーソル移動', en: 'Cursor',   color: '#38bdf8' },
  { id: 'scroll',   ja: 'スクロール',   en: 'Scroll',   color: '#34d399' },
  { id: 'sniper',   ja: '精密 (低速)',  en: 'Sniper',   color: '#fbbf24' },
  { id: 'disabled', ja: '無効',         en: 'Disabled', color: '#64748b' }
];

export const TRACKBALL_LAYER_MODES = [
  { id: 'inherit',  ja: '基本設定を継承', en: 'Inherit' },
  ...TRACKBALL_MODES
];

export function createDefaultTrackball(side) {
  const isLeft = side === 'left';
  return {
    side,
    enabled: true,
    listenerNode: isLeft ? 'trackball_left_listener' : 'trackball_right_listener',
    deviceNode: isLeft ? 'trackball_left' : 'trackball_right',
    sensorDriver: 'pmw3610',
    cpi: isLeft ? 600 : 800,
    rotationDegrees: 0,
    swapXY: false,
    invertX: false,
    invertY: false,
    defaultMode: isLeft ? 'scroll' : 'cursor',
    cursorScaleMul: 1,
    cursorScaleDiv: 1,
    sniperScaleMul: 1,
    sniperScaleDiv: 3,
    scrollScaleMul: 1,
    scrollScaleDiv: 6,
    scrollInvertX: false,
    scrollInvertY: true,
    autoMouse: {
      enabled: !isLeft,
      layer: 3,
      timeoutMs: 800,
      excludedPositions: [36, 37, 38, 39]
    },
    layerOverrides: isLeft
      ? {
          2: { mode: 'cursor', scaleMul: 1, scaleDiv: 1 }
        }
      : {
          1: { mode: 'scroll', scaleMul: 1, scaleDiv: 6 },
          2: { mode: 'sniper', scaleMul: 1, scaleDiv: 3 }
        }
  };
}

export function createDefaultTrackballs() {
  return {
    placement: 'bottom-gap', // 'bottom-gap' | 'inner-upper' | 'thumb-inner'
    smoothScrolling: true,
    left: createDefaultTrackball('left'),
    right: createDefaultTrackball('right')
  };
}

export function getEffectiveTrackballMode(ball, layerIndex) {
  if (!ball || !ball.enabled) {
    return { mode: 'disabled', scaleMul: 1, scaleDiv: 1, inherited: false };
  }
  const ov = ball.layerOverrides?.[layerIndex];
  if (ov && ov.mode && ov.mode !== 'inherit') {
    return {
      mode: ov.mode,
      scaleMul: ov.scaleMul ?? defaultMulForMode(ball, ov.mode),
      scaleDiv: ov.scaleDiv ?? defaultDivForMode(ball, ov.mode),
      inherited: false
    };
  }
  return {
    mode: ball.defaultMode || 'cursor',
    scaleMul: defaultMulForMode(ball, ball.defaultMode),
    scaleDiv: defaultDivForMode(ball, ball.defaultMode),
    inherited: true
  };
}

export function defaultMulForMode(ball, mode) {
  if (mode === 'scroll') return ball.scrollScaleMul ?? 1;
  if (mode === 'sniper') return ball.sniperScaleMul ?? 1;
  return ball.cursorScaleMul ?? 1;
}

export function defaultDivForMode(ball, mode) {
  if (mode === 'scroll') return ball.scrollScaleDiv ?? 6;
  if (mode === 'sniper') return ball.sniperScaleDiv ?? 3;
  return ball.cursorScaleDiv ?? 1;
}

export function buildTransformFlags(ball, isScroll = false) {
  const flags = [];
  if (ball.swapXY) flags.push('INPUT_TRANSFORM_XY_SWAP');
  const invX = isScroll ? Boolean(ball.invertX) !== Boolean(ball.scrollInvertX) : Boolean(ball.invertX);
  const invY = isScroll ? Boolean(ball.invertY) !== Boolean(ball.scrollInvertY) : Boolean(ball.invertY);
  if (invX) flags.push('INPUT_TRANSFORM_X_INVERT');
  if (invY) flags.push('INPUT_TRANSFORM_Y_INVERT');
  return flags;
}

export function buildProcessorList(ball, mode, scaleMul, scaleDiv, includeAutoMouse = false) {
  if (mode === 'disabled') {
    return ['&zip_xy_scaler 0 1'];
  }
  const processors = [];
  const isScroll = mode === 'scroll';
  const flags = buildTransformFlags(ball, isScroll);

  if (flags.length > 0) {
    const flagExpr = flags.length === 1 ? flags[0] : `(${flags.join(' | ')})`;
    if (isScroll) {
      processors.push(`&zip_xy_to_scroll_mapper`);
      processors.push(`&zip_scroll_transform ${flagExpr}`);
    } else {
      processors.push(`&zip_xy_transform ${flagExpr}`);
    }
  } else if (isScroll) {
    processors.push(`&zip_xy_to_scroll_mapper`);
  }

  const mul = Math.max(0, Number(scaleMul) || 1);
  const div = Math.max(1, Number(scaleDiv) || 1);
  if (mul !== 1 || div !== 1) {
    processors.push(isScroll ? `&zip_scroll_scaler ${mul} ${div}` : `&zip_xy_scaler ${mul} ${div}`);
  }

  if (includeAutoMouse && !isScroll && ball.autoMouse?.enabled) {
    processors.push(`&zip_temp_layer ${ball.autoMouse.layer ?? 3} ${ball.autoMouse.timeoutMs ?? 800}`);
  }

  return processors;
}
