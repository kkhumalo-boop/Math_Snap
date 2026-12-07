/**
 * Interactive pen & highlighter drawing and stroke eraser across the unified
 * multi-sheet #inkCanvas.
 */

import { state, uid, currentPage } from '../core/state.js';
import { bus, EVENTS } from '../core/events.js';
import { pushHistory } from '../core/history.js';
import {
  getUnifiedStackLayout,
  sheetToStageCoords,
  stageToSheetCoords,
  setActivePage,
} from '../io/pageManager.js';
import { drawStroke } from '../engines/strokeRenderer.js';
import { screenToPaper } from './viewport.js';

function toStageStroke(pageIdx, stroke) {
  return {
    ...stroke,
    points: (stroke.points || []).map((pt) => sheetToStageCoords(pageIdx, pt.x, pt.y)),
  };
}

/**
 * Redraw all saved strokes across all combined sheets plus any active stroke.
 */
export function renderInk() {
  const inkCanvas = document.getElementById('inkCanvas');
  if (!state.pages.length || !inkCanvas) return;
  const ctx = inkCanvas.getContext('2d');
  ctx.clearRect(0, 0, inkCanvas.width, inkCanvas.height);

  state.pages.forEach((p, pageIdx) => {
    for (const el of p.elements) {
      if (el.type === 'stroke' && el.visible !== false) {
        drawStroke(ctx, toStageStroke(pageIdx, el));
      }
    }
  });

  if (state.activeStroke) {
    drawStroke(ctx, state.activeStroke);
  }
}

/**
 * Erase the first stroke within eraser radius of stage point (sx, sy) across any sheet.
 * @param {number} sx
 * @param {number} sy
 */
export function eraseAt(sx, sy) {
  if (!state.pages.length) return;
  const rad = 18 / state.zoom;
  for (let pageIdx = 0; pageIdx < state.pages.length; pageIdx++) {
    const p = state.pages[pageIdx];
    const idx = p.elements.findIndex((el) => {
      if (el.type !== 'stroke') return false;
      return (el.points || []).some((q) => {
        const sp = sheetToStageCoords(pageIdx, q.x, q.y);
        return Math.hypot(sp.x - sx, sp.y - sy) <= rad;
      });
    });
    if (idx !== -1) {
      p.elements.splice(idx, 1);
      setActivePage(pageIdx, { scrollIntoView: false });
      pushHistory();
      renderInk();
      return;
    }
  }
}

/**
 * Begin a new pen/highlighter stroke at stage coordinate (sx, sy).
 * @param {number} sx
 * @param {number} sy
 */
export function startStrokeAt(sx, sy) {
  const loc = stageToSheetCoords(sx, sy);
  setActivePage(loc.pageIdx, { scrollIntoView: false });
  state.activeStroke = {
    id: uid(),
    type: 'stroke',
    _pageIdx: loc.pageIdx,
    highlighter: state.highlighterMode,
    color: state.inkColor,
    width: state.inkWidth,
    points: [{ x: sx, y: sy }],
  };
  renderInk();
}

/**
 * Append a point (or snap to straight line when Shift is held) to the active stroke.
 * @param {number} sx
 * @param {number} sy
 * @param {boolean} [straightLine=false]
 */
export function moveStrokeTo(sx, sy, straightLine = false) {
  if (!state.activeStroke) return;
  if (straightLine && state.activeStroke.points.length > 0) {
    state.activeStroke.points = [state.activeStroke.points[0], { x: sx, y: sy }];
  } else {
    state.activeStroke.points.push({ x: sx, y: sy });
  }
  renderInk();
}

/**
 * Commit the active stroke into the target sheet's elements in local coordinates.
 */
export function finishStroke() {
  if (!state.activeStroke || !state.pages.length) return;
  const firstPt = state.activeStroke.points[0] || { x: 0, y: 0 };
  const targetLoc = stageToSheetCoords(firstPt.x, firstPt.y);
  const p = state.pages[targetLoc.pageIdx] || currentPage();
  if (!p) return;

  const { offsets } = getUnifiedStackLayout();
  const off = offsets[targetLoc.pageIdx] || { x: 0, y: 0 };
  const localStroke = {
    id: state.activeStroke.id,
    type: 'stroke',
    visible: true,
    highlighter: state.activeStroke.highlighter,
    color: state.activeStroke.color,
    width: state.activeStroke.width,
    points: state.activeStroke.points.map((pt) => ({
      x: Math.max(0, Math.min(p.width, pt.x - off.x)),
      y: Math.max(0, Math.min(p.height, pt.y - off.y)),
    })),
  };

  p.elements.push(localStroke);
  state.activeStroke = null;
  pushHistory();
  renderInk();
}

/**
 * Initialize ink canvas bus subscriptions.
 */
export function initInkLayer() {
  bus.on(EVENTS.RENDER_INK, renderInk);
  bus.on(EVENTS.RENDER_ALL, renderInk);

  const inkCanvas = document.getElementById('inkCanvas');
  if (inkCanvas) {
    inkCanvas.addEventListener('pointermove', (e) => {
      if (!state.activeStroke) return;
      const pt = screenToPaper(e.clientX, e.clientY);
      moveStrokeTo(pt.x, pt.y, e.shiftKey);
    });
  }
}
