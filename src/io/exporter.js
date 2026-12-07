/**
 * High-resolution document exporter & interactive Save/Export format modal.
 * Supports Multi-Page PDF, PNG, JPG, WebP, and lossless .mathsnap.json projects,
 * with user-chosen sheet scope (All Combined vs. Active Sheet), scale (1x/2x/3x),
 * custom filename, and optional 1920s Black & White monochrome output.
 */

import { state, currentPage, serializeClean } from '../core/state.js';
import { showToast } from '../core/toast.js';
import { drawGraph } from '../engines/graphCache.js';
import { getMathSvg, parseMixedTextLatex } from '../engines/mathRenderer.js';
import { drawStroke } from '../engines/strokeRenderer.js';

const FORMAT_META = {
  pdf: { ext: '.pdf', label: 'PDF Document', mime: 'application/pdf' },
  png: { ext: '.png', label: 'PNG Image', mime: 'image/png' },
  jpeg: { ext: '.jpg', label: 'JPG Image', mime: 'image/jpeg' },
  webp: { ext: '.webp', label: 'WebP Image', mime: 'image/webp' },
  json: { ext: '.mathsnap.json', label: 'MathSnap Project', mime: 'application/json' },
};

const exportPrefs = {
  format: 'pdf',
  scope: 'all',
  scale: 1,
  bw1920s: false,
};

/**
 * Rasterize an SVG element returned by getMathSvg into an Image with dimensions.
 * @param {SVGElement | HTMLElement} svg
 * @param {string} color
 * @returns {Promise<{ img: HTMLImageElement, w: number, h: number, vAlignPx: number } | null>}
 */
function rasterizeMathSvg(svg, color) {
  return new Promise((res) => {
    if (!svg || svg.tagName.toLowerCase() !== 'svg') {
      res(null);
      return;
    }
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const w = parseFloat(svg.getAttribute('width')) || 100;
    const h = parseFloat(svg.getAttribute('height')) || 40;
    const vAlignPx = parseFloat(svg.dataset?.valignPx || '0') || 0;
    svg.setAttribute('width', String(Math.round(w)));
    svg.setAttribute('height', String(Math.round(h)));

    const str = new XMLSerializer().serializeToString(svg).replace(/currentColor/g, color);
    const img = new Image();
    img.onload = () => res({ img, w, h, vAlignPx });
    img.onerror = () => res(null);
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(str);
  });
}

/**
 * Apply authentic 1920s high-contrast silver-gelatin monochrome conversion to a canvas.
 * @param {HTMLCanvasElement} canvas
 */
function apply1920sMonochrome(canvas) {
  const ctx = canvas.getContext('2d');
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;
  const contrast = 1.18;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const adj = Math.max(0, Math.min(255, (lum - 128) * contrast + 128));
    d[i] = adj;
    d[i + 1] = adj;
    d[i + 2] = adj;
  }
  ctx.putImageData(imgData, 0, 0);
}

/**
 * Draw a TextElement (including inline $...$ and display $$...$$ LaTeX)
 * onto an export canvas context.
 * @param {CanvasRenderingContext2D} ctx
 * @param {import('../core/contracts.js').TextElement} el
 * @returns {Promise<void>}
 */
