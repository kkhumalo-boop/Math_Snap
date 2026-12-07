/**
 * Right-hand Object Studio shell: switches between Equation, Graph, Text,
 * Format, and Pen panes based on the active selection or pen tool.
 */

import { state, selectedElement } from '../core/state.js';
import { bus, EVENTS } from '../core/events.js';
import { syncMathStudio } from './mathStudio.js';
import { syncGraphStudio, renderGraphPreview } from './graphStudio.js';
import { syncFormatModule, syncTextStudio } from './textPenStudio.js';
import { syncImageStudio } from './imageStudio.js';

/**
 * Sync the Object Studio drawer visibility, header badge, and active sub-studio.
 * @param {boolean | { syncFieldValue?: boolean }} [opts=false]
 */
export function syncStudio(opts = false) {
  const syncFieldValue = typeof opts === 'object' ? Boolean(opts?.syncFieldValue) : Boolean(opts);
  const sel = selectedElement();
  const isPen = state.tool === 'pen';

  const objectStudio = document.getElementById('objectStudio');
  const studioMarker = document.getElementById('studioMarker');
  const studioTitle = document.getElementById('studioTitle');
  const studioMath = document.getElementById('studioMath');
  const studioGraph = document.getElementById('studioGraph');
  const studioText = document.getElementById('studioText');
  const studioImage = document.getElementById('studioImage');
  const studioFormat = document.getElementById('studioFormat');
  const studioPen = document.getElementById('studioPen');

  studioMath?.classList.add('hidden');
  studioGraph?.classList.add('hidden');
  studioText?.classList.add('hidden');
  studioImage?.classList.add('hidden');
  studioFormat?.classList.add('hidden');
  studioPen?.classList.add('hidden');

  if (!objectStudio) return;

  if ((!sel && !isPen) || state.studioHidden) {
    objectStudio.classList.add('hidden');
    return;
  }

  objectStudio.classList.remove('hidden');

  if (sel && sel.type === 'math') {
    if (studioTitle) studioTitle.textContent = 'EQUATION STUDIO';
    if (studioMarker) {
      studioMarker.textContent = '●';
      studioMarker.style.color = 'var(--gold)';
    }
    studioMath?.classList.remove('hidden');
    studioFormat?.classList.remove('hidden');
    syncFormatModule(sel);
    syncMathStudio(sel, syncFieldValue);
  } else if (sel && sel.type === 'graph') {
    if (studioTitle) studioTitle.textContent = sel.dim === '3d' ? '3D SPACE STUDIO' : '2D GRAPH STUDIO';
    if (studioMarker) {
      studioMarker.textContent = '▲';
      studioMarker.style.color = 'var(--prussian)';
    }
    studioGraph?.classList.remove('hidden');
    syncGraphStudio(sel);
    renderGraphPreview();
  } else if (sel && sel.type === 'text') {
    if (studioTitle) studioTitle.textContent = 'TEXT NOTE STUDIO';
    if (studioMarker) {
      studioMarker.textContent = '■';
      studioMarker.style.color = 'var(--malachite)';
    }
    studioText?.classList.remove('hidden');
    studioFormat?.classList.remove('hidden');
    syncFormatModule(sel);
    syncTextStudio(sel, syncFieldValue);
  } else if (sel && sel.type === 'image') {
    if (studioTitle) studioTitle.textContent = 'IMAGE STUDIO';
    if (studioMarker) {
      studioMarker.textContent = '◆';
      studioMarker.style.color = 'var(--ochre)';
    }
    studioImage?.classList.remove('hidden');
    syncImageStudio(sel);
  } else if (isPen) {
    if (studioTitle) studioTitle.textContent = 'PEN & INK STUDIO';
    if (studioMarker) {
      studioMarker.textContent = '◆';
      studioMarker.style.color = 'var(--vermilion)';
    }
    studioPen?.classList.remove('hidden');
  }

  if (typeof window !== 'undefined' && window.lucide) {
    window.lucide.createIcons();
  }
}

/**
 * Bind studio close button and subscribe to STUDIO_SYNC / TOOL_CHANGED events.
 */
export function initStudioShell() {
  document.getElementById('btnCloseStudio')?.addEventListener('click', () => {
    state.selectedId = null;
    state.studioHidden = true;
    bus.emit(EVENTS.RENDER_OVERLAYS);
    syncStudio(false);
  });

  bus.on(EVENTS.STUDIO_SYNC, (payload) => syncStudio(payload));
  bus.on(EVENTS.TOOL_CHANGED, () => syncStudio(false));
}
