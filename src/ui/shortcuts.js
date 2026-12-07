/**
 * Global keyboard shortcuts (tools V/E/G/T/P/X, Undo/Redo, Duplicate,
 * Delete, Arrow nudging, Spacebar pan, Escape) and drag-and-drop / clipboard paste.
 */

import { state, findElementOwner } from '../core/state.js';
import { bus, EVENTS } from '../core/events.js';
import { undo, redo, scheduleHistory } from '../core/history.js';
import { importFiles, insertImageFilesAt } from '../io/importer.js';
import { openExportModal, closeExportModal } from '../io/exporter.js';
import { deleteElement, duplicateSelected } from '../stage/overlayLayer.js';
import { screenToPaper } from '../stage/viewport.js';
import { closeAllMenus, closeAllPopovers } from './menusAndTheme.js';

/**
 * Activate a tool ('select' | 'math' | 'graph' | 'text' | 'pen' | 'eraser').
 * @param {import('../core/contracts.js').ToolType} t
 * @param {boolean} [keepSel=false]
 */
const TOOL_HUD_META = {
  select: { label: 'SELECT', hint: 'Drag to move · Double-click sheet for equation' },
  math: { label: 'EQUATION', hint: 'Click anywhere on sheet to place LaTeX' },
  graph: { label: 'GRAPH', hint: 'Click sheet to place a clean 2D / 3D frame' },
  text: { label: 'TEXT NOTE', hint: 'Click sheet to place note · Supports $LaTeX$' },
  pen: { label: 'FREEHAND INK', hint: 'Draw directly · Hold Space to pan' },
  eraser: { label: 'ERASER', hint: 'Click any stroke or object to remove' },
};

export function setTool(t, keepSel = false, skipRender = false) {
  state.tool = t;
  if (!keepSel) state.selectedId = null;
  if (t === 'pen') state.studioHidden = false;
  document.querySelectorAll('.totem-tile').forEach((b) => b.classList.toggle('active', b.dataset.tool === t));
  const badge = document.getElementById('totemPenBadge');
  if (badge) {
    badge.classList.toggle('hidden', t !== 'pen');
    badge.classList.toggle('flex', t === 'pen');
  }
  const meta = TOOL_HUD_META[t] || TOOL_HUD_META.select;
  const teleToolBadge = document.getElementById('teleToolBadge');
  const teleToolHint = document.getElementById('teleToolHint');
  if (teleToolBadge) teleToolBadge.textContent = meta.label;
  if (teleToolHint) teleToolHint.textContent = meta.hint;

  const paperStage = document.getElementById('paperStage');
  if (paperStage) {
    paperStage.style.cursor = ['math', 'graph', 'pen', 'text'].includes(t)
      ? 'crosshair'
      : t === 'eraser'
        ? 'cell'
        : 'default';
  }
  if (!skipRender) {
    bus.emit(EVENTS.RENDER_OVERLAYS);
  }
  bus.emit(EVENTS.TOOL_CHANGED, { tool: t, keepSel, skipRender });
  bus.emit(EVENTS.STUDIO_SYNC, { syncFieldValue: !skipRender });
}

/**
 * Bind global keyboard shortcuts, drag-and-drop file import, and image paste.
 */
export function initShortcutsAndDnD() {
  bus.on(EVENTS.TOOL_CHANGED, ({ tool, keepSel, skipRender }) => {
    if (state.tool !== tool) {
      setTool(tool, keepSel, Boolean(skipRender));
    }
  });

  const dropOverlay = document.getElementById('dropOverlay');
  const viewport = document.getElementById('viewport');
  let dragCounter = 0;

  window.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragCounter++;
    dropOverlay?.classList.replace('hidden', 'flex');
  });

  window.addEventListener('dragleave', (e) => {
    e.preventDefault();
    if (--dragCounter <= 0) {
      dragCounter = 0;
      dropOverlay?.classList.replace('flex', 'hidden');
    }
  });

  window.addEventListener('dragover', (e) => e.preventDefault());

  window.addEventListener('drop', async (e) => {
    e.preventDefault();
    dragCounter = 0;
    dropOverlay?.classList.replace('flex', 'hidden');
    const dropped = Array.from(e.dataTransfer?.files || []);
    if (!dropped.length) return;
    const isImageFile = (f) =>
      (f.type && f.type.startsWith('image/')) || /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(f.name || '');
    const imgFiles = dropped.filter(isImageFile);
    const docFiles = dropped.filter((f) => !isImageFile(f));
    if (docFiles.length) {
      await importFiles(docFiles, state.pages.length === 0);
    }
    if (imgFiles.length) {
      const pt = state.pages.length ? screenToPaper(e.clientX, e.clientY) : null;
      await insertImageFilesAt(imgFiles, pt);
    }
  });

  window.addEventListener('paste', (e) => {
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    const pastedImgs = [];
    for (const it of items) {
      if (it.type.startsWith('image/')) {
        const f = it.getAsFile();
        if (f) pastedImgs.push(f);
      }
    }
    if (pastedImgs.length) {
      e.preventDefault();
      insertImageFilesAt(pastedImgs);
    }
  });

  window.addEventListener('keydown', (e) => {
    const active = document.activeElement;
    const tag = active ? active.tagName.toLowerCase() : '';
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'math-field';

    if (e.code === 'Space' && !typing) {
      e.preventDefault();
      state.spaceHeld = true;
      viewport?.classList.add('cursor-grab-pan');
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
      e.preventDefault();
      document.getElementById('fileInput')?.click();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      openExportModal();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) {
      e.preventDefault();
      e.shiftKey ? redo() : undo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !typing) {
      e.preventDefault();
      redo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && !typing && state.selectedId) {
      e.preventDefault();
      duplicateSelected();
      return;
    }
    if (e.key === 'Escape') {
      if (typing && active && typeof active.blur === 'function') active.blur();
      closeAllMenus();
      closeAllPopovers();
      closeExportModal();
      state.selectedId = null;
      bus.emit(EVENTS.RENDER_OVERLAYS);
      bus.emit(EVENTS.STUDIO_SYNC, { syncFieldValue: false });
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && !typing && state.selectedId) {
      e.preventDefault();
      deleteElement(state.selectedId);
      return;
    }
    if (!typing && state.selectedId && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      const owner = findElementOwner(state.selectedId);
      if (!owner) return;
      const { el: sel, page: p } = owner;
      const step = e.shiftKey ? 10 : 1;
      if (e.key === 'ArrowUp') sel.y = Math.max(0, sel.y - step);
      if (e.key === 'ArrowDown') sel.y = Math.min(p.height - 24, sel.y + step);
      if (e.key === 'ArrowLeft') sel.x = Math.max(0, sel.x - step);
      if (e.key === 'ArrowRight') sel.x = Math.min(p.width - 24, sel.x + step);
      bus.emit(EVENTS.RENDER_OVERLAYS);
      scheduleHistory();
      return;
    }
    if (!typing && !e.ctrlKey && !e.metaKey) {
      const k = e.key.toLowerCase();
      if (k === 'v') setTool('select');
      else if (k === 'e') setTool('math');
      else if (k === 'g') setTool('graph');
      else if (k === 't') setTool('text');
      else if (k === 'p') setTool('pen');
      else if (k === 'i') document.getElementById('insertImageInput')?.click();
      else if (k === 'x') setTool('eraser');
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
      state.spaceHeld = false;
      viewport?.classList.remove('cursor-grab-pan');
    }
  });
}
