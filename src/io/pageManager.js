/**
 * Multi-page & unified multi-document manager: renders all PDF pages, images,
 * and drafting sheets into a continuous vertical edit space with unobstructed
 * above-sheet architectural headers, sheet reordering, duplication, and deletion.
 */

import { state, uid, currentPage, serializeClean } from '../core/state.js';
import { bus, EVENTS } from '../core/events.js';
import { updateHistoryBtns, pushHistory, resetHistory } from '../core/history.js';
import { fitPageToViewport } from '../stage/viewport.js';

export const SHEET_GAP = 56;

/**
 * Load an image from a data URL or path as a Promise.
 * @param {string} src
 * @returns {Promise<HTMLImageElement>}
 */
export const loadImage = (src) =>
  new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = src;
  });

/**
 * Compute unified vertical stack dimensions and per-page (x, y) offsets
 * inside #paperStage so multiple PDFs, images, and sheets share one edit space.
 * @returns {{ totalWidth: number, totalHeight: number, offsets: Array<{ idx: number, x: number, y: number, width: number, height: number }> }}
 */
export function getUnifiedStackLayout() {
  let maxW = 0;
  for (const p of state.pages) {
    if (p.width > maxW) maxW = p.width;
  }
  const totalWidth = Math.max(1, maxW);
  let yCursor = 0;
  const offsets = state.pages.map((p, idx) => {
    const x = Math.round((totalWidth - p.width) / 2);
    const y = yCursor;
    const entry = { idx, x, y, width: p.width, height: p.height };
    yCursor += p.height + SHEET_GAP;
    return entry;
  });
  const totalHeight = Math.max(1, yCursor > 0 ? yCursor - SHEET_GAP : 1);
  return { totalWidth, totalHeight, offsets };
}

/**
 * Convert an element's local sheet coordinates (lx, ly) to unified stage coordinates.
 * @param {number} pageIdx
 * @param {number} lx
 * @param {number} ly
 * @returns {{ x: number, y: number }}
 */
export function sheetToStageCoords(pageIdx, lx, ly) {
  const { offsets } = getUnifiedStackLayout();
  const off = offsets[pageIdx] || { x: 0, y: 0 };
  return { x: off.x + lx, y: off.y + ly };
}

/**
 * Convert unified stage coordinates (sx, sy) into a target sheet index and local (x, y).
 * Clamps to the nearest sheet so dragging or drawing near gaps behaves predictably.
 * @param {number} sx
 * @param {number} sy
 * @returns {{ pageIdx: number, x: number, y: number }}
 */
export function stageToSheetCoords(sx, sy) {
  const { offsets } = getUnifiedStackLayout();
  if (!offsets.length) return { pageIdx: 0, x: Math.max(0, sx), y: Math.max(0, sy) };

  let target = offsets[0];
  for (const off of offsets) {
    if (sy >= off.y - SHEET_GAP / 2) {
      target = off;
    }
  }
  const p = state.pages[target.idx];
  const lx = Math.max(0, Math.min(p.width, sx - target.x));
  const ly = Math.max(0, Math.min(p.height, sy - target.y));
  return { pageIdx: target.idx, x: lx, y: ly };
}

/**
 * Rebuild all visual sheet boards inside #paperStage and size #inkCanvas / #overlayLayer
 * to cover the entire combined document workspace.
 */
