/**
 * Interactive DOM overlay layer for Math, Graph, and Text elements across the
 * unified multi-sheet edit space: selection, drag-to-move with cross-sheet transfer
 * & snap guides, smooth resize handles, and DUP / delete stamps.
 */

import { state, findElementOwner, serializeClean, uid } from '../core/state.js';
import { bus, EVENTS } from '../core/events.js';
import { pushHistory } from '../core/history.js';
import {
  getUnifiedStackLayout,
  sheetToStageCoords,
  stageToSheetCoords,
  setActivePage,
} from '../io/pageManager.js';
import { getCachedGraphBitmap, markGraphDirty } from '../engines/graphCache.js';
import { getMathSvg, renderRichTextNode } from '../engines/mathRenderer.js';
import { screenToPaper } from './viewport.js';

let graphResizeRaf = 0;
let windowListenersBound = false;

/**
 * Delete an element by id from whichever sheet owns it and refresh overlays/studio.
 * @param {string} id
 */
export function deleteElement(id) {
  const found = findElementOwner(id);
  if (!found) return;
  found.page.elements = found.page.elements.filter((e) => e.id !== id);
  if (state.selectedId === id) state.selectedId = null;
  pushHistory();
  bus.emit(EVENTS.RENDER_ALL);
  bus.emit(EVENTS.STUDIO_SYNC, { syncFieldValue: false });
}

/**
 * Duplicate the currently selected overlay element offset by (28, 28) on its owning sheet.
 */
export function duplicateSelected() {
  if (!state.selectedId) return;
  const found = findElementOwner(state.selectedId);
  if (!found) return;
  const { page, pageIdx, el } = found;
  const copy = serializeClean(el);
  copy.id = uid();
  copy.x = Math.min(page.width - 24, copy.x + 28);
  copy.y = Math.min(page.height - 24, copy.y + 28);
  if (copy.type === 'graph') copy._dirty = true;
  page.elements.push(copy);
  state.selectedId = copy.id;
  setActivePage(pageIdx, { scrollIntoView: false });
  pushHistory();
  renderOverlays();
  bus.emit(EVENTS.STUDIO_SYNC, { syncFieldValue: true });
}

/**
 * Redraw a graph element's existing <canvas> in-place during resize without
 * tearing down the DOM node or breaking pointer tracking.
 */
function paintGraphNodeInPlace(node, el) {
  const gc = node?.querySelector('canvas');
  if (!gc) return;
  markGraphDirty(el);
  const cached = getCachedGraphBitmap(el);
  gc.width = cached.width;
  gc.height = cached.height;
  gc.style.width = el.w + 'px';
  gc.style.height = el.h + 'px';
  gc.getContext('2d').drawImage(cached, 0, 0);
}

/**
 * Attach 4 corner resize lugs for Graph and Image widgets.
 */
function attachBoxCornerLugs(div, el, page, pageIdx) {
  const isImg = el.type === 'image';
  ['nw', 'ne', 'se', 'sw'].forEach((dir) => {
    const h = document.createElement('div');
    h.className = `c-lug ${dir}`;
    h.title = isImg ? 'Drag corner to resize (Hold Shift for free aspect)' : 'Drag to resize graph';
    h.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      try { h.setPointerCapture(e.pointerId); } catch {}
      const pt = screenToPaper(e.clientX, e.clientY);
      const ow = Number(el.w) || Math.round(div.offsetWidth) || (isImg ? 280 : 340);
      const oh = Number(el.h) || Math.round(div.offsetHeight) || (isImg ? 200 : 260);
      state.dragObj = null;
      state.resizeObj = {
        id: el.id,
        pointerId: e.pointerId,
        pageIdx,
        type: el.type,
        dir,
        minW: isImg ? 16 : 140,
        minH: isImg ? 16 : 140,
        aspectRatio: isImg ? (Number(el.aspectRatio) || (oh > 0 ? ow / oh : 1)) : null,
        sx: pt.x,
        sy: pt.y,
        ox: el.x,
        oy: el.y,
        ow,
        oh,
        pageW: page.width,
        pageH: page.height,
        moved: false,
      };
    });
    div.appendChild(h);
  });
}