export async function drawTextOnCanvas(ctx, el) {
  const fontSize = el.fontSize || 24;
  const baseLineH = fontSize * 1.45;
  const padY = el.bgMode === 'clear' ? Math.round(fontSize * 0.08) : Math.round(fontSize * 0.24);
  const padX = el.bgMode === 'clear' ? Math.round(fontSize * 0.08) : Math.round(fontSize * 0.34);
  const maxWrapW = el.w ? Math.max(40, el.w - padX * 2) : Infinity;

  ctx.save();
  ctx.font = `${el.italic ? 'italic' : 'normal'} ${el.bold ? '700' : '500'} ${fontSize}px ${el.fontFamily || 'Space Grotesk, sans-serif'}`;

  const segments = parseMixedTextLatex(el.text || '');
  const rows = [];
  let curItems = [];
  let curW = 0;

  const commitInlineRow = () => {
    let maxAbove = fontSize * 0.92;
    let maxBelow = fontSize * 0.45;
    for (const it of curItems) {
      if (it.kind === 'svg') {
        const below = Math.max(0, -it.vAlignPx);
        const above = Math.max(fontSize * 0.6, it.h - below);
        maxAbove = Math.max(maxAbove, above);
        maxBelow = Math.max(maxBelow, below);
      }
    }
    const rowH = Math.max(baseLineH, maxAbove + maxBelow + fontSize * 0.12);
    rows.push({ kind: 'inline', items: curItems, w: curW, h: rowH, baseline: maxAbove });
    curItems = [];
    curW = 0;
  };

  for (const seg of segments) {
    if (seg.type === 'display-math') {
      if (!seg.value.trim()) continue;
      if (curItems.length) commitInlineRow();
      const svg = getMathSvg(seg.value, el.color, fontSize, true);
      const rast = await rasterizeMathSvg(svg, el.color);
      if (rast) {
        rows.push({ kind: 'display', img: rast.img, w: rast.w, h: rast.h + fontSize * 0.35, imgH: rast.h });
      } else {
        const w = ctx.measureText(seg.value).width;
        rows.push({ kind: 'inline', items: [{ kind: 'text', text: seg.value, w }], w, h: baseLineH, baseline: fontSize * 0.92 });
      }
    } else if (seg.type === 'inline-math') {
      if (!seg.value.trim()) continue;
      const svg = getMathSvg(seg.value, el.color, fontSize, false);
      const rast = await rasterizeMathSvg(svg, el.color);
      if (rast) {
        const padGap = 2;
        if (curW > 0 && curW + rast.w + padGap > maxWrapW) commitInlineRow();
        curItems.push({ kind: 'svg', img: rast.img, w: rast.w, h: rast.h, vAlignPx: rast.vAlignPx });
        curW += rast.w + padGap;
      } else {
        const w = ctx.measureText(seg.value).width;
        if (curW > 0 && curW + w > maxWrapW) commitInlineRow();
        curItems.push({ kind: 'text', text: seg.value, w });
        curW += w;
      }
    } else {
      const lines = seg.value.split('\n');
      lines.forEach((line, idx) => {
        if (idx > 0) commitInlineRow();
        if (!line) return;
        const tokens = maxWrapW < Infinity ? line.match(/\S+|\s+/g) || [line] : [line];
        for (const tok of tokens) {
          const w = ctx.measureText(tok).width;
          if (curW > 0 && curW + w > maxWrapW && tok.trim()) {
            commitInlineRow();
          }
          curItems.push({ kind: 'text', text: tok, w });
          curW += w;
        }
      });
    }
  }
  if (curItems.length || rows.length === 0) commitInlineRow();

  let contentW = 0;
  let contentH = 0;
  for (const r of rows) {
    contentW = Math.max(contentW, r.w);
    contentH += r.h;
  }
  const boxW = el.w ? Math.max(el.w, contentW + padX * 2) : contentW + padX * 2;
  const boxH = el.h ? Math.max(Number(el.h), contentH + padY * 2) : contentH + padY * 2;

  if (el.bgMode !== 'clear') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(el.x, el.y, boxW, boxH);
    ctx.strokeStyle = '#11110F';
    ctx.lineWidth = 2;
    ctx.strokeRect(el.x, el.y, boxW, boxH);
  }

  ctx.fillStyle = el.color;
  ctx.textBaseline = 'alphabetic';

  let yCursor = el.y + padY;
  for (const r of rows) {
    if (r.kind === 'display') {
      const dx = el.x + padX + Math.max(0, (boxW - padX * 2 - r.w) / 2);
      const dy = yCursor + (r.h - r.imgH) / 2;
      ctx.drawImage(r.img, dx, dy, r.w, r.imgH);
    } else {
      let xCursor = el.x + padX;
      const baseY = yCursor + r.baseline;
      for (const it of r.items) {
        if (it.kind === 'text') {
          ctx.fillText(it.text, xCursor, baseY);
          xCursor += it.w;
        } else if (it.kind === 'svg') {
          const imgTop = baseY - it.h - it.vAlignPx;
          ctx.drawImage(it.img, xCursor, imgTop, it.w, it.h);
          xCursor += it.w + 2;
        }
      }
    }
    yCursor += r.h;
  }

  ctx.restore();
}

/**
 * Rasterize a MathJax SVG MathElement onto an export canvas context.
 * @param {CanvasRenderingContext2D} ctx
 * @param {import('../core/contracts.js').MathElement} el
 * @returns {Promise<void>}
 */