export function rebuildUnifiedStageBoards() {
  const paperStage = document.getElementById('paperStage');
  const inkCanvas = document.getElementById('inkCanvas');
  const overlayLayer = document.getElementById('overlayLayer');
  const baseCanvas = document.getElementById('baseCanvas');
  if (!paperStage || !inkCanvas || !overlayLayer) return;

  if (!state.pages.length) {
    paperStage.classList.add('hidden');
    paperStage.querySelectorAll('.sheet-board').forEach((n) => n.remove());
    return;
  }

  const { totalWidth, totalHeight, offsets } = getUnifiedStackLayout();
  paperStage.classList.add('unified-stack');
  paperStage.style.width = totalWidth + 'px';
  paperStage.style.height = totalHeight + 'px';

  if (baseCanvas) {
    baseCanvas.width = 1;
    baseCanvas.height = 1;
    baseCanvas.classList.add('hidden');
  }

  inkCanvas.width = totalWidth;
  inkCanvas.height = totalHeight;
  inkCanvas.style.width = totalWidth + 'px';
  inkCanvas.style.height = totalHeight + 'px';

  overlayLayer.style.width = totalWidth + 'px';
  overlayLayer.style.height = totalHeight + 'px';

  paperStage.querySelectorAll('.sheet-board').forEach((n) => n.remove());

  for (const off of offsets) {
    const p = state.pages[off.idx];
    const board = document.createElement('div');
    board.className = 'sheet-board' + (off.idx === state.currentPageIdx ? ' is-active-sheet' : '');
    board.dataset.pageIdx = String(off.idx);
    board.style.left = off.x + 'px';
    board.style.top = off.y + 'px';
    board.style.width = off.width + 'px';
    board.style.height = off.height + 'px';

    const hdr = document.createElement('div');
    hdr.className = 'sheet-board-label';
    const numStr = String(off.idx + 1).padStart(2, '0');
    const totalStr = String(state.pages.length).padStart(2, '0');
    hdr.innerHTML = `<span class="sheet-badge-accent">◆ SHEET ${numStr} / ${totalStr}</span><span class="truncate ml-3 opacity-85">${p.name} · ${p.width}×${p.height}</span>`;
    hdr.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      setActivePage(off.idx, { scrollIntoView: false });
    });
    board.appendChild(hdr);

    const imgEl = document.createElement('img');
    imgEl.src = p.bgDataUrl;
    imgEl.alt = p.name;
    imgEl.draggable = false;
    imgEl.className = 'block w-full h-full object-fill pointer-events-none select-none';
    board.appendChild(imgEl);

    paperStage.insertBefore(board, inkCanvas);
  }
}

/**
 * Append a new Page object to state.pages and return its index.
 * @param {string} name
 * @param {number} width
 * @param {number} height
 * @param {string} bgDataUrl
 * @param {HTMLImageElement} img
 * @param {import('../core/contracts.js').PageElement[]} [elements=[]]
 * @returns {number}
 */
export function addPage(name, width, height, bgDataUrl, img, elements = []) {
  state.pages.push({
    id: uid(),
    name,
    width,
    height,
    bgDataUrl,
    img,
    elements,
  });
  return state.pages.length - 1;
}

/**
 * Update the active sheet highlight, telemetry badge, and sheet strip without
 * tearing down overlays/ink. Optionally pans the viewport to bring the sheet into view.
 * @param {number} idx
 * @param {{ scrollIntoView?: boolean }} [opts]
 */
export function setActivePage(idx, opts = {}) {
  if (idx < 0 || idx >= state.pages.length) return;
  const changed = state.currentPageIdx !== idx;
  state.currentPageIdx = idx;
  const p = currentPage();

  const emptyState = document.getElementById('emptyState');
  const paperStage = document.getElementById('paperStage');
  const telemetryConsole = document.getElementById('telemetryConsole');
  const btnExportMenu = document.getElementById('btnExportMenu');
  const topPagesBadge = document.getElementById('topPagesBadge');
  const telePage = document.getElementById('telePage');

  emptyState?.classList.add('hidden');
  paperStage?.classList.remove('hidden');
  telemetryConsole?.classList.remove('hidden');
  document.getElementById('btnHome')?.classList.remove('open');
  if (btnExportMenu) btnExportMenu.disabled = false;

  if (topPagesBadge) topPagesBadge.textContent = `SHEETS [${idx + 1}/${state.pages.length}]`;
  if (telePage) telePage.textContent = `${idx + 1} / ${state.pages.length}`;

  document.querySelectorAll('#paperStage .sheet-board').forEach((b) => {
    b.classList.toggle('is-active-sheet', Number(b.dataset.pageIdx) === idx);
  });

  if (opts.scrollIntoView) {
    const viewport = document.getElementById('viewport');
    const { offsets } = getUnifiedStackLayout();
    const off = offsets[idx];
    if (viewport && off) {
      state.panY = 36 - off.y * state.zoom;
      const stageEl = document.getElementById('paperStage');
      if (stageEl) {
        stageEl.style.transform = `translate3d(${state.panX}px, ${state.panY}px, 0) scale(${state.zoom})`;
      }
      bus.emit(EVENTS.VIEWPORT_CHANGED, { zoom: state.zoom, panX: state.panX, panY: state.panY });
    }
  }

  updateHistoryBtns();
  renderSheetStrip();
  if (changed) {
    bus.emit(EVENTS.PAGE_CHANGED, { idx, page: p });
  }
}

/**
 * Activate a page by index, rebuild the unified stack, fit/center, and render all layers.
 * @param {number} idx
 */
