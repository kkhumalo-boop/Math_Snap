/**
 * Text Note Studio and Pen & Ink Studio controllers, plus shared Format module
 * (color swatches, font size slider, and CLEAR/BOX backing).
 * Supports mixed prose + inline ($...$) / display ($$...$$) LaTeX inside Text Notes.
 */

import { state, selectedElement } from '../core/state.js';
import { bus, EVENTS } from '../core/events.js';
import { pushHistory, scheduleHistory } from '../core/history.js';
import { scheduleSingleMathUpdate, scheduleSingleTextUpdate } from '../engines/mathRenderer.js';

function updateBgButtons(mode) {
  document.querySelectorAll('.sbg-btn').forEach((b) => {
    const act = b.dataset.sbg === mode;
    b.style.backgroundColor = act ? 'var(--gold)' : 'transparent';
    b.style.color = act ? 'var(--gold-ink)' : 'inherit';
  });
}

function updateActiveSwatches(selColor, penColor) {
  if (selColor) {
    document.querySelectorAll('[data-scolor]').forEach((b) => {
      b.classList.toggle('swatch-active', b.dataset.scolor.toLowerCase() === selColor.toLowerCase());
    });
  }
  if (penColor) {
    document.querySelectorAll('[data-pcolor]').forEach((b) => {
      b.classList.toggle('swatch-active', b.dataset.pcolor.toLowerCase() === penColor.toLowerCase());
    });
  }
}

function updateTextStyleButtons(sel) {
  const bBtn = document.getElementById('btnTextBold');
  const iBtn = document.getElementById('btnTextItalic');
  if (bBtn) {
    bBtn.style.backgroundColor = sel?.bold ? 'var(--gold)' : '';
    bBtn.style.color = sel?.bold ? 'var(--gold-ink)' : '';
  }
  if (iBtn) {
    iBtn.style.backgroundColor = sel?.italic ? 'var(--gold)' : '';
    iBtn.style.color = sel?.italic ? 'var(--gold-ink)' : '';
  }
}

/**
 * Determine whether the caret offset inside a text string is already inside
 * an active $...$, $$...$$, \(...\), or \[...\] LaTeX block.
 */
function isCursorInsideMath(text, pos) {
  let i = 0;
  let mode = null; // null | '$' | '$$' | '\\(' | '\\['
  while (i < pos && i < text.length) {
    if (text[i] === '\\' && text[i + 1] === '$') {
      i += 2;
      continue;
    }
    if (mode === null) {
      if (text[i] === '$' && text[i + 1] === '$') {
        mode = '$$';
        i += 2;
        continue;
      }
      if (text[i] === '$') {
        mode = '$';
        i += 1;
        continue;
      }
      if (text[i] === '\\' && text[i + 1] === '(') {
        mode = '\\(';
        i += 2;
        continue;
      }
      if (text[i] === '\\' && text[i + 1] === '[') {
        mode = '\\[';
        i += 2;
        continue;
      }
    } else if (mode === '$$') {
      if (text[i] === '$' && text[i + 1] === '$') {
        mode = null;
        i += 2;
        continue;
      }
    } else if (mode === '$') {
      if (text[i] === '$') {
        mode = null;
        i += 1;
        continue;
      }
    } else if (mode === '\\(') {
      if (text[i] === '\\' && text[i + 1] === ')') {
        mode = null;
        i += 2;
        continue;
      }
    } else if (mode === '\\[') {
      if (text[i] === '\\' && text[i + 1] === ']') {
        mode = null;
        i += 2;
        continue;
      }
    }
    i += 1;
  }
  return mode !== null;
}

/**
 * Insert a LaTeX snippet or wrap the current selection in #textNoteInput.
 */
function insertTextLatex(before, after = '', autoWrapMath = false) {
  const ta = document.getElementById('textNoteInput');
  const sel = selectedElement();
  if (!ta || !sel || sel.type !== 'text') return;

  const val = ta.value || '';
  const start = ta.selectionStart ?? val.length;
  const end = ta.selectionEnd ?? val.length;
  const chosen = val.slice(start, end);

  let prefix = before;
  let suffix = after;
  if (autoWrapMath && !isCursorInsideMath(val, start)) {
    prefix = '$' + prefix;
    suffix = suffix + '$';
  }

  const inserted = prefix + chosen + suffix;
  ta.value = val.slice(0, start) + inserted + val.slice(end);
  const caretPos = start + prefix.length + chosen.length;
  ta.focus();
  ta.setSelectionRange(caretPos, caretPos);

  sel.text = ta.value;
  scheduleSingleTextUpdate(sel);
  scheduleHistory();
}

/**
 * Sync shared format controls (font size & CLEAR/BOX backing) for math/text elements.
 * @param {import('../core/contracts.js').MathElement | import('../core/contracts.js').TextElement} sel
 */
export function syncFormatModule(sel) {
  const slider = document.getElementById('fontSizeSlider');
  const badge = document.getElementById('sizeValBadge');
  if (slider) slider.value = sel.fontSize;
  if (badge) badge.textContent = sel.fontSize;
  updateBgButtons(sel.bgMode);
  updateActiveSwatches(sel.color, state.inkColor);
}

