/**
 * Drafting mat camera controller for the unified multi-sheet workspace:
 * zoom, pan, pinch-to-zoom, fit-to-workspace, screen-to-stage coordinate
 * conversion, and live cursor telemetry.
 */

import { state, currentPage } from '../core/state.js';
import { bus, EVENTS } from '../core/events.js';
import { getUnifiedStackLayout, setActivePage } from '../io/pageManager.js';
import { renderRulers } from './rulers.js';

function syncActiveSheetFromPan() {
  if (!state.pages.length) return;
  const viewport = document.getElementById('viewport');
  if (!viewport) return;
  const rect = viewport.getBoundingClientRect();
  const focusStageY = (rect.height * 0.38 - state.panY) / state.zoom;
  const { offsets } = getUnifiedStackLayout();
  let bestIdx = state.currentPageIdx >= 0 ? state.currentPageIdx : 0;
  for (const off of offsets) {
    if (focusStageY >= off.y - 28) {
      bestIdx = off.idx;
    }
  }
  if (bestIdx !== state.currentPageIdx) {
    setActivePage(bestIdx, { scrollIntoView: false });
  }
}

/**
 * Apply state.panX, state.panY, and state.zoom to #paperStage and update HUD.
 */
export function applyTransform() {
  if (!state.pages.length) return;
  const { totalWidth, totalHeight } = getUnifiedStackLayout();
  const paperStage = document.getElementById('paperStage');
  const btnZoomReset = document.getElementById('btnZoomReset');
  if (paperStage) {
    paperStage.style.width = totalWidth + 'px';
    paperStage.style.height = totalHeight + 'px';
    paperStage.style.transform = `translate3d(${state.panX}px, ${state.panY}px, 0) scale(${state.zoom})`;
  }
  if (btnZoomReset) {
    btnZoomReset.textContent = Math.round(state.zoom * 100) + '%';
  }
  syncActiveSheetFromPan();
  renderRulers();
  bus.emit(EVENTS.VIEWPORT_CHANGED, { zoom: state.zoom, panX: state.panX, panY: state.panY });
}

/**
 * Zoom smoothly while keeping the point under (clientX, clientY) anchored on screen.
 * @param {number} targetZoom
 * @param {number} clientX
 * @param {number} clientY
 */
export function zoomAtScreenPoint(targetZoom, clientX, clientY) {
  const viewport = document.getElementById('viewport');
  if (!state.pages.length || !viewport) return;
  const rect = viewport.getBoundingClientRect();
  const vx = clientX - rect.left;
  const vy = clientY - rect.top;
  const clamped = Math.max(0.12, Math.min(4.0, targetZoom));
  const ratio = clamped / state.zoom;
  state.panX = vx - (vx - state.panX) * ratio;
  state.panY = vy - (vy - state.panY) * ratio;
  state.zoom = clamped;
  applyTransform();
}

/**
 * Scale and center the unified workspace cleanly inside #viewport.
 */
export function fitPageToViewport() {
  const p = currentPage();
  const viewport = document.getElementById('viewport');
  if (!p || !viewport) return;
  const rect = viewport.getBoundingClientRect();
  const pad = 56;
  const { totalWidth, offsets } = getUnifiedStackLayout();
  const fitW = (rect.width - pad) / totalWidth;
  const fitH = (rect.height - pad) / p.height;
  const z = Math.min(fitW, fitH, 1.0);
  state.zoom = Math.max(0.12, z);
  state.panX = Math.max(16, (rect.width - totalWidth * state.zoom) / 2);
  const off = offsets[state.currentPageIdx] || { y: 0 };
  state.panY = 36 - off.y * state.zoom;
  applyTransform();
}

/**
 * Convert browser client coordinates into unscaled stage-pixel coordinates.
 * @param {number} clientX
 * @param {number} clientY
 * @returns {{ x: number, y: number }}
 */
export function screenToPaper(clientX, clientY) {
  const viewport = document.getElementById('viewport');
  const rect = viewport ? viewport.getBoundingClientRect() : { left: 0, top: 0 };
  return {
    x: (clientX - rect.left - state.panX) / state.zoom,
    y: (clientY - rect.top - state.panY) / state.zoom,
  };
}

/**
 * Bind wheel zoom/pan, Space/middle-click drag pan, 2-finger pinch, and cursor telemetry.
 */
export function initViewport() {
  const viewport = document.getElementById('viewport');
  const teleCoords = document.getElementById('teleCoords');
  if (!viewport) return;

  viewport.addEventListener('pointermove', (e) => {
    if (state.pages.length) {
      const pt = screenToPaper(e.clientX, e.clientY);
      if (teleCoords) {
        const rx = String(Math.round(pt.x)).padStart(4, ' ');
        const ry = String(Math.round(pt.y)).padStart(4, ' ');
        teleCoords.textContent = `X ${rx} · Y ${ry}`;
      }
    }
    if (state.panGesture) {
      state.panX = state.panGesture.px + (e.clientX - state.panGesture.sx);
      state.panY = state.panGesture.py + (e.clientY - state.panGesture.sy);
      applyTransform();
    }
  });

  viewport.addEventListener(
    'wheel',
    (e) => {
      if (!state.pages.length) return;
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        zoomAtScreenPoint(state.zoom * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY);
      } else {
        state.panX -= e.deltaX;
        state.panY -= e.deltaY;
        applyTransform();
      }
    },
    { passive: false }
  );

  viewport.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        if (state.activeStroke) {
          state.activeStroke = null;
          bus.emit(EVENTS.RENDER_INK);
        }
        const [t1, t2] = e.touches;
        state.pinchGesture = {
          dist: Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY) || 1,
          midX: (t1.clientX + t2.clientX) / 2,
          midY: (t1.clientY + t2.clientY) / 2,
          startZoom: state.zoom,
          startPanX: state.panX,
          startPanY: state.panY,
        };
      }
    },
    { passive: false }
  );

  viewport.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length === 2 && state.pinchGesture) {
        e.preventDefault();
        const [t1, t2] = e.touches;
        const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY) || 1;
        const midX = (t1.clientX + t2.clientX) / 2;
        const midY = (t1.clientY + t2.clientY) / 2;
        const rect = viewport.getBoundingClientRect();
        const newZoom = Math.max(0.12, Math.min(4.0, state.pinchGesture.startZoom * (dist / state.pinchGesture.dist)));
        const scaleRatio = newZoom / state.pinchGesture.startZoom;
        state.zoom = newZoom;
        state.panX = midX - rect.left - (state.pinchGesture.midX - rect.left - state.pinchGesture.startPanX) * scaleRatio;
        state.panY = midY - rect.top - (state.pinchGesture.midY - rect.top - state.pinchGesture.startPanY) * scaleRatio;
        applyTransform();
      }
    },
    { passive: false }
  );

  viewport.addEventListener('touchend', (e) => {
    if (e.touches.length < 2) state.pinchGesture = null;
  });

  viewport.addEventListener('pointerdown', (e) => {
    if (state.spaceHeld || e.button === 1) {
      e.preventDefault();
      state.panGesture = { sx: e.clientX, sy: e.clientY, px: state.panX, py: state.panY };
      viewport.setPointerCapture(e.pointerId);
    }
  });

  viewport.addEventListener('pointerup', () => {
    state.panGesture = null;
  });
}
