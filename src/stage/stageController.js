/**
 * Main drafting stage controller: dispatches pointer taps/drags on #paperStage
 * in the unified multi-sheet workspace, spawns math/graph/text elements on the
 * targeted sheet, and handles double-click spawn.
 */

import { state, uid, currentPage, selectedElement } from '../core/state.js';
import { bus, EVENTS } from '../core/events.js';
import { pushHistory } from '../core/history.js';
import { showToast } from '../core/toast.js';
import { stageToSheetCoords, setActivePage } from '../io/pageManager.js';
import { createGraphWidget } from '../engines/graphCache.js';
import { screenToPaper } from './viewport.js';
import { startStrokeAt, moveStrokeTo, finishStroke, eraseAt } from './inkLayer.js';
import { renderOverlays } from './overlayLayer.js';

function resolveTargetPage(stageX, stageY) {
  if (!state.pages.length) return null;
  const loc = stageToSheetCoords(stageX, stageY);
  const pageIdx = loc.pageIdx;
  setActivePage(pageIdx, { scrollIntoView: false });
  return { page: state.pages[pageIdx], pageIdx, lx: loc.x, ly: loc.y };
}

/**
 * Spawn a new equation overlay element at unified stage coordinates (sx, sy) and select it.
 * @param {number} sx
 * @param {number} sy
 * @returns {import('../core/contracts.js').MathElement | null}
 */
export function spawnMathAt(sx, sy) {
  if (!state.pages.length) {
    showToast('IMPORT A PDF/IMAGE OR ADD A SHEET FIRST');
    return null;
  }
  const target = resolveTargetPage(sx, sy) || {
    page: currentPage(),
    pageIdx: state.currentPageIdx,
    lx: Math.max(0, sx),
    ly: Math.max(0, sy),
  };
  const p = target.page;
  const el = {
    id: uid(),
    type: 'math',
    visible: true,
    x: Math.round(Math.max(0, Math.min(p.width - 120, target.lx))),
    y: Math.round(Math.max(0, Math.min(p.height - 60, target.ly))),
    latex: '',
    color: state.defaultColor,
    fontSize: state.defaultFontSize,
    bgMode: state.defaultBg,
  };
  p.elements.push(el);
  state.selectedId = el.id;
  state.studioHidden = false;
  pushHistory();
  bus.emit(EVENTS.TOOL_CHANGED, { tool: 'select', keepSel: true });
  renderOverlays();
  bus.emit(EVENTS.STUDIO_SYNC, { syncFieldValue: true });
  setTimeout(() => {
    const mf = document.getElementById('mathField');
    if (!mf) return;
    mf.focus();
    if (typeof mf.executeCommand === 'function') {
      mf.executeCommand('moveToMathfieldEnd');
    }
  }, 30);
  return el;
}

/**
 * Spawn a new 2D or 3D graph overlay element at unified stage coordinates (sx, sy) and select it.
 * @param {number} sx
 * @param {number} sy
 * @param {'2d' | '3d'} [dim='2d']
 * @returns {import('../core/contracts.js').GraphElement | null}
 */
export function spawnGraphAt(sx, sy, dim = '2d') {
  if (!state.pages.length) {
    showToast('IMPORT A PDF/IMAGE OR ADD A SHEET FIRST');
    return null;
  }
  const target = resolveTargetPage(sx, sy) || {
    page: currentPage(),
    pageIdx: state.currentPageIdx,
    lx: Math.max(0, sx),
    ly: Math.max(0, sy),
  };
  const p = target.page;
  const g = createGraphWidget(
    Math.max(0, Math.min(p.width - 340, target.lx)),
    Math.max(0, Math.min(p.height - 260, target.ly)),
    dim
  );
  p.elements.push(g);
  state.selectedId = g.id;
  state.studioHidden = false;
  pushHistory();
  bus.emit(EVENTS.TOOL_CHANGED, { tool: 'select', keepSel: true });
  renderOverlays();
  bus.emit(EVENTS.STUDIO_SYNC, { syncFieldValue: true });
  return g;
}

