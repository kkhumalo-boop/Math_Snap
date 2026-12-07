/**
 * Image Studio controller: live scale slider, width/height resizing, aspect lock,
 * text-height-matched presets, natural aspect reset, and frame border styling.
 */

import { state, selectedElement, findElementOwner } from '../core/state.js';
import { bus, EVENTS } from '../core/events.js';
import { pushHistory, scheduleHistory } from '../core/history.js';

let aspectLocked = true;

function getSelectedImageOwner() {
  const sel = selectedElement();
  if (!sel || sel.type !== 'image') return null;
  return findElementOwner(sel.id);
}

function getPageRefFontSize(page) {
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
 * Sync Image Studio inputs, slider, and active states from the selected ImageElement.
 * @param {import('../core/contracts.js').ImageElement} el
 */
export function syncImageStudio(el) {
  if (!el || el.type !== 'image') return;
  const owner = findElementOwner(el.id);
  const wInp = document.getElementById('imgWidthInput');
  const hInp = document.getElementById('imgHeightInput');
  const xInp = document.getElementById('imgPosXInput');
  const yInp = document.getElementById('imgPosYInput');
  const slider = document.getElementById('imgScaleSlider');
  const sliderVal = document.getElementById('imgScaleValBadge');
  const nameLbl = document.getElementById('imgNameBadge');
  const lockBtn = document.getElementById('btnImgLockAspect');

  const curW = Math.round(el.w || 180);
  const curH = Math.round(el.h || 120);
  const curX = Math.round(el.x || 0);
  const curY = Math.round(el.y || 0);

  if (wInp && document.activeElement !== wInp) wInp.value = String(curW);
  if (hInp && document.activeElement !== hInp) hInp.value = String(curH);
  if (xInp && document.activeElement !== xInp) xInp.value = String(curX);
  if (yInp && document.activeElement !== yInp) yInp.value = String(curY);
  if (slider) {
    const maxW = owner ? Math.max(64, owner.page.width - el.x) : 1000;
    slider.max = String(maxW);
    if (document.activeElement !== slider) slider.value = String(Math.min(maxW, curW));
  }
  if (sliderVal) sliderVal.textContent = `${curW}px`;
  if (nameLbl) nameLbl.textContent = (el.name || 'IMAGE').toUpperCase();
  if (lockBtn) {
    lockBtn.classList.toggle('mech-gold', aspectLocked);
    lockBtn.textContent = aspectLocked ? 'LOCKED' : 'FREE';
  }

  document.querySelectorAll('.img-border-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.imgborder === (el.borderStyle || 'none'));
  });
}

function applyImageWidth(targetW, commitImmediate = true) {
  const owner = getSelectedImageOwner();
  if (!owner) return;
  const { el, page } = owner;
  const ratio = Number(el.aspectRatio) || (el.h > 0 ? el.w / el.h : 1);
  let w = Math.max(16, Math.min(page.width - el.x, Math.round(targetW)));
  let h = aspectLocked ? Math.max(16, Math.round(w / ratio)) : el.h;
  if (el.y + h > page.height) {
    h = Math.max(16, page.height - el.y);
    if (aspectLocked) {
      w = Math.max(16, Math.round(h * ratio));
    }
  }
  el.w = w;
  el.h = h;
  if (!aspectLocked && h > 0) el.aspectRatio = w / h;
  syncImageStudio(el);
  bus.emit(EVENTS.RENDER_OVERLAYS);
  if (commitImmediate) pushHistory();
  else scheduleHistory();
}

