/**
 * Central mutable application state, palette constants, and cross-sheet selectors
 * for the unified multi-document edit workspace.
 */

/** @type {readonly string[]} Strict Zero-Purple Curve & Swatch Palette */
export const CURVE_PALETTE = Object.freeze([
  '#0F4C81',
  '#D9381E',
  '#0D7A5F',
  '#C45B1A',
  '#D99B00',
  '#1E7F9C',
  '#7A3E1D',
  '#11110F',
]);

export const state = {
  /** @type {import('./contracts.js').Page[]} */
  pages: [],
  currentPageIdx: -1,
  /** Unified workspace undo/redo stack across all combined sheets */
  workspaceHistory: [],
  workspaceHistoryIndex: -1,
  /** @type {import('./contracts.js').ToolType} */
  tool: 'select',
  /** @type {string | null} */
  selectedId: null,
  studioHidden: false,
  showRulers: true,
  zoom: 1,
  panX: 0,
  panY: 0,
  spaceHeld: false,

  matRows: 2,
  matCols: 2,
  matValues: [['', ''], ['', '']],

  inkColor: '#0F4C81',
  inkWidth: 3,
  highlighterMode: false,
  defaultColor: '#0F4C81',
  defaultFontSize: 30,
  /** @type {import('./contracts.js').BgMode} */
  defaultBg: 'clear',

  activeStroke: null,
  dragObj: null,
  resizeObj: null,
  stageDrag: null,
  panGesture: null,
  pinchGesture: null,
};

/**
 * Generate a short unique element/page identifier.
 * @returns {string}
 */
export function uid() {
  return 'el_' + Math.random().toString(36).slice(2, 9);
}

/**
 * Return the currently active page, or null if no page is loaded.
 * @returns {import('./contracts.js').Page | null}
 */
export function currentPage() {
  return state.pages[state.currentPageIdx] || null;
}

/**
 * Locate an element and its owning sheet across all combined pages by id.
 * @param {string | null} id
 * @returns {{ page: import('./contracts.js').Page, pageIdx: number, el: import('./contracts.js').PageElement } | null}
 */
export function findElementOwner(id) {
  if (!id) return null;
  for (let pageIdx = 0; pageIdx < state.pages.length; pageIdx++) {
    const page = state.pages[pageIdx];
    const el = page.elements.find((item) => item.id === id);
    if (el) return { page, pageIdx, el };
  }
  return null;
}

/**
 * Return the currently selected element across any sheet in the unified workspace, or null.
 * @returns {import('./contracts.js').PageElement | null}
 */
export function selectedElement() {
  const found = findElementOwner(state.selectedId);
  return found ? found.el : null;
}

/**
 * Deep-clone an element or element array while stripping `_`-prefixed runtime caches
 * (such as `_dirty` and `_cacheCanvas`).
 * @template T
 * @param {T} value
 * @returns {T}
 */
export function serializeClean(value) {
  return JSON.parse(
    JSON.stringify(value, (key, val) => (key.startsWith('_') ? undefined : val))
  );
}
