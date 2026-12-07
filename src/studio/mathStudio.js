/**
 * Equation Studio controller: MathLive WYSIWYG field, raw LaTeX input,
 * cursor navigation, 4 usage-ordered symbol popovers, and matrix builder.
 */

import { state, selectedElement, findElementOwner } from '../core/state.js';
import { sheetToStageCoords } from '../io/pageManager.js';
import { pushHistory, scheduleHistory } from '../core/history.js';
import { scheduleSingleMathUpdate } from '../engines/mathRenderer.js';
import { spawnMathAt } from '../stage/stageController.js';

export const SYMBOL_GROUPS = {
  popBasicCalc: [
    { sym: 'a/b', tex: '\\frac{#@}{#?}' },
    { sym: 'xⁿ', tex: '^{#?}' },
    { sym: '√x', tex: '\\sqrt{#?}' },
    { sym: 'd/dx', tex: '\\frac{d}{dx}' },
    { sym: '∂/∂x', tex: '\\frac{\\partial #?}{\\partial #?}' },
    { sym: '∫', tex: '\\int #? \\,dx' },
    { sym: '∫ₐᵇ', tex: '\\int_{#?}^{#?} #? \\,dx' },
    { sym: '∬', tex: '\\iint_{#?} #? \\,dA' },
    { sym: '∮', tex: '\\oint_{#?} #? \\cdot d\\vec{r}' },
    { sym: '∑', tex: '\\sum_{n=1}^{\\infty} #?' },
    { sym: 'lim', tex: '\\lim_{x \\to #?} #?' },
    { sym: '∇', tex: '\\nabla ' },
    { sym: '[Ans]', tex: '\\boxed{#?}' },
  ],
  popTrigLogs: [
    { sym: 'sin', tex: '\\sin(#?)' },
    { sym: 'cos', tex: '\\cos(#?)' },
    { sym: 'tan', tex: '\\tan(#?)' },
    { sym: 'sin²', tex: '\\sin^{2}(#?)' },
    { sym: 'cos²', tex: '\\cos^{2}(#?)' },
    { sym: 'ln', tex: '\\ln(#?)' },
    { sym: 'log', tex: '\\log_{10}(#?)' },
    { sym: 'exp', tex: '\\exp(#?)' },
    { sym: 'eˣ', tex: 'e^{#?}' },
    { sym: 'π', tex: '\\pi ' },
    { sym: 'sin⁻¹', tex: '\\sin^{-1}(#?)' },
    { sym: 'tan⁻¹', tex: '\\tan^{-1}(#?)' },
  ],
  popLinAlg: [
    { sym: 'v⃗', tex: '\\vec{#?}' },
    { sym: 'û', tex: '\\hat{#?}' },
    { sym: '‖v‖', tex: '\\left\\|\\mathbf{#?}\\right\\|' },
    { sym: '·', tex: '\\cdot ' },
    { sym: '×', tex: '\\times ' },
    { sym: '⟨u,v⟩', tex: '\\langle #?, #? \\rangle' },
    { sym: 'Aᵀ', tex: '^{T}' },
    { sym: 'A⁻¹', tex: '^{-1}' },
  ],
  popGreekLogic: [
    { sym: 'α', tex: '\\alpha ' }, { sym: 'β', tex: '\\beta ' }, { sym: 'θ', tex: '\\theta ' }, { sym: 'λ', tex: '\\lambda ' },
    { sym: 'ω', tex: '\\omega ' }, { sym: 'Δ', tex: '\\Delta ' }, { sym: '∞', tex: '\\infty ' }, { sym: '±', tex: '\\pm ' },
    { sym: 'ℝ', tex: '\\mathbb{R}' }, { sym: 'ℂ', tex: '\\mathbb{C}' }, { sym: 'ℤ', tex: '\\mathbb{Z}' }, { sym: '∈', tex: '\\in ' },
    { sym: '∀', tex: '\\forall ' }, { sym: '∃', tex: '\\exists ' }, { sym: '⇒', tex: '\\implies ' }, { sym: '⇔', tex: '\\iff ' },
    { sym: '≤', tex: '\\leq ' }, { sym: '≥', tex: '\\geq ' }, { sym: '≠', tex: '\\neq ' }, { sym: '≈', tex: '\\approx ' },
  ],
};