/**
 * Attach Left (w), Right (e), and Bottom (s) edge resize bars for Text Notes.
 */
function attachTextEdgeLugs(div, el, page, pageIdx) {
  const specs = [
    { dir: 'w', title: 'Drag to resize width (double-click for auto)' },
    { dir: 'e', title: 'Drag to resize width (double-click for auto)' },
    { dir: 's', title: 'Drag to resize height (double-click for auto)' },
  ];
  specs.forEach(({ dir, title }) => {
    const h = document.createElement('div');
    h.className = `e-lug ${dir}`;
    h.title = title;
    h.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const pt = screenToPaper(e.clientX, e.clientY);
      const measuredW = Math.round(div.offsetWidth) || 120;
      const measuredH = Math.round(div.offsetHeight) || 40;
      state.dragObj = null;
      state.resizeObj = {
        id: el.id,
        pageIdx,
        type: 'text',
        dir,
        minW: 80,
        minH: 32,
        sx: pt.x,
        sy: pt.y,
        ox: el.x,
        oy: el.y,
        ow: el.w ? Number(el.w) : measuredW,
        oh: measuredH,
        pageW: page.width,
        pageH: page.height,
        moved: false,
      };
    });
    h.addEventListener('dblclick', (e) => {
      e.preventDefault();
      e.stopPropagation();
      state.resizeObj = null;
      if (dir === 'w' || dir === 'e') {
        delete el.w;
      } else if (dir === 's') {
        delete el.h;
      }
      renderOverlays();
      pushHistory();
    });
    div.appendChild(h);
  });
}

/**
 * Handle active resize or drag on window pointermove in unified stage space.
 */
