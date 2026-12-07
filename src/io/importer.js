/**
 * File importer for PDF documents (via PDF.js), images (PNG/JPG/WEBP/SVG),
 * and saved .mathsnap.json projects into the unified multi-sheet edit space,
 * plus right-sized resizable image overlay insertion onto active sheets.
 */

import { state, uid, currentPage, selectedElement, findElementOwner } from '../core/state.js';
import { bus, EVENTS } from '../core/events.js';
import { resetHistory, pushHistory } from '../core/history.js';
import { showToast } from '../core/toast.js';
import {
  addPage,
  addSheetPage,
  rebuildUnifiedStageBoards,
  setActivePage,
  loadImage,
  sheetToStageCoords,
} from './pageManager.js';
import { fitPageToViewport } from '../stage/viewport.js';
import { spawnImageAt } from '../stage/stageController.js';

const PDF_WORKER_URL =
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

/**
 * Configure the PDF.js worker script if pdfjsLib is loaded globally.
 */
export function initPdfWorker() {
  if (typeof window !== 'undefined' && window.pdfjsLib) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER_URL;
  }
}

initPdfWorker();

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const rd = new FileReader();
    rd.onload = (e) => resolve(e.target.result);
    rd.onerror = reject;
    rd.readAsDataURL(file);
  });
}

/**
 * Insert one or more image files as right-sized, resizable overlay elements on the
 * active sheet (creating a standard blank drafting sheet first if workspace is empty).
 * @param {File[]} files
 * @param {{ x: number, y: number } | null} [stagePt=null]
 */
export async function insertImageFilesAt(files, stagePt = null) {
  const imageFiles = Array.from(files || []).filter(
    (f) => f && ((f.type && f.type.startsWith('image/')) || /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(f.name || ''))
  );
  if (!imageFiles.length) return;

  if (!state.pages.length) {
    await addSheetPage('blank');
  }
  const p = currentPage() || state.pages[0];
  if (!p) return;

  // Capture selected text/equation reference before spawning changes selection
  const prevSel = selectedElement();
  const prevOwner = prevSel ? findElementOwner(prevSel.id) : null;
  const refFontSize =
    prevSel && (prevSel.type === 'text' || prevSel.type === 'math')
      ? Number(prevSel.fontSize) || state.defaultFontSize
      : undefined;

  let baseStage = stagePt;
  if (!baseStage) {
    if (prevOwner && (prevSel.type === 'text' || prevSel.type === 'math')) {
      const node = document.querySelector(`#overlayLayer [data-id="${prevSel.id}"]`);
      const selH = node ? Math.round(node.offsetHeight) : Math.round((refFontSize || 30) * 1.6);
      baseStage = sheetToStageCoords(
        prevOwner.pageIdx,
        prevSel.x,
        Math.min(prevOwner.page.height - 64, prevSel.y + selH + 10)
      );
    } else {
      baseStage = sheetToStageCoords(
        state.currentPageIdx >= 0 ? state.currentPageIdx : 0,
        Math.round(p.width * 0.28),
        Math.round(p.height * 0.22)
      );
    }
  }

  let inserted = 0;
  for (let i = 0; i < imageFiles.length; i++) {
    const f = imageFiles[i];
    try {
      const url = await readFileAsDataUrl(f);
      const img = await loadImage(url);
      const natW = img.naturalWidth || img.width || 320;
      const natH = img.naturalHeight || img.height || 240;
      const ratio = natH > 0 ? natW / natH : 1;
      spawnImageAt(
        baseStage.x + i * 24,
        baseStage.y + i * 24,
        url,
        f.name || 'pasted_image.png',
        ratio,
        img,
        { refFontSize }
      );
      inserted++;
    } catch {
      showToast(`COULD NOT INSERT ${f.name || 'IMAGE'}`, 'error');
    }
  }

  if (inserted > 0) {
    showToast(
      inserted === 1
        ? 'IMAGE INSERTED AT TEXT SCALE (DRAG CORNERS TO RESIZE)'
        : `INSERTED ${inserted} TEXT-SCALED IMAGES`,
      'success'
    );
  }
}

/**
 * Load a previously exported .mathsnap.json project file into state.pages.
 * @param {File} file
 * @param {boolean} [append=false]
 * @returns {Promise<{ firstIdx: number, count: number }>}
 */
