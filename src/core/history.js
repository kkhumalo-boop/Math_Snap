/**
 * Unified multi-sheet undo/redo snapshot stack and debounced history commits.
 * Captures element arrays across all sheets in the workspace so cross-sheet
 * drags, strokes, erases, and edits undo/redo cleanly in one timeline.
 */

import { state, findElementOwner, serializeClean } from './state.js';
import { bus, EVENTS } from './events.js';

const MAX_HISTORY = 60;
let histTimer = null;

function captureWorkspaceSnapshot() {
  return state.pages.map((p) => ({
    pageId: p.id,
    elements: serializeClean(p.elements),
  }));
}

/**
 * Compute current undo/redo availability for the unified workspace.
 * @returns {{ canUndo: boolean, canRedo: boolean }}
 */
export function getHistoryStatus() {
  return {
    canUndo: state.workspaceHistoryIndex > 0,
    canRedo:
      state.workspaceHistoryIndex >= 0 &&
      state.workspaceHistoryIndex < state.workspaceHistory.length - 1,
  };
}

/**
 * Sync #btnUndo/#btnRedo disabled states (if mounted) and broadcast HISTORY_CHANGED.
 */
export function updateHistoryBtns() {
  const status = getHistoryStatus();
  if (typeof document !== 'undefined') {
    const btnUndo = document.getElementById('btnUndo');
    const btnRedo = document.getElementById('btnRedo');
    if (btnUndo) btnUndo.disabled = !status.canUndo;
    if (btnRedo) btnRedo.disabled = !status.canRedo;
  }
  bus.emit(EVENTS.HISTORY_CHANGED, status);
}

/**
 * Reset unified workspace history to a single initial snapshot of all current sheets.
 */
export function resetHistory() {
  clearTimeout(histTimer);
  if (!state.pages.length) {
    state.workspaceHistory = [];
    state.workspaceHistoryIndex = -1;
  } else {
    state.workspaceHistory = [captureWorkspaceSnapshot()];
    state.workspaceHistoryIndex = 0;
  }
  updateHistoryBtns();
}

/**
 * Commit a snapshot of all sheets' elements onto the unified history stack.
 */
export function pushHistory() {
  if (!state.pages.length) return;
  if (state.workspaceHistoryIndex < 0) {
    resetHistory();
    return;
  }
  const snap = captureWorkspaceSnapshot();
  state.workspaceHistory = state.workspaceHistory.slice(0, state.workspaceHistoryIndex + 1);
  state.workspaceHistory.push(snap);
  if (state.workspaceHistory.length > MAX_HISTORY) {
    state.workspaceHistory.shift();
  } else {
    state.workspaceHistoryIndex++;
  }
  updateHistoryBtns();
}

/**
 * Debounced history commit for rapid typing/slider/zoom updates.
 * @param {number} [delay=350]
 */
export function scheduleHistory(delay = 350) {
  clearTimeout(histTimer);
  histTimer = setTimeout(pushHistory, delay);
}

/**
 * Restore all sheets' elements from the current unified history snapshot.
 */
function restoreWorkspaceSnapshot() {
  const snap = state.workspaceHistory[state.workspaceHistoryIndex];
  if (!snap) return;
  const byId = new Map(snap.map((entry) => [entry.pageId, entry.elements]));
  for (const page of state.pages) {
    if (byId.has(page.id)) {
      page.elements = JSON.parse(JSON.stringify(byId.get(page.id)));
      for (const el of page.elements) {
        if (el.type === 'graph') el._dirty = true;
      }
    }
  }
  if (state.selectedId && !findElementOwner(state.selectedId)) {
    state.selectedId = null;
  }
  updateHistoryBtns();
  bus.emit(EVENTS.RENDER_ALL);
  bus.emit(EVENTS.STUDIO_SYNC, { syncFieldValue: true });
}

/**
 * Step backward one snapshot in the unified workspace.
 */
export function undo() {
  if (state.workspaceHistoryIndex <= 0) return;
  state.workspaceHistoryIndex--;
  restoreWorkspaceSnapshot();
}

/**
 * Step forward one snapshot in the unified workspace.
 */
export function redo() {
  if (
    state.workspaceHistoryIndex < 0 ||
    state.workspaceHistoryIndex >= state.workspaceHistory.length - 1
  ) {
    return;
  }
  state.workspaceHistoryIndex++;
  restoreWorkspaceSnapshot();
}