function handleWindowPointerMove(e) {
  const overlayLayer = document.getElementById('overlayLayer');
  if (!state.pages.length || !overlayLayer) return;

  if (state.resizeObj) {
    const r = state.resizeObj;
    if (r.pointerId != null && e.pointerId != null && e.pointerId !== r.pointerId) return;
    const found = findElementOwner(r.id);
    const node = overlayLayer.querySelector(`[data-id="${r.id}"]`);
    if (!found || !node) return;
    const { page, pageIdx, el } = found;
    const { offsets } = getUnifiedStackLayout();
    const off = offsets[pageIdx] || { x: 0, y: 0 };

    const pt = screenToPaper(e.clientX, e.clientY);
    const dx = pt.x - r.sx;
    const dy = pt.y - r.sy;

    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
      r.moved = true;
    }

    if (el.type === 'text') {
      if (r.dir === 'e') {
        const nw = Math.max(r.minW, Math.min(page.width - r.ox, Math.round(r.ow + dx)));
        el.w = nw;
        node.style.width = nw + 'px';
      } else if (r.dir === 'w') {
        const rightEdge = r.ox + r.ow;
        const nw = Math.max(r.minW, Math.min(rightEdge, Math.round(r.ow - dx)));
        const nx = Math.max(0, rightEdge - nw);
        el.x = nx;
        el.w = nw;
        node.style.left = off.x + nx + 'px';
        node.style.width = nw + 'px';
      } else if (r.dir === 's') {
        const nh = Math.max(r.minH, Math.min(page.height - r.oy, Math.round(r.oh + dy)));
        el.h = nh;
        node.style.minHeight = nh + 'px';
      }
      return;
    }

    if (el.type === 'graph' || el.type === 'image') {
      let nx = r.ox;
      let ny = r.oy;
      let nw = r.ow;
      let nh = r.oh;

      if (r.dir.includes('e')) {
        nw = Math.max(r.minW, Math.min(page.width - r.ox, Math.round(r.ow + dx)));
      }
      if (r.dir.includes('s')) {
        nh = Math.max(r.minH, Math.min(page.height - r.oy, Math.round(r.oh + dy)));
      }
      if (r.dir.includes('w')) {
        const rightEdge = r.ox + r.ow;
        nw = Math.max(r.minW, Math.min(rightEdge, Math.round(r.ow - dx)));
        nx = Math.max(0, rightEdge - nw);
      }
      if (r.dir.includes('n')) {
        const bottomEdge = r.oy + r.oh;
        nh = Math.max(r.minH, Math.min(bottomEdge, Math.round(r.oh - dy)));
        ny = Math.max(0, bottomEdge - nh);
      }

      if (el.type === 'image' && r.aspectRatio && !e.shiftKey) {
        const ratio = r.aspectRatio;
        const scaleW = nw / Math.max(1, r.ow);
        const scaleH = nh / Math.max(1, r.oh);
        const scale = Math.abs(scaleW - 1) >= Math.abs(scaleH - 1) ? scaleW : scaleH;

        const minScale = Math.max(r.minW / Math.max(1, r.ow), r.minH / Math.max(1, r.oh));
        const maxWAvail = r.dir.includes('w') ? r.ox + r.ow : page.width - r.ox;
        const maxHAvail = r.dir.includes('n') ? r.oy + r.oh : page.height - r.oy;
        const maxScale = Math.min(maxWAvail / Math.max(1, r.ow), maxHAvail / Math.max(1, r.oh));

        const clampedScale = Math.max(minScale, Math.min(maxScale, scale));
        nw = Math.max(r.minW, Math.round(r.ow * clampedScale));
        nh = Math.max(r.minH, Math.round(nw / ratio));

        nx = r.dir.includes('w') ? Math.max(0, r.ox + r.ow - nw) : r.ox;
        ny = r.dir.includes('n') ? Math.max(0, r.oy + r.oh - nh) : r.oy;
      } else if (el.type === 'image' && e.shiftKey && nh > 0) {
        el.aspectRatio = nw / nh;
      }

      el.x = nx;
      el.y = ny;
      el.w = nw;
      el.h = nh;

      node.style.left = off.x + nx + 'px';
      node.style.top = off.y + ny + 'px';
      node.style.width = nw + 'px';
      node.style.height = nh + 'px';

      if (el.type === 'graph') {
        const gc = node.querySelector('canvas');
        if (gc) {
          gc.style.width = nw + 'px';
          gc.style.height = nh + 'px';
        }

        if (!graphResizeRaf) {
          graphResizeRaf = requestAnimationFrame(() => {
            graphResizeRaf = 0;
            if (state.resizeObj && state.resizeObj.id === el.id) {
              const liveNode = overlayLayer.querySelector(`[data-id="${el.id}"]`);
              if (liveNode) paintGraphNodeInPlace(liveNode, el);
            }
          });
        }
      } else {
        bus.emit(EVENTS.STUDIO_SYNC, { syncFieldValue: false });
      }
      return;
    }
  }

  if (state.dragObj) {
    const d = state.dragObj;
    if (d.pointerId != null && e.pointerId != null && e.pointerId !== d.pointerId) return;
    const found = findElementOwner(d.id);
    const node = overlayLayer.querySelector(`[data-id="${d.id}"]`);
    if (!found || !node) return;
    const { el } = found;

    const snapGuideV = document.getElementById('snapGuideV');
    const snapGuideH = document.getElementById('snapGuideH');
    const pt = screenToPaper(e.clientX, e.clientY);
    let nsx = d.osx + (pt.x - d.sx);
    let nsy = d.osy + (pt.y - d.sy);
    if (Math.abs(nsx - d.osx) > 1 || Math.abs(nsy - d.osy) > 1) {
      d.moved = true;
    }

    snapGuideV?.classList.add('hidden');
    snapGuideH?.classList.add('hidden');
    const thresh = 7 / state.zoom;
    for (let pageIdx = 0; pageIdx < state.pages.length; pageIdx++) {
      const pg = state.pages[pageIdx];
      for (const other of pg.elements) {
        if (other.id === el.id || other.type === 'stroke') continue;
        const ost = sheetToStageCoords(pageIdx, other.x, other.y);
        if (Math.abs(nsx - ost.x) < thresh) {
          nsx = ost.x;
          if (snapGuideV) {
            snapGuideV.style.left = nsx + 'px';
            snapGuideV.classList.remove('hidden');
          }
        }
        if (Math.abs(nsy - ost.y) < thresh) {
          nsy = ost.y;
          if (snapGuideH) {
            snapGuideH.style.top = nsy + 'px';
            snapGuideH.classList.remove('hidden');
          }
        }
      }
    }

    const { totalWidth, totalHeight } = getUnifiedStackLayout();
    const isBox = el.type === 'graph' || el.type === 'image';
    const w = isBox ? el.w : 24;
    const h = isBox ? el.h : 24;
    nsx = Math.round(Math.max(0, Math.min(totalWidth - w, nsx)));
    nsy = Math.round(Math.max(0, Math.min(totalHeight - h, nsy)));

    d.curStageX = nsx;
    d.curStageY = nsy;
    node.style.left = nsx + 'px';
    node.style.top = nsy + 'px';
  }
}