function closeAllPopovers() {
  document.querySelectorAll('.sym-popover').forEach((p) => p.classList.add('hidden'));
}

/**
 * Insert LaTeX into the active MathLive field (or append if fallback) and update the selected math node.
 * @param {string} tex
 */
export function insertTexAtCursor(tex) {
  const sel = selectedElement();
  const mathField = document.getElementById('mathField');
  const rawLatexInput = document.getElementById('rawLatexInput');
  if (!sel || sel.type !== 'math') return;

  mathField?.focus();
  if (mathField && typeof mathField.executeCommand === 'function') {
    mathField.executeCommand(['insert', tex, { insertionMode: 'replaceSelection', selectionMode: 'after' }]);
    sel.latex = mathField.value;
    if (rawLatexInput) rawLatexInput.value = sel.latex;
  } else {
    sel.latex = (sel.latex || '') + tex.replace(/#\?|#@/g, '');
    if (rawLatexInput) rawLatexInput.value = sel.latex;
  }
  scheduleSingleMathUpdate(sel);
  pushHistory();
}

/**
 * Render the dynamic matrix grid inputs based on state.matRows and state.matCols.
 */
export function renderMatrixCells() {
  const badge = document.getElementById('matDimBadge');
  const grid = document.getElementById('matrixCellGrid');
  if (!grid) return;
  if (badge) badge.textContent = `${state.matRows}×${state.matCols}`;
  grid.style.gridTemplateColumns = `repeat(${state.matCols}, minmax(0, 1fr))`;
  grid.innerHTML = '';

  for (let r = 0; r < state.matRows; r++) {
    if (!state.matValues[r]) state.matValues[r] = [];
    for (let c = 0; c < state.matCols; c++) {
      if (state.matValues[r][c] === undefined) state.matValues[r][c] = '';
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.placeholder = '0';
      inp.value = state.matValues[r][c];
      inp.className = 'mech-input w-full text-center py-0.5 text-[11px] font-mono select-text';
      inp.addEventListener('input', () => {
        state.matValues[r][c] = inp.value;
      });
      grid.appendChild(inp);
    }
  }
}

/**
 * Sync equation input fields when a math element is selected.
 * @param {import('../core/contracts.js').MathElement} sel
 * @param {boolean} [syncFieldValue=false]
 */
export function syncMathStudio(sel, syncFieldValue = false) {
  const mathField = document.getElementById('mathField');
  const rawLatexInput = document.getElementById('rawLatexInput');
  if (syncFieldValue && mathField && document.activeElement !== mathField) {
    mathField.value = sel.latex || '';
  }
  if (syncFieldValue && rawLatexInput && document.activeElement !== rawLatexInput) {
    rawLatexInput.value = (sel.latex || '').replace(/\placeholder\{[^}]*\}/g, '');
  }
}

/**
 * Initialize symbol popovers, matrix builder, MathLive shortcuts, and raw LaTeX sync.
 */
