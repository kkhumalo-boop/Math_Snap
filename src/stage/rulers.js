/**
 * High-DPI architectural drafting rulers synced to zoom, pan, and unified
 * multi-sheet stack bounds (no moving cursor arrows).
 */

import { state } from '../core/state.js';
import { bus, EVENTS } from '../core/events.js';
import { getUnifiedStackLayout } from '../io/pageManager.js';

/**
 * Redraw both horizontal and vertical high-DPI pixel rulers.
 */
export function renderRulers() {
  if (!state.showRulers) return;
  const rulerTopCanvas = document.getElementById('rulerTopCanvas');
  const rulerLeftCanvas = document.getElementById('rulerLeftCanvas');
  if (!rulerTopCanvas || !rulerLeftCanvas) return;

  const cs = getComputedStyle(document.documentElement);
  const fg = cs.getPropertyValue('--ruler-fg').trim() || '#666E6A';
  const paperBand = cs.getPropertyValue('--ruler-paper-band').trim() || 'rgba(201,147,30,0.1)';
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const layout = state.pages.length ? getUnifiedStackLayout() : null;

  const step = state.zoom < 0.35 ? 200 : state.zoom < 0.75 ? 100 : 50;
  const subStep = step / 5;

  // --- TOP RULER ---
  const tw = rulerTopCanvas.clientWidth || 100;
  const th = 22;
  if (rulerTopCanvas.width !== Math.round(tw * dpr) || rulerTopCanvas.height !== Math.round(th * dpr)) {
    rulerTopCanvas.width = Math.round(tw * dpr);
    rulerTopCanvas.height = Math.round(th * dpr);
  }
  const tctx = rulerTopCanvas.getContext('2d');
  tctx.save();
  tctx.scale(dpr, dpr);
  tctx.clearRect(0, 0, tw, th);

  if (layout) {
    const x0 = state.panX;
    const x1 = state.panX + layout.totalWidth * state.zoom;
    tctx.fillStyle = paperBand;
    tctx.fillRect(Math.max(0, x0), 0, Math.max(0, Math.min(tw, x1) - Math.max(0, x0)), th);
  }

  tctx.strokeStyle = fg;
  tctx.fillStyle = fg;
  tctx.lineWidth = 1;
  tctx.font = '600 8.5px "Space Mono", monospace';
  const startX = Math.floor((-state.panX / state.zoom) / subStep) * subStep;
  const endX = Math.ceil(((tw - state.panX) / state.zoom) / subStep) * subStep;
  tctx.beginPath();
  for (let x = startX; x <= endX; x += subStep) {
    const sx = Math.round(x * state.zoom + state.panX) + 0.5;
    if (sx < 0 || sx > tw) continue;
    const isMajor = Math.abs(x % step) < 1e-4;
    tctx.moveTo(sx, isMajor ? 12 : 17);
    tctx.lineTo(sx, th);
    if (isMajor) {
      tctx.fillText(String(Math.round(x)), sx + 3, 9.5);
    }
  }
  tctx.stroke();
  tctx.restore();

  // --- LEFT RULER ---
  const lw = 22;
  const lh = rulerLeftCanvas.clientHeight || 100;
  if (rulerLeftCanvas.width !== Math.round(lw * dpr) || rulerLeftCanvas.height !== Math.round(lh * dpr)) {
    rulerLeftCanvas.width = Math.round(lw * dpr);
    rulerLeftCanvas.height = Math.round(lh * dpr);
  }
  const lctx = rulerLeftCanvas.getContext('2d');
  lctx.save();
  lctx.scale(dpr, dpr);
  lctx.clearRect(0, 0, lw, lh);

  if (layout) {
    lctx.fillStyle = paperBand;
    for (const off of layout.offsets) {
      const y0 = state.panY + off.y * state.zoom;
      const y1 = state.panY + (off.y + off.height) * state.zoom;
      const cy0 = Math.max(0, y0);
      const cy1 = Math.min(lh, y1);
      if (cy1 > cy0) {
        lctx.fillRect(0, cy0, lw, cy1 - cy0);
      }
    }
  }

  lctx.strokeStyle = fg;
  lctx.fillStyle = fg;
  lctx.lineWidth = 1;
  lctx.font = '600 8px "Space Mono", monospace';
  const startY = Math.floor((-state.panY / state.zoom) / subStep) * subStep;
  const endY = Math.ceil(((lh - state.panY) / state.zoom) / subStep) * subStep;
  lctx.beginPath();
  for (let y = startY; y <= endY; y += subStep) {
    const sy = Math.round(y * state.zoom + state.panY) + 0.5;
    if (sy < 0 || sy > lh) continue;
    const isMajor = Math.abs(y % step) < 1e-4;
    lctx.moveTo(isMajor ? 12 : 17, sy);
    lctx.lineTo(lw, sy);
    if (isMajor) {
      lctx.save();
      lctx.translate(9, sy + 3);
      lctx.rotate(-Math.PI / 2);
      lctx.fillText(String(Math.round(y)), 0, 0);
      lctx.restore();
    }
  }
  lctx.stroke();
  lctx.restore();
}

/**
 * Subscribe rulers to window resize and bus events.
 */
export function initRulers() {
  window.addEventListener('resize', renderRulers);
  bus.on(EVENTS.RENDER_RULERS, renderRulers);
  bus.on(EVENTS.VIEWPORT_CHANGED, renderRulers);
  renderRulers();
}