export function switchToPage(idx) {
  if (idx < 0 || idx >= state.pages.length) return;
  state.currentPageIdx = idx;
  state.selectedId = null;
  const p = currentPage();

  rebuildUnifiedStageBoards();
  setActivePage(idx, { scrollIntoView: false });
  fitPageToViewport();
  bus.emit(EVENTS.RENDER_ALL, { idx, page: p });
  bus.emit(EVENTS.STUDIO_SYNC, { syncFieldValue: true });
}

/**
 * Reorder a sheet up or down inside the unified workspace.
 * @param {number} fromIdx
 * @param {number} toIdx
 */
export function movePage(fromIdx, toIdx) {
  if (fromIdx < 0 || fromIdx >= state.pages.length) return;
  if (toIdx < 0 || toIdx >= state.pages.length || fromIdx === toIdx) return;
  const [moved] = state.pages.splice(fromIdx, 1);
  state.pages.splice(toIdx, 0, moved);
  rebuildUnifiedStageBoards();
  setActivePage(toIdx, { scrollIntoView: true });
  bus.emit(EVENTS.RENDER_ALL);
}

/**
 * Rebuild the collapsible left-side sheet thumbnail strip with reorder, duplicate,
 * and delete controls for the unified multi-document workspace.
 */
export function renderSheetStrip() {
  const sheetThumbList = document.getElementById('sheetThumbList');
  if (!sheetThumbList) return;
  sheetThumbList.innerHTML = '';

  state.pages.forEach((p, idx) => {
    const active = idx === state.currentPageIdx;
    const num = String(idx + 1).padStart(2, '0');
    const card = document.createElement('div');
    card.className = `p-2 border cursor-pointer transition-all ${
      active
        ? 'border-[var(--gold)] bg-[var(--gold-soft)]'
        : 'border-[var(--border)] bg-[var(--card-bg)] hover:border-[var(--border-strong)]'
    }`;
    if (active) card.style.boxShadow = '0 0 0 1px var(--gold)';
    card.innerHTML = `
      <div class="flex items-center justify-between mb-1.5 font-mono text-[10px] font-bold">
        <span class="${active ? 'text-[var(--gold)]' : 'opacity-70'}">SHEET ${num}</span>
        <div class="flex items-center gap-0.5">
          ${idx > 0 ? '<button data-act="up" title="Move Sheet Up" class="px-1 py-0.5 text-[9px] border border-[var(--border)] hover:border-[var(--gold)] hover:text-[var(--gold)]">UP</button>' : ''}
          ${idx < state.pages.length - 1 ? '<button data-act="dn" title="Move Sheet Down" class="px-1 py-0.5 text-[9px] border border-[var(--border)] hover:border-[var(--gold)] hover:text-[var(--gold)]">DN</button>' : ''}
          <button data-act="dup" title="Duplicate Sheet" class="px-1 py-0.5 text-[9px] border border-[var(--border)] hover:border-[var(--gold)] hover:text-[var(--gold)]">DUP</button>
          ${state.pages.length > 1 ? '<button data-act="del" title="Delete Sheet" class="bauhaus-circle-btn w-[18px] h-[18px] text-[10px] border border-[var(--border)] hover:bg-[var(--vermilion)] hover:text-white hover:border-transparent">×</button>' : ''}
        </div>
      </div>
      <img src="${p.bgDataUrl}" class="w-full h-24 object-contain bg-white border border-black/15" />
      <div class="mt-1 font-mono text-[8.5px] opacity-65 truncate">${p.name}</div>
    `;
    card.addEventListener('click', () => setActivePage(idx, { scrollIntoView: true }));

    const upBtn = card.querySelector('[data-act="up"]');
    if (upBtn) {
      upBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        movePage(idx, idx - 1);
      });
    }
    const dnBtn = card.querySelector('[data-act="dn"]');
    if (dnBtn) {
      dnBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        movePage(idx, idx + 1);
      });
    }
    card.querySelector('[data-act="dup"]').addEventListener('click', async (e) => {
      e.stopPropagation();
      const img = await loadImage(p.bgDataUrl);
      const cloned = serializeClean(p.elements);
      for (const el of cloned) {
        el.id = uid();
        if (el.type === 'graph') el._dirty = true;
      }
      const newIdx = addPage(p.name + ' (copy)', p.width, p.height, p.bgDataUrl, img, cloned);
      rebuildUnifiedStageBoards();
      setActivePage(newIdx, { scrollIntoView: true });
      pushHistory();
      bus.emit(EVENTS.RENDER_ALL);
    });
    const delBtn = card.querySelector('[data-act="del"]');
    if (delBtn) {
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        state.pages.splice(idx, 1);
        state.selectedId = null;
        const nextIdx = Math.min(idx, state.pages.length - 1);
        rebuildUnifiedStageBoards();
        setActivePage(nextIdx, { scrollIntoView: false });
        pushHistory();
        bus.emit(EVENTS.RENDER_ALL);
        bus.emit(EVENTS.STUDIO_SYNC, { syncFieldValue: false });
      });
    }
    sheetThumbList.appendChild(card);
  });
}