export function initMathStudio() {
  const mathField = document.getElementById('mathField');
  const rawLatexInput = document.getElementById('rawLatexInput');

  const renderGrid = (container, items) => {
    if (!container) return;
    const g = document.createElement('div');
    g.className = 'grid grid-cols-4 gap-1.5';
    items.forEach((it) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mech-btn h-7 text-xs font-mono font-bold flex items-center justify-center';
      b.textContent = it.sym;
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', () => {
        insertTexAtCursor(it.tex);
        closeAllPopovers();
      });
      g.appendChild(b);
    });
    container.appendChild(g);
  };

  renderGrid(document.getElementById('popBasicCalc'), SYMBOL_GROUPS.popBasicCalc);
  renderGrid(document.getElementById('popTrigLogs'), SYMBOL_GROUPS.popTrigLogs);
  renderGrid(document.getElementById('popLinAlgSyms'), SYMBOL_GROUPS.popLinAlg);
  renderGrid(document.getElementById('popGreekLogic'), SYMBOL_GROUPS.popGreekLogic);
  renderMatrixCells();

  mathField?.addEventListener('input', () => {
    const sel = selectedElement();
    if (!sel || sel.type !== 'math') return;
    sel.latex = mathField.value;
    if (rawLatexInput && document.activeElement !== rawLatexInput) {
      rawLatexInput.value = sel.latex.replace(/\placeholder\{[^}]*\}/g, '');
    }
    scheduleSingleMathUpdate(sel);
    scheduleHistory();
  });

  mathField?.addEventListener(
    'keydown',
    (e) => {
      if (e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        insertTexAtCursor(e.shiftKey ? '\\quad ' : '\\: ');
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        document.getElementById('btnNewEqLine')?.click();
      }
    },
    true
  );

  rawLatexInput?.addEventListener('input', () => {
    const sel = selectedElement();
    if (!sel || sel.type !== 'math') return;
    sel.latex = rawLatexInput.value;
    if (mathField && document.activeElement !== mathField) mathField.value = sel.latex;
    scheduleSingleMathUpdate(sel);
    scheduleHistory();
  });

  document.querySelectorAll('[data-nav]').forEach((b) =>
    b.addEventListener('click', () => {
      mathField?.focus();
      if (mathField && typeof mathField.executeCommand === 'function') {
        mathField.executeCommand(b.dataset.nav);
      }
    })
  );

  document.getElementById('btnInsertSpace')?.addEventListener('click', () => insertTexAtCursor('\\: '));
  document.getElementById('btnInsertText')?.addEventListener('click', () => insertTexAtCursor('\\text{#?}'));
  document.getElementById('btnNewEqLine')?.addEventListener('click', () => {
    const owner = findElementOwner(state.selectedId);
    if (!owner || owner.el.type !== 'math') return;
    const { el, pageIdx } = owner;
    const node = document.getElementById('overlayLayer')?.querySelector(`[data-id="${el.id}"]`);
    const st = sheetToStageCoords(pageIdx, el.x, el.y + (node ? node.offsetHeight : 48) + 14);
    spawnMathAt(st.x, st.y);
  });

  document.getElementById('btnMatRowMinus')?.addEventListener('click', () => {
    state.matRows = Math.max(1, state.matRows - 1);
    renderMatrixCells();
  });
  document.getElementById('btnMatRowPlus')?.addEventListener('click', () => {
    state.matRows = Math.min(5, state.matRows + 1);
    renderMatrixCells();
  });
  document.getElementById('btnMatColMinus')?.addEventListener('click', () => {
    state.matCols = Math.max(1, state.matCols - 1);
    renderMatrixCells();
  });
  document.getElementById('btnMatColPlus')?.addEventListener('click', () => {
    state.matCols = Math.min(5, state.matCols + 1);
    renderMatrixCells();
  });
  document.getElementById('btnInsertMatrix')?.addEventListener('click', () => {
    const env = document.getElementById('matBracket')?.value || 'bmatrix';
    const rows = [];
    for (let r = 0; r < state.matRows; r++) {
      const cols = [];
      for (let c = 0; c < state.matCols; c++) {
        cols.push((state.matValues[r] && state.matValues[r][c]) || '#?');
      }
      rows.push(cols.join(' & '));
    }
    insertTexAtCursor(`\\begin{${env}} ${rows.join(' \\\\ ')} \\end{${env}}`);
    closeAllPopovers();
  });

  if (typeof window !== 'undefined' && window.customElements && window.customElements.whenDefined && mathField) {
    window.customElements.whenDefined('math-field').then(() => {
      mathField.mathVirtualKeyboardPolicy = 'manual';
      mathField.inlineShortcutDuration = 0;
      mathField.inlineShortcuts = {
        ...(mathField.inlineShortcuts || {}),
        vec: '\\vec{#?}',
        hat: '\\hat{#?}',
        norm: '\\left\\|\\mathbf{#?}\\right\\|',
        RR: '\\mathbb{R}',
        CC: '\\mathbb{C}',
        ZZ: '\\mathbb{Z}',
        NN: '\\mathbb{N}',
        int: '\\int #? \\,dx',
        dint: '\\int_{#?}^{#?} #? \\,dx',
        part: '\\partial',
        del: '\\nabla',
        forall: '\\forall ',
        exists: '\\exists ',
        '=>': '\\implies ',
        '<=>': '\\iff ',
        '->': '\\to ',
      };
    });
  }
}
