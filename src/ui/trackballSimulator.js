/**
 * Interactive Trackball Simulator Pad
 * Lets the user test how cursor scaling, scroll mapping, and axis transforms feel.
 */

import { getEffectiveTrackballMode } from '../trackball/trackballConfig.js';

export function attachTrackballSimulator(containerEl, ball, layerIndex, onAutoMouseTrigger) {
  if (!containerEl || !ball) return;

  const eff = getEffectiveTrackballMode(ball, layerIndex);
  const scale = (Number(eff.scaleMul) || 1) / Math.max(1, Number(eff.scaleDiv) || 1);
  const cpiRatio = (Number(ball.cpi) || 800) / 800;

  let cursorX = 50; // percentage
  let cursorY = 50;
  let scrollAccum = 0;
  let dragging = false;
  let lastClientX = 0;
  let lastClientY = 0;

  const cursorEl = containerEl.querySelector('.sim-cursor');
  const hudEl = containerEl.querySelector('.sim-hud-val');

  const updateHud = (dx = 0, dy = 0) => {
    if (cursorEl) {
      cursorEl.style.left = `${cursorX}%`;
      cursorEl.style.top = `${cursorY}%`;
    }
    if (hudEl) {
      if (eff.mode === 'scroll') {
        hudEl.textContent = `Scroll: ${scrollAccum.toFixed(0)} ticks (scale ${eff.scaleMul}/${eff.scaleDiv})`;
      } else if (eff.mode === 'disabled') {
        hudEl.textContent = `Disabled (scale 0/1)`;
      } else {
        hudEl.textContent = `Pos: (${cursorX.toFixed(0)}%, ${cursorY.toFixed(0)}%) Δ(${dx.toFixed(1)}, ${dy.toFixed(1)})`;
      }
    }
  };

  const handleMove = (clientX, clientY) => {
    const rawDx = clientX - lastClientX;
    const rawDy = clientY - lastClientY;
    lastClientX = clientX;
    lastClientY = clientY;

    if (eff.mode === 'disabled') {
      updateHud(0, 0);
      return;
    }

    let dx = ball.swapXY ? rawDy : rawDx;
    let dy = ball.swapXY ? rawDx : rawDy;

    const rotDeg = Number(ball.rotationDegrees) || 0;
    if (rotDeg !== 0) {
      const rad = (rotDeg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const rdx = dx * cos - dy * sin;
      const rdy = dx * sin + dy * cos;
      dx = rdx;
      dy = rdy;
    }

    const isScroll = eff.mode === 'scroll';
    const invX = isScroll ? Boolean(ball.invertX) !== Boolean(ball.scrollInvertX) : Boolean(ball.invertX);
    const invY = isScroll ? Boolean(ball.invertY) !== Boolean(ball.scrollInvertY) : Boolean(ball.invertY);

    if (invX) dx = -dx;
    if (invY) dy = -dy;

    const gain = scale * cpiRatio;
    dx *= gain;
    dy *= gain;

    if (isScroll) {
      scrollAccum += dy;
    } else {
      cursorX = Math.max(4, Math.min(96, cursorX + dx * 0.35));
      cursorY = Math.max(6, Math.min(94, cursorY + dy * 0.55));
      if (ball.autoMouse?.enabled && typeof onAutoMouseTrigger === 'function') {
        onAutoMouseTrigger(ball.autoMouse.layer, ball.autoMouse.timeoutMs);
      }
    }
    updateHud(dx, dy);
  };

  containerEl.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastClientX = e.clientX;
    lastClientY = e.clientY;
    containerEl.setPointerCapture(e.pointerId);
  });

  containerEl.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    handleMove(e.clientX, e.clientY);
  });

  const endDrag = () => {
    dragging = false;
  };
  containerEl.addEventListener('pointerup', endDrag);
  containerEl.addEventListener('pointercancel', endDrag);

  updateHud(0, 0);
}