/**
 * Spawn a new text note overlay element at unified stage coordinates (sx, sy) and select it.
 * @param {number} sx
 * @param {number} sy
 * @returns {import('../core/contracts.js').TextElement | null}
 */
export function spawnTextAt(sx, sy) {
  if (!state.pages.length) {
    showToast('IMPORT A PDF/IMAGE OR ADD A SHEET FIRST');
    return null;
  }
  const target = resolveTargetPage(sx, sy) || {
    page: currentPage(),
    pageIdx: state.currentPageIdx,
    lx: Math.max(0, sx),
    ly: Math.max(0, sy),
  };
  const p = target.page;
  const el = {
    id: uid(),
    type: 'text',
    visible: true,
    x: Math.round(Math.max(0, Math.min(p.width - 120, target.lx))),
    y: Math.round(Math.max(0, Math.min(p.height - 40, target.ly))),
    text: '',
    color: state.defaultColor,
    fontSize: state.defaultFontSize,
    fontFamily: 'Space Grotesk, sans-serif',
    bold: false,
    italic: false,
    bgMode: state.defaultBg,
  };
  p.elements.push(el);
  state.selectedId = el.id;
  state.studioHidden = false;
  pushHistory();
  bus.emit(EVENTS.TOOL_CHANGED, { tool: 'select', keepSel: true });
  renderOverlays();
  bus.emit(EVENTS.STUDIO_SYNC, { syncFieldValue: true });
  setTimeout(() => document.getElementById('textNoteInput')?.focus(), 30);
  return el;
}


/**
 * Determine the active text/equation font size on the sheet so newly inserted
 * images default to a natural, text-matched proportion.
 * @param {import('../core/contracts.js').Page} page
 * @param {number} [explicitSize]
 * @returns {number}
 */
function getReferenceFontSize(page, explicitSize) {
  if (Number.isFinite(explicitSize) && explicitSize > 0) return explicitSize;
  const sel = selectedElement();
  if (sel && (sel.type === 'text' || sel.type === 'math') && Number(sel.fontSize) > 0) {
    return Number(sel.fontSize);
  }
  if (page?.elements?.length) {
    for (let i = page.elements.length - 1; i >= 0; i--) {
      const item = page.elements[i];
      if ((item.type === 'text' || item.type === 'math') && Number(item.fontSize) > 0) {
        return Number(item.fontSize);
      }
    }
  }
  return Number(state.defaultFontSize) || 30;
}

/**
 * Spawn a new resizable Image overlay element at unified stage coordinates (sx, sy),
 * bounded on both width and height relative to surrounding text and equations.
 * @param {number} sx
 * @param {number} sy
 * @param {string} src
 * @param {string} [name='image.png']
 * @param {number} [aspectRatio=1]
 * @param {HTMLImageElement | null} [imgEl=null]
 * @param {{ refFontSize?: number }} [opts={}]
 * @returns {import('../core/contracts.js').ImageElement | null}
 */