export async function drawMathOnCanvas(ctx, el) {
  const svg = getMathSvg(el.latex, el.color, el.fontSize, true);
  const rast = await rasterizeMathSvg(svg, el.color);
  if (!rast) return;

  const padY = el.bgMode === 'clear' ? Math.round(el.fontSize * 0.08) : Math.round(el.fontSize * 0.24);
  const padX = el.bgMode === 'clear' ? Math.round(el.fontSize * 0.08) : Math.round(el.fontSize * 0.34);

  ctx.save();
  if (el.bgMode !== 'clear') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(el.x, el.y, rast.w + padX * 2, rast.h + padY * 2);
    ctx.strokeStyle = '#11110F';
    ctx.lineWidth = 2;
    ctx.strokeRect(el.x, el.y, rast.w + padX * 2, rast.h + padY * 2);
  }
  ctx.drawImage(rast.img, el.x + padX, el.y + padY, rast.w, rast.h);
  ctx.restore();
}


/**
 * Draw a resizable ImageElement overlay onto an export canvas context.
 * @param {CanvasRenderingContext2D} ctx
 * @param {import('../core/contracts.js').ImageElement} el
 * @returns {Promise<void>}
 */
export async function drawImageOnCanvas(ctx, el) {
  if (!el.src) return;
  const img = await new Promise((resolve) => {
    if (el._img && el._img.complete && el._img.naturalWidth > 0) {
      resolve(el._img);
      return;
    }
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => resolve(null);
    im.src = el.src;
  });
  if (!img) return;
  ctx.save();
  ctx.drawImage(img, el.x, el.y, el.w, el.h);
  if (el.borderStyle === 'frame') {
    ctx.strokeStyle = '#11110F';
    ctx.lineWidth = 2;
    ctx.strokeRect(el.x, el.y, el.w, el.h);
  }
  ctx.restore();
}

/**
 * Composite a page's background image and all visible elements onto an offscreen canvas.
 * @param {import('../core/contracts.js').Page} page
 * @param {{ scale?: number, bw1920s?: boolean }} [opts]
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function renderPageToExportCanvas(page, opts = {}) {
  const scale = Math.max(1, Math.min(3, Number(opts.scale) || 1));
  const c = document.createElement('canvas');
  c.width = Math.round(page.width * scale);
  c.height = Math.round(page.height * scale);
  const ctx = c.getContext('2d');
  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, page.width, page.height);
  ctx.drawImage(page.img, 0, 0, page.width, page.height);

  for (const el of page.elements) {
    if (el.visible === false) continue;
    if (el.type === 'stroke') drawStroke(ctx, el);
    else if (el.type === 'graph') drawGraph(ctx, el, el.x, el.y, el.w, el.h);
    else if (el.type === 'text' && (el.text || '').trim()) await drawTextOnCanvas(ctx, el);
    else if (el.type === 'math' && (el.latex || '').trim()) await drawMathOnCanvas(ctx, el);
    else if (el.type === 'image' && el.src) await drawImageOnCanvas(ctx, el);
  }
  ctx.restore();

  if (opts.bw1920s) {
    apply1920sMonochrome(c);
  }
  return c;
}

/**
 * Stitch multiple rendered page canvases vertically into one combined raster sheet.
 * @param {HTMLCanvasElement[]} canvases
 * @param {number} [gap=24]
 * @returns {HTMLCanvasElement}
 */
function stitchCanvasesVertically(canvases, gap = 24) {
  if (canvases.length === 1) return canvases[0];
  let maxW = 0;
  let totalH = 0;
  for (const c of canvases) {
    if (c.width > maxW) maxW = c.width;
    totalH += c.height + gap;
  }
  totalH = Math.max(1, totalH - gap);

  const out = document.createElement('canvas');
  out.width = maxW;
  out.height = totalH;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, maxW, totalH);

  let y = 0;
  for (const c of canvases) {
    const x = Math.round((maxW - c.width) / 2);
    ctx.drawImage(c, x, y);
    y += c.height + gap;
  }
  return out;
}