export async function loadProjectJson(file, append = false) {
  try {
    const data = JSON.parse(await file.text());
    if (!append) {
      state.pages = [];
      state.currentPageIdx = -1;
      state.selectedId = null;
    }
    let firstIdx = -1;
    let count = 0;
    for (const p of data.pages || []) {
      const img = await loadImage(p.bgDataUrl);
      const els = [];
      for (const el of p.elements || []) {
        const copy = { ...el, id: append ? uid() : el.id || uid() };
        if (copy.type === 'graph') {
          copy.w = copy.w || 340;
          copy.h = copy.h || 260;
          copy._dirty = true;
        } else if (copy.type === 'image' && copy.src) {
          copy.w = copy.w || 280;
          copy.h = copy.h || 200;
          copy.aspectRatio = copy.aspectRatio || copy.w / copy.h;
          try {
            copy._img = await loadImage(copy.src);
            if (!copy.naturalWidth && copy._img?.naturalWidth) copy.naturalWidth = copy._img.naturalWidth;
            if (!copy.naturalHeight && copy._img?.naturalHeight) copy.naturalHeight = copy._img.naturalHeight;
          } catch {
            copy._img = null;
          }
        }
        els.push(copy);
      }
      const idx = addPage(p.name, p.width, p.height, p.bgDataUrl, img, els);
      if (firstIdx === -1) firstIdx = idx;
      count++;
    }
    return { firstIdx, count };
  } catch {
    showToast(`COULD NOT LOAD ${file.name}`, 'error');
    return { firstIdx: -1, count: 0 };
  }
}

/**
 * Import and combine one or more PDF, image, or .mathsnap.json files as sheets
 * in the unified multi-sheet edit workspace.
 * Oversized standalone images are normalized to 1200px width so 30px text stays proportional.
 * @param {File[]} files
 * @param {boolean} [replace=false] Replace existing pages when true; append/combine when false
 */
export async function importFiles(files, replace = false) {
  if (!files || !files.length) return;
  initPdfWorker();
  const hadExisting = state.pages.length > 0 && !replace;
  if (replace) {
    state.pages = [];
    state.currentPageIdx = -1;
    state.selectedId = null;
  }

  let first = -1;
  let addedCount = 0;

  for (const f of files) {
    if (f.name.toLowerCase().endsWith('.json')) {
      const res = await loadProjectJson(f, hadExisting || addedCount > 0);
      if (first === -1 && res.firstIdx !== -1) first = res.firstIdx;
      addedCount += res.count;
    } else if (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')) {
      if (!window.pdfjsLib) {
        showToast('PDF ENGINE STILL LOADING...', 'error');
        continue;
      }
      const buf = await f.arrayBuffer();
      const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
      showToast(`LOADING ${pdf.numPages} PAGE(S) FROM ${f.name}...`);
      for (let n = 1; n <= pdf.numPages; n++) {
        const pg = await pdf.getPage(n);
        const vp = pg.getViewport({ scale: 2.0 });
        const c = document.createElement('canvas');
        c.width = Math.round(vp.width);
        c.height = Math.round(vp.height);
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, c.width, c.height);
        await pg.render({ canvasContext: ctx, viewport: vp }).promise;
        const url = c.toDataURL('image/png');
        const img = await loadImage(url);
        const idx = addPage(`${f.name} (p.${n})`, c.width, c.height, url, img);
        if (first === -1) first = idx;
        addedCount++;
      }
    } else if ((f.type && f.type.startsWith('image/')) || /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(f.name || '')) {
      const url = await readFileAsDataUrl(f);
      const img = await loadImage(url);
      const natW = img.naturalWidth || img.width || 1200;
      const natH = img.naturalHeight || img.height || 1550;
      const maxSheetW = 1200;
      const sheetW = natW > maxSheetW ? maxSheetW : natW;
      const sheetH = natW > maxSheetW ? Math.max(200, Math.round(natH * (maxSheetW / natW))) : natH;
      const idx = addPage(f.name, sheetW, sheetH, url, img);
      if (first === -1) first = idx;
      addedCount++;
    }
  }

  if (first !== -1) {
    rebuildUnifiedStageBoards();
    setActivePage(first, { scrollIntoView: hadExisting });
    if (!hadExisting) {
      fitPageToViewport();
      resetHistory();
    } else {
      pushHistory();
    }
    bus.emit(EVENTS.RENDER_ALL);
    bus.emit(EVENTS.STUDIO_SYNC, { syncFieldValue: false });
    if (addedCount > 1 || hadExisting) {
      showToast(
        hadExisting
          ? `COMBINED +${addedCount} SHEET(S) · ${state.pages.length} TOTAL`
          : `OPENED ${addedCount} SHEET(S) IN UNIFIED WORKSPACE`,
        'success'
      );
    }
  }
}