/**
 * Append a 1200x1550 blank, coordinate grid, or lined paper sheet into the unified workspace.
 * @param {'blank' | 'grid' | 'lined'} kind
 */
export async function addSheetPage(kind) {
  const wasEmpty = state.pages.length === 0;
  const w = 1200;
  const h = 1550;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);

  if (kind === 'grid') {
    ctx.strokeStyle = '#E5DEC9';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 30) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = 0; y <= h; y += 30) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
  } else if (kind === 'lined') {
    ctx.strokeStyle = '#D6E4F0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let y = 110; y < h - 60; y += 38) {
      ctx.moveTo(60, y);
      ctx.lineTo(w - 60, y);
    }
    ctx.stroke();
    ctx.strokeStyle = '#E8A598';
    ctx.beginPath();
    ctx.moveTo(140, 0);
    ctx.lineTo(140, h);
    ctx.stroke();
  }

  const url = c.toDataURL('image/png');
  const img = await loadImage(url);
  const idx = addPage(`${kind}_sheet.png`, w, h, url, img);
  rebuildUnifiedStageBoards();
  setActivePage(idx, { scrollIntoView: !wasEmpty });
  if (wasEmpty) {
    fitPageToViewport();
    resetHistory();
  } else {
    pushHistory();
  }
  bus.emit(EVENTS.RENDER_ALL);
}

/**
 * Toggle or show the opening Home screen while preserving any open sheets in memory.
 */
export function showHomeScreen() {
  const emptyState = document.getElementById('emptyState');
  const paperStage = document.getElementById('paperStage');
  const telemetryConsole = document.getElementById('telemetryConsole');
  const objectStudio = document.getElementById('objectStudio');
  const homeResumeBar = document.getElementById('homeResumeBar');
  const homeResumeLabel = document.getElementById('homeResumeLabel');
  const btnHome = document.getElementById('btnHome');

  if (!emptyState) return;
  emptyState.classList.remove('hidden');
  paperStage?.classList.add('hidden');
  telemetryConsole?.classList.add('hidden');
  objectStudio?.classList.add('hidden');
  btnHome?.classList.add('open');

  if (homeResumeBar) {
    const count = state.pages.length;
    homeResumeBar.classList.toggle('hidden', count === 0);
    if (homeResumeLabel && count > 0) {
      homeResumeLabel.textContent = `ACTIVE WORKSPACE · ${count} SHEET${count === 1 ? '' : 'S'} OPEN`;
    }
  }
}

/**
 * Return from the Home screen back to the currently open document workspace.
 */
export function returnToWorkspace() {
  if (!state.pages.length) return;
  const idx = state.currentPageIdx >= 0 && state.currentPageIdx < state.pages.length ? state.currentPageIdx : 0;
  setActivePage(idx, { scrollIntoView: false });
  bus.emit(EVENTS.RENDER_ALL);
  bus.emit(EVENTS.STUDIO_SYNC, { syncFieldValue: false });
}

/**
 * Clear all open sheets and return cleanly to an empty Home screen.
 */
export function closeWorkspaceToHome() {
  state.pages = [];
  state.currentPageIdx = -1;
  state.selectedId = null;
  state.studioHidden = false;
  rebuildUnifiedStageBoards();
  resetHistory();

  const btnExportMenu = document.getElementById('btnExportMenu');
  const topPagesBadge = document.getElementById('topPagesBadge');
  const telePage = document.getElementById('telePage');
  if (btnExportMenu) btnExportMenu.disabled = true;
  if (topPagesBadge) topPagesBadge.textContent = 'PAGES [0/0]';
  if (telePage) telePage.textContent = '0 / 0';
  renderSheetStrip();
  showHomeScreen();
  bus.emit(EVENTS.STUDIO_SYNC, { syncFieldValue: false });
}