/**
 * Sync Text Studio inputs when a text note element is selected.
 * @param {import('../core/contracts.js').TextElement} sel
 * @param {boolean} [syncFieldValue=false]
 */
export function syncTextStudio(sel, syncFieldValue = false) {
  updateTextStyleButtons(sel);
  if (!syncFieldValue) return;
  const noteInput = document.getElementById('textNoteInput');
  const fontPicker = document.getElementById('textFontPicker');
  if (noteInput) noteInput.value = sel.text || '';
  if (fontPicker) fontPicker.value = sel.fontFamily || 'Space Grotesk, sans-serif';
}

/**
 * Initialize Text Studio, Format module, and Pen Studio controls.
 */
export function initTextAndPenStudio() {
  document.querySelectorAll('[data-scolor]').forEach((b) =>
    b.addEventListener('click', () => {
      const sel = selectedElement();
      if (!sel) return;
      sel.color = b.dataset.scolor;
      state.defaultColor = sel.color;
      updateActiveSwatches(sel.color, null);
      if (sel.type === 'math') scheduleSingleMathUpdate(sel);
      else if (sel.type === 'text') scheduleSingleTextUpdate(sel);
      else bus.emit(EVENTS.RENDER_OVERLAYS);
      pushHistory();
    })
  );

  document.getElementById('fontSizeSlider')?.addEventListener('input', (e) => {
    const sel = selectedElement();
    if (!sel || !sel.fontSize) return;
    sel.fontSize = Number(e.target.value);
    state.defaultFontSize = sel.fontSize;
    const badge = document.getElementById('sizeValBadge');
    if (badge) badge.textContent = sel.fontSize;
    if (sel.type === 'math') scheduleSingleMathUpdate(sel);
    else if (sel.type === 'text') scheduleSingleTextUpdate(sel);
    else bus.emit(EVENTS.RENDER_OVERLAYS);
    scheduleHistory();
  });

  document.querySelectorAll('.sbg-btn').forEach((b) =>
    b.addEventListener('click', () => {
      const sel = selectedElement();
      if (!sel) return;
      sel.bgMode = b.dataset.sbg;
      state.defaultBg = sel.bgMode;
      bus.emit(EVENTS.RENDER_OVERLAYS);
      syncFormatModule(sel);
      pushHistory();
    })
  );

  document.getElementById('textNoteInput')?.addEventListener('input', (e) => {
    const sel = selectedElement();
    if (!sel || sel.type !== 'text') return;
    sel.text = e.target.value;
    scheduleSingleTextUpdate(sel);
    scheduleHistory();
  });

  document.querySelectorAll('[data-tlatex]').forEach((b) =>
    b.addEventListener('click', () => {
      const kind = b.dataset.tlatex;
      if (kind === 'inline') insertTextLatex('$', '$', false);
      else if (kind === 'display') insertTextLatex('\n$$\n', '\n$$\n', false);
      else if (kind === 'frac') insertTextLatex('\\frac{', '}{}', true);
      else if (kind === 'sqrt') insertTextLatex('\\sqrt{', '}', true);
      else if (kind === 'pow') insertTextLatex('^{', '}', true);
      else if (kind === 'int') insertTextLatex('\\int ', ' \\,dx', true);
      else if (kind === 'dint') insertTextLatex('\\int_{', '}^{} ', true);
    })
  );

  document.getElementById('textFontPicker')?.addEventListener('change', (e) => {
    const sel = selectedElement();
    if (!sel || sel.type !== 'text') return;
    sel.fontFamily = e.target.value;
    bus.emit(EVENTS.RENDER_OVERLAYS);
    pushHistory();
  });

  document.getElementById('btnTextBold')?.addEventListener('click', () => {
    const sel = selectedElement();
    if (!sel || sel.type !== 'text') return;
    sel.bold = !sel.bold;
    updateTextStyleButtons(sel);
    bus.emit(EVENTS.RENDER_OVERLAYS);
    pushHistory();
  });

  document.getElementById('btnTextItalic')?.addEventListener('click', () => {
    const sel = selectedElement();
    if (!sel || sel.type !== 'text') return;
    sel.italic = !sel.italic;
    updateTextStyleButtons(sel);
    bus.emit(EVENTS.RENDER_OVERLAYS);
    pushHistory();
  });

  document.querySelectorAll('[data-pcolor]').forEach((b) =>
    b.addEventListener('click', () => {
      state.inkColor = b.dataset.pcolor;
      updateActiveSwatches(null, state.inkColor);
      const sw = document.getElementById('totemPenSwatch');
      if (sw) sw.style.backgroundColor = state.inkColor;
    })
  );

  document.getElementById('penSizeSlider')?.addEventListener('input', (e) => {
    state.inkWidth = Number(e.target.value);
    const lbl = document.getElementById('penSizeLbl');
    const badge = document.getElementById('totemPenWidth');
    if (lbl) lbl.textContent = state.inkWidth + 'px';
    if (badge) badge.textContent = state.inkWidth + 'px';
  });

  document.getElementById('chkHighlighter')?.addEventListener('change', (e) => {
    state.highlighterMode = e.target.checked;
  });
  updateActiveSwatches(state.defaultColor, state.inkColor);
}