/**
 * Commit cross-sheet transfer if dragged onto a different sheet, and finish drag/resize.
 */
function handleWindowPointerUp(e) {
  const isPointerEvt = Boolean(e && typeof e.pointerId === 'number');
  if (isPointerEvt) {
    if (state.resizeObj && state.resizeObj.pointerId != null && e.pointerId !== state.resizeObj.pointerId) return;
    if (state.dragObj && state.dragObj.pointerId != null && e.pointerId !== state.dragObj.pointerId) return;
  }

  const snapGuideV = document.getElementById('snapGuideV');
  const snapGuideH = document.getElementById('snapGuideH');
  snapGuideV?.classList.add('hidden');
  snapGuideH?.classList.add('hidden');

  if (state.resizeObj) {
    const r = state.resizeObj;
    state.resizeObj = null;
    if (graphResizeRaf) {
      cancelAnimationFrame(graphResizeRaf);
      graphResizeRaf = 0;
    }
    const found = findElementOwner(r.id);
    if (found && found.el.type === 'graph') {
      markGraphDirty(found.el);
      renderOverlays();
      bus.emit(EVENTS.RENDER_GRAPH_PREVIEW);
    } else if (found && found.el.type === 'image') {
      bus.emit(EVENTS.STUDIO_SYNC, { syncFieldValue: false });
    }
    if (r.moved) {
      pushHistory();
    }
  }

  if (state.dragObj) {
    const d = state.dragObj;
    state.dragObj = null;
    const found = findElementOwner(d.id);
    if (found && d.moved) {
      const { page: srcPage, pageIdx: srcIdx, el } = found;
      const finalSX = d.curStageX ?? d.osx;
      const finalSY = d.curStageY ?? d.osy;
      const isBox = el.type === 'graph' || el.type === 'image';
      const probeY = isBox ? finalSY + Math.round((Number(el.h) || 0) / 2) : finalSY;
      const targetLoc = stageToSheetCoords(finalSX, probeY);
      const { offsets } = getUnifiedStackLayout();
      const dstOff = offsets[targetLoc.pageIdx] || { x: 0, y: 0 };
      const dstPage = state.pages[targetLoc.pageIdx] || srcPage;
      const maxX = isBox ? Math.max(0, dstPage.width - el.w) : Math.max(0, dstPage.width - 24);
      const maxY = isBox ? Math.max(0, dstPage.height - el.h) : Math.max(0, dstPage.height - 24);
      const localX = Math.round(Math.max(0, Math.min(maxX, finalSX - dstOff.x)));
      const localY = Math.round(Math.max(0, Math.min(maxY, finalSY - dstOff.y)));

      if (targetLoc.pageIdx !== srcIdx && dstPage) {
        srcPage.elements = srcPage.elements.filter((item) => item.id !== el.id);
        el.x = localX;
        el.y = localY;
        dstPage.elements.push(el);
        setActivePage(targetLoc.pageIdx, { scrollIntoView: false });
      } else {
        el.x = localX;
        el.y = localY;
      }
      renderOverlays();
      bus.emit(EVENTS.STUDIO_SYNC, { syncFieldValue: false });
      pushHistory();
    } else if (found && d.needsSyncRender) {
      renderOverlays();
    }
  }
}

/**
 * Render all visible non-stroke overlay elements across all sheets in #overlayLayer.
 */