export function spawnImageAt(
  sx,
  sy,
  src,
  name = 'image.png',
  aspectRatio = 1,
  imgEl = null,
  opts = {}
) {
  if (!state.pages.length) {
    showToast('IMPORT A PDF/IMAGE OR ADD A SHEET FIRST');
    return null;
  }
  const target = resolveTargetPage(sx, sy) || {
    page: currentPage(),
    pageIdx: state.currentPageIdx,
    lx: Math.max(0, sx),
    ly: Math.max(0, sy),
  };
  const p = target.page;
  const natW = imgEl?.naturalWidth || imgEl?.width || 0;
  const natH = imgEl?.naturalHeight || imgEl?.height || 0;
  const ratio =
    Number.isFinite(aspectRatio) && aspectRatio > 0
      ? aspectRatio
      : natW > 0 && natH > 0
        ? natW / natH
        : 1;

  // Constrain both width and height relative to active text size (~3.8x line height)
  const refFont = getReferenceFontSize(p, opts.refFontSize);
  const maxBoxH = Math.max(48, Math.min(Math.round(refFont * 3.8), Math.round(p.height * 0.22)));
  const maxBoxW = Math.max(64, Math.min(Math.round(refFont * 6.5), Math.round(p.width * 0.24)));

  let w = natW > 0 ? natW : maxBoxW;
  let h = natH > 0 ? natH : Math.round(w / ratio);

  const downscale = Math.min(1, maxBoxW / Math.max(1, w), maxBoxH / Math.max(1, h));
  w = Math.round(w * downscale);
  h = Math.round(h * downscale);

  // Ensure tiny icons remain visible and easy to grab without over-enlarging
  const minStart = Math.max(24, Math.round(refFont * 1.1));
  if (Math.max(w, h) < minStart) {
    if (ratio >= 1) {
      w = minStart;
      h = Math.max(16, Math.round(w / ratio));
    } else {
      h = minStart;
      w = Math.max(16, Math.round(h * ratio));
    }
  }

  w = Math.max(16, Math.min(p.width, w));
  h = Math.max(16, Math.min(p.height, h));

  const el = {
    id: uid(),
    type: 'image',
    visible: true,
    x: Math.round(Math.max(0, Math.min(p.width - w, target.lx))),
    y: Math.round(Math.max(0, Math.min(p.height - h, target.ly))),
    w,
    h,
    aspectRatio: ratio,
    naturalWidth: natW || w,
    naturalHeight: natH || h,
    src,
    name,
    borderStyle: 'none',
    _img: imgEl || null,
  };
  p.elements.push(el);
  state.selectedId = el.id;
  state.studioHidden = false;
  pushHistory();
  bus.emit(EVENTS.TOOL_CHANGED, { tool: 'select', keepSel: true });
  renderOverlays();
  bus.emit(EVENTS.STUDIO_SYNC, { syncFieldValue: true });
  return el;
}

/**
 * Bind pointer interactions on #paperStage.
 */
export function initStageController() {
  const paperStage = document.getElementById('paperStage');
  if (!paperStage) return;

  paperStage.addEventListener('pointerdown', (e) => {
    if (!state.pages.length || state.spaceHeld || e.button === 1 || state.pinchGesture) return;
    if (e.target && e.target.closest && e.target.closest('.sheet-board-label')) return;
    const pt = screenToPaper(e.clientX, e.clientY);

    if (state.tool === 'select') {
      const loc = stageToSheetCoords(pt.x, pt.y);
      setActivePage(loc.pageIdx, { scrollIntoView: false });
      state.selectedId = null;
      renderOverlays();
      bus.emit(EVENTS.STUDIO_SYNC, { syncFieldValue: false });
    } else if (state.tool === 'math') {
      spawnMathAt(pt.x - 12, pt.y - 14);
    } else if (state.tool === 'graph') {
      spawnGraphAt(pt.x - 170, pt.y - 130, '2d');
    } else if (state.tool === 'text') {
      spawnTextAt(pt.x - 10, pt.y - 12);
    } else if (state.tool === 'pen') {
      startStrokeAt(pt.x, pt.y);
      paperStage.setPointerCapture(e.pointerId);
    } else if (state.tool === 'eraser') {
      eraseAt(pt.x, pt.y);
    }
  });

  paperStage.addEventListener('pointermove', (e) => {
    if (!state.pages.length || state.pinchGesture) return;
    const pt = screenToPaper(e.clientX, e.clientY);

    if (state.activeStroke) {
      moveStrokeTo(pt.x, pt.y, e.shiftKey);
    } else if (state.tool === 'eraser' && e.buttons === 1) {
      eraseAt(pt.x, pt.y);
    }
  });

  paperStage.addEventListener('pointerup', () => {
    if (!state.pages.length) return;
    if (state.activeStroke) {
      finishStroke();
    }
  });

  paperStage.addEventListener('dblclick', (e) => {
    if (state.tool !== 'select') return;
    if (e.target && e.target.closest && e.target.closest('.sheet-board-label')) return;
    const pt = screenToPaper(e.clientX, e.clientY);
    spawnMathAt(pt.x - 12, pt.y - 14);
  });
}