function sanitizeBaseName(raw, fallback = 'MathSnap_Document') {
  const cleaned = String(raw || '')
    .trim()
    .replace(/\.(pdf|png|jpe?g|webp|mathsnap\.json|json)$/i, '')
    .replace(/[\\/:*?"<>|]+/g, '_');
  return cleaned || fallback;
}

/**
 * Download the complete multi-page workspace as a .mathsnap.json file.
 * @param {string} [baseName]
 */
export function saveProjectJson(baseName) {
  if (!state.pages.length) return;
  const name = sanitizeBaseName(baseName, 'mathsnap_project');
  const payload = {
    version: 8,
    pages: state.pages.map((p) => ({
      name: p.name,
      width: p.width,
      height: p.height,
      bgDataUrl: p.bgDataUrl,
      elements: serializeClean(p.elements),
    })),
  };
  const a = document.createElement('a');
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload)], { type: 'application/json' }));
  a.href = url;
  a.download = `${name}.mathsnap.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  showToast(`SAVED ${name}.mathsnap.json`, 'success');
}

/**
 * Export the workspace in the user-chosen format, scope, resolution scale, and tone.
 * @param {'pdf' | 'png' | 'jpeg' | 'webp' | 'json'} fmt
 * @param {{ scope?: 'all' | 'active', scale?: number, filename?: string, bw1920s?: boolean }} [opts]
 */
export async function exportDocument(fmt, opts = {}) {
  if (!state.pages.length) {
    showToast('OPEN OR ADD A SHEET FIRST', 'error');
    return;
  }

  const format = FORMAT_META[fmt] ? fmt : 'pdf';
  const scope = opts.scope === 'active' ? 'active' : 'all';
  const scale = Math.max(1, Math.min(3, Number(opts.scale) || 1));
  const bw1920s = Boolean(opts.bw1920s);
  const active = currentPage() || state.pages[0];
  const defaultBase =
    state.pages.length > 1 && scope === 'all'
      ? 'MathSnap_Combined'
      : sanitizeBaseName(active.name, 'MathSnap_Sheet') + '_solved';
  const baseName = sanitizeBaseName(opts.filename, defaultBase);

  if (format === 'json') {
    saveProjectJson(baseName);
    return;
  }

  const targetPages = scope === 'active' ? [active] : state.pages;

  if (format === 'pdf') {
    if (!window.jspdf || !window.jspdf.jsPDF) {
      showToast('PDF EXPORT ENGINE NOT READY', 'error');
      return;
    }
    showToast(`GENERATING ${targetPages.length}-PAGE PDF...`);
    const { jsPDF } = window.jspdf;
    let pdf = null;
    for (let i = 0; i < targetPages.length; i++) {
      const p = targetPages[i];
      const c = await renderPageToExportCanvas(p, { scale, bw1920s });
      const orient = p.width >= p.height ? 'l' : 'p';
      if (i === 0) {
        pdf = new jsPDF({
          orientation: orient,
          unit: 'px',
          format: [p.width, p.height],
          hotfixes: ['px_scaling'],
        });
      } else {
        pdf.addPage([p.width, p.height], orient);
      }
      pdf.addImage(c.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, p.width, p.height);
    }
    pdf.save(`${baseName}.pdf`);
    showToast(`SAVED ${baseName}.pdf`, 'success');
    return;
  }

  showToast(`RENDERING ${FORMAT_META[format].label.toUpperCase()}...`);
  const canvases = [];
  for (const p of targetPages) {
    canvases.push(await renderPageToExportCanvas(p, { scale, bw1920s }));
  }
  const finalCanvas = stitchCanvasesVertically(canvases, Math.round(24 * scale));
  const meta = FORMAT_META[format];
  const quality = format === 'png' ? undefined : 0.95;
  const a = document.createElement('a');
  a.download = `${baseName}${meta.ext}`;
  a.href = finalCanvas.toDataURL(meta.mime, quality);
  a.click();
  showToast(`SAVED ${baseName}${meta.ext}`, 'success');
}

function refreshExportModalUi() {
  const isJson = exportPrefs.format === 'json';
  const meta = FORMAT_META[exportPrefs.format] || FORMAT_META.pdf;

  document.querySelectorAll('[data-exp-fmt]').forEach((btn) => {
    btn.classList.toggle('is-selected', btn.dataset.expFmt === exportPrefs.format);
  });
  document.querySelectorAll('[data-exp-scope]').forEach((btn) => {
    btn.classList.toggle('is-selected', btn.dataset.expScope === exportPrefs.scope);
    btn.disabled = isJson;
  });
  document.querySelectorAll('[data-exp-scale]').forEach((btn) => {
    btn.classList.toggle('is-selected', Number(btn.dataset.expScale) === exportPrefs.scale);
    btn.disabled = isJson;
  });

  const rasterOpts = document.getElementById('expRasterOptions');
  if (rasterOpts) rasterOpts.classList.toggle('opacity-40', isJson);

  const bwChk = document.getElementById('expBw1920s');
  if (bwChk) {
    bwChk.checked = exportPrefs.bw1920s;
    bwChk.disabled = isJson;
  }

  const extBadge = document.getElementById('expExtBadge');
  if (extBadge) extBadge.textContent = meta.ext;

  const summary = document.getElementById('expSummaryLine');
  if (summary) {
    const sheetCount = state.pages.length;
    if (isJson) {
      summary.textContent = `ALL ${sheetCount} SHEET(S) · RE-OPENABLE PROJECT`;
    } else {
      const scopeTxt =
        exportPrefs.scope === 'all'
          ? `ALL ${sheetCount} SHEET(S) COMBINED`
          : `ACTIVE SHEET ${state.currentPageIdx + 1} OF ${sheetCount}`;
      const bwTxt = exportPrefs.bw1920s ? ' · 1920s B&W' : '';
      summary.textContent = `${scopeTxt} · ${exportPrefs.scale}× SCALE${bwTxt}`;
    }
  }
}

/**
 * Close the interactive Save & Export format modal.
 */
export function closeExportModal() {
  document.getElementById('exportModal')?.classList.add('hidden');
}

/**
 * Open the interactive Save & Export format chooser modal.
 * @param {'pdf' | 'png' | 'jpeg' | 'webp' | 'json'} [initialFmt]
 */
export function openExportModal(initialFmt) {
  if (!state.pages.length) {
    showToast('OPEN OR ADD A SHEET FIRST', 'error');
    return;
  }
  if (initialFmt && FORMAT_META[initialFmt]) {
    exportPrefs.format = initialFmt;
  }
  const active = currentPage() || state.pages[0];
  exportPrefs.bw1920s = document.documentElement.getAttribute('data-theme') === 'bw1920s';

  const nameInput = document.getElementById('expFilename');
  if (nameInput) {
    nameInput.value =
      state.pages.length > 1
        ? 'MathSnap_Combined'
        : sanitizeBaseName(active.name, 'MathSnap_Sheet') + '_solved';
  }

  refreshExportModalUi();
  document.getElementById('exportModal')?.classList.remove('hidden');
  setTimeout(() => nameInput?.select(), 20);
}

/**
 * Bind interactive Save & Export modal buttons and keyboard handlers.
 */
export function initExportModal() {
  const modal = document.getElementById('exportModal');
  if (!modal) return;

  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeExportModal();
  });

  document.getElementById('btnCloseExportModal')?.addEventListener('click', closeExportModal);
  document.getElementById('btnCancelExport')?.addEventListener('click', closeExportModal);

  document.querySelectorAll('[data-exp-fmt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      exportPrefs.format = btn.dataset.expFmt;
      refreshExportModalUi();
    });
  });

  document.querySelectorAll('[data-exp-scope]').forEach((btn) => {
    btn.addEventListener('click', () => {
      exportPrefs.scope = btn.dataset.expScope;
      refreshExportModalUi();
    });
  });

  document.querySelectorAll('[data-exp-scale]').forEach((btn) => {
    btn.addEventListener('click', () => {
      exportPrefs.scale = Number(btn.dataset.expScale) || 1;
      refreshExportModalUi();
    });
  });

  document.getElementById('expBw1920s')?.addEventListener('change', (e) => {
    exportPrefs.bw1920s = Boolean(e.target.checked);
    refreshExportModalUi();
  });

  document.getElementById('btnConfirmExport')?.addEventListener('click', async () => {
    const filename = document.getElementById('expFilename')?.value || '';
    closeExportModal();
    await exportDocument(exportPrefs.format, {
      scope: exportPrefs.scope,
      scale: exportPrefs.scale,
      filename,
      bw1920s: exportPrefs.bw1920s,
    });
  });
}