export function renderOverlays() {
  const overlayLayer = document.getElementById('overlayLayer');
  if (!overlayLayer) return;
  overlayLayer.innerHTML = '';

  if (!state.pages.length) return;

  for (let pageIdx = 0; pageIdx < state.pages.length; pageIdx++) {
    const p = state.pages[pageIdx];
    const items = p.elements.filter((e) => e.type !== 'stroke' && e.visible !== false);

    for (const el of items) {
      const st = sheetToStageCoords(pageIdx, el.x, el.y);
      const div = document.createElement('div');
      div.dataset.id = el.id;
      div.dataset.pageIdx = String(pageIdx);
      const isSel = el.id === state.selectedId;

      div.className =
        'overlay-node absolute ' +
        (state.tool === 'pen' ? 'pointer-events-none' : 'cursor-move') +
        (isSel ? ' is-selected' : ' z-10');

      div.style.left = st.x + 'px';
      div.style.top = st.y + 'px';

      if (el.type === 'graph') {
        el.w = Math.max(140, Math.min(p.width - el.x, Number(el.w) || 340));
        el.h = Math.max(140, Math.min(p.height - el.y, Number(el.h) || 260));
        div.style.width = el.w + 'px';
        div.style.height = el.h + 'px';

        const cached = getCachedGraphBitmap(el);
        const gc = document.createElement('canvas');
        gc.width = cached.width;
        gc.height = cached.height;
        gc.style.width = el.w + 'px';
        gc.style.height = el.h + 'px';
        gc.className = 'block pointer-events-none';
        gc.getContext('2d').drawImage(cached, 0, 0);
        div.appendChild(gc);

        if (isSel) attachBoxCornerLugs(div, el, p, pageIdx);
      } else if (el.type === 'image') {
        el.w = Math.max(16, Math.min(p.width - el.x, Number(el.w) || 180));
        el.h = Math.max(16, Math.min(p.height - el.y, Number(el.h) || 120));
        div.style.width = el.w + 'px';
        div.style.height = el.h + 'px';
        if (el.borderStyle === 'frame') {
          div.style.backgroundColor = '#FFFFFF';
          div.style.border = '1.5px solid #171B1A';
          div.style.boxShadow = '0 3px 10px rgba(18, 22, 20, 0.12)';
        }

        const imgEl = document.createElement('img');
        imgEl.src = el.src;
        imgEl.alt = el.name || 'Inserted image';
        imgEl.draggable = false;
        imgEl.className = 'block w-full h-full object-fill pointer-events-none select-none';
        div.appendChild(imgEl);

        if (isSel) attachBoxCornerLugs(div, el, p, pageIdx);
      } else {
        const pad = Math.max(4, Math.round(el.fontSize * 0.24));
        div.style.padding =
          el.bgMode === 'clear'
            ? `${Math.round(pad * 0.35)}px`
            : `${pad}px ${Math.round(pad * 1.4)}px`;
        if (el.bgMode === 'white') {
          div.style.backgroundColor = '#FFFFFF';
          div.style.border = '1.5px solid #171B1A';
          div.style.borderRadius = '0px';
          div.style.boxShadow = '0 3px 10px rgba(18, 22, 20, 0.10)';
        }

        if (el.type === 'math') {
          const wrap = document.createElement('div');
          wrap.className = 'eq-content pointer-events-none';
          wrap.appendChild(getMathSvg(el.latex, el.color, el.fontSize));
          div.appendChild(wrap);
        } else if (el.type === 'text') {
          div.style.color = el.color;
          div.style.fontSize = el.fontSize + 'px';
          div.style.fontFamily = el.fontFamily || 'Space Grotesk, sans-serif';
          div.style.fontWeight = el.bold ? '700' : '500';
          div.style.fontStyle = el.italic ? 'italic' : 'normal';
          div.style.lineHeight = '1.45';
          div.style.whiteSpace = 'pre-wrap';
          if (el.w) div.style.width = el.w + 'px';
          if (el.h) div.style.minHeight = el.h + 'px';
          const wrap = document.createElement('div');
          wrap.className = 'text-content pointer-events-none';
          renderRichTextNode(wrap, el.text, el.color, el.fontSize);
          div.appendChild(wrap);
          if (isSel) attachTextEdgeLugs(div, el, p, pageIdx);
        }
      }

      div.draggable = false;
      div.addEventListener('dragstart', (e) => e.preventDefault());

      const attachStampsTo = (targetDiv) => {
        if (targetDiv.querySelector('.obj-stamps')) return;
        const stamps = document.createElement('div');
        stamps.className = 'obj-stamps';

        const dupBtn = document.createElement('button');
        dupBtn.type = 'button';
        dupBtn.className = 'obj-stamp-btn obj-stamp-dup';
        dupBtn.title = 'Duplicate (Ctrl+D)';
        dupBtn.textContent = 'DUP';
        dupBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
        dupBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          duplicateSelected();
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'obj-stamp-btn obj-stamp-del';
        delBtn.title = 'Delete (Del)';
        delBtn.textContent = '×';
        delBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          deleteElement(el.id);
        });

        stamps.append(dupBtn, delBtn);
        targetDiv.appendChild(stamps);
      };

      if (isSel) {
        attachStampsTo(div);
      }

      div.addEventListener('pointerdown', (e) => {
        if (state.spaceHeld || e.button !== 0) return;
        if (state.tool === 'eraser') {
          e.stopPropagation();
          deleteElement(el.id);
          return;
        }
        if (state.tool === 'pen') return;
        e.preventDefault();
        e.stopPropagation();

        setActivePage(pageIdx, { scrollIntoView: false });
        const wasSelected = state.selectedId === el.id;
        state.selectedId = el.id;
        state.studioHidden = false;
        state.resizeObj = null;

        // Update selection highlight & handles IN PLACE without wiping #overlayLayer
        // so the active pointerdown target is never detached (which would trigger pointercancel).
        if (!wasSelected) {
          overlayLayer.querySelectorAll('.overlay-node.is-selected').forEach((prev) => {
            if (prev === div) return;
            prev.classList.remove('is-selected');
            prev.classList.add('z-10');
            prev.querySelectorAll('.c-lug, .e-lug, .obj-stamps').forEach((ch) => ch.remove());
          });
          div.classList.remove('z-10');
          div.classList.add('is-selected');
          if ((el.type === 'graph' || el.type === 'image') && !div.querySelector('.c-lug')) {
            attachBoxCornerLugs(div, el, p, pageIdx);
          } else if (el.type === 'text' && !div.querySelector('.e-lug')) {
            attachTextEdgeLugs(div, el, p, pageIdx);
          }
          attachStampsTo(div);
        }

        const switchedTool = state.tool !== 'select';
        if (switchedTool) {
          bus.emit(EVENTS.TOOL_CHANGED, { tool: 'select', keepSel: true, skipRender: true });
        }
        bus.emit(EVENTS.STUDIO_SYNC, { syncFieldValue: !wasSelected });

        try {
          div.setPointerCapture(e.pointerId);
        } catch {
          // ignore if capture is unavailable
        }

        const pt = screenToPaper(e.clientX, e.clientY);
        const curSt = sheetToStageCoords(pageIdx, el.x, el.y);
        state.dragObj = {
          id: el.id,
          pointerId: e.pointerId,
          sx: pt.x,
          sy: pt.y,
          osx: curSt.x,
          osy: curSt.y,
          curStageX: curSt.x,
          curStageY: curSt.y,
          moved: false,
          needsSyncRender: switchedTool,
        };
      });

      overlayLayer.appendChild(div);
    }
  }
}

/**
 * Initialize overlay layer bus subscriptions and global drag/resize pointer handlers.
 */
export function initOverlayLayer() {
  if (!windowListenersBound) {
    windowListenersBound = true;
    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', handleWindowPointerUp);
    window.addEventListener('pointercancel', handleWindowPointerUp);
    window.addEventListener('blur', handleWindowPointerUp);
  }
  bus.on(EVENTS.RENDER_OVERLAYS, renderOverlays);
  bus.on(EVENTS.RENDER_ALL, renderOverlays);
}