function applyImageHeight(targetH, commitImmediate = true) {
  const owner = getSelectedImageOwner();
  if (!owner) return;
  const { el, page } = owner;
  const ratio = Number(el.aspectRatio) || (el.h > 0 ? el.w / el.h : 1);
  let h = Math.max(16, Math.min(page.height - el.y, Math.round(targetH)));
  let w = aspectLocked ? Math.max(16, Math.round(h * ratio)) : el.w;
  if (el.x + w > page.width) {
    w = Math.max(16, page.width - el.x);
    if (aspectLocked) {
      h = Math.max(16, Math.round(w / ratio));
    }
  }
  el.w = w;
  el.h = h;
  if (!aspectLocked && h > 0) el.aspectRatio = w / h;
  syncImageStudio(el);
  bus.emit(EVENTS.RENDER_OVERLAYS);
  if (commitImmediate) pushHistory();
  else scheduleHistory();
}

/**
 * Bind Image Studio slider, dimension inputs, text-scale presets, and border buttons.
 */
export function initImageStudio() {
  const wInp = document.getElementById('imgWidthInput');
  const hInp = document.getElementById('imgHeightInput');
  const xInp = document.getElementById('imgPosXInput');
  const yInp = document.getElementById('imgPosYInput');
  const slider = document.getElementById('imgScaleSlider');

  slider?.addEventListener('input', () => {
    const val = Number(slider.value);
    if (!Number.isFinite(val) || val < 16) return;
    applyImageWidth(val, false);
  });

  wInp?.addEventListener('input', () => {
    const val = Number(wInp.value);
    if (!Number.isFinite(val) || val < 16) return;
    applyImageWidth(val, false);
  });

  hInp?.addEventListener('input', () => {
    const val = Number(hInp.value);
    if (!Number.isFinite(val) || val < 16) return;
    applyImageHeight(val, false);
  });

  xInp?.addEventListener('input', () => {
    const owner = getSelectedImageOwner();
    const val = Number(xInp.value);
    if (!owner || !Number.isFinite(val)) return;
    owner.el.x = Math.round(Math.max(0, Math.min(owner.page.width - owner.el.w, val)));
    bus.emit(EVENTS.RENDER_OVERLAYS);
    scheduleHistory();
  });

  yInp?.addEventListener('input', () => {
    const owner = getSelectedImageOwner();
    const val = Number(yInp.value);
    if (!owner || !Number.isFinite(val)) return;
    owner.el.y = Math.round(Math.max(0, Math.min(owner.page.height - owner.el.h, val)));
    bus.emit(EVENTS.RENDER_OVERLAYS);
    scheduleHistory();
  });

  document.getElementById('btnImgLockAspect')?.addEventListener('click', () => {
    aspectLocked = !aspectLocked;
    const owner = getSelectedImageOwner();
    if (owner) {
      if (aspectLocked && owner.el.h > 0) {
        owner.el.aspectRatio = owner.el.w / owner.el.h;
      }
      syncImageStudio(owner.el);
    }
  });

  document.querySelectorAll('[data-imgpreset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const owner = getSelectedImageOwner();
      if (!owner) return;
      const preset = btn.dataset.imgpreset;
      const refFont = getPageRefFontSize(owner.page);
      aspectLocked = true;
      if (preset === 'line') {
        applyImageHeight(Math.round(refFont * 1.4), true);
      } else if (preset === 'text') {
        applyImageHeight(Math.round(refFont * 3.8), true);
      } else if (preset === 'medium') {
        applyImageWidth(260, true);
      } else if (preset === 'half') {
        applyImageWidth(Math.round(owner.page.width * 0.5), true);
      } else if (preset === 'reset') {
        const natW = owner.el.naturalWidth || owner.el._img?.naturalWidth || owner.el.w;
        const natH = owner.el.naturalHeight || owner.el._img?.naturalHeight || owner.el.h;
        if (natH > 0) owner.el.aspectRatio = natW / natH;
        applyImageWidth(owner.el.w, true);
      }
    });
  });

  document.querySelectorAll('.img-border-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const owner = getSelectedImageOwner();
      if (!owner) return;
      owner.el.borderStyle = btn.dataset.imgborder === 'frame' ? 'frame' : 'none';
      syncImageStudio(owner.el);
      bus.emit(EVENTS.RENDER_OVERLAYS);
      pushHistory();
    });
  });
}
