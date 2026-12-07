/**
 * MathJax v3 SVG equation renderer with memoized cache, mixed text+LaTeX
 * parser ($...$, $$...$$, \(...\), \[...\]), and debounced single-element DOM patching.
 */

import { bus, EVENTS } from '../core/events.js';

const svgCache = new Map();
let singleEqTimer = null;
let singleTextTimer = null;

/**
 * Parse a string containing prose mixed with inline ($...$, \(...\))
 * and display ($$...$$, \[...\]) LaTeX delimiters.
 * Escaped dollar signs (\$) become literal '$'. Unclosed delimiters are kept
 * as literal text so partial typing never breaks rendering.
 *
 * @param {string} raw
 * @returns {Array<{ type: 'text' | 'inline-math' | 'display-math', value: string }>}
 */
export function parseMixedTextLatex(raw) {
  const src = String(raw || '');
  const out = [];
  let buf = '';
  let i = 0;

  const flushText = () => {
    if (buf) {
      out.push({ type: 'text', value: buf });
      buf = '';
    }
  };

  while (i < src.length) {
    // Escaped dollar sign: \$ -> literal $
    if (src[i] === '\\' && src[i + 1] === '$') {
      buf += '$';
      i += 2;
      continue;
    }

    // Display math: $$...$$
    if (src[i] === '$' && src[i + 1] === '$') {
      let j = i + 2;
      let found = -1;
      while (j < src.length - 1) {
        if (src[j] === '\\' && src[j + 1] === '$') {
          j += 2;
          continue;
        }
        if (src[j] === '$' && src[j + 1] === '$') {
          found = j;
          break;
        }
        j++;
      }
      if (found !== -1) {
        flushText();
        out.push({ type: 'display-math', value: src.slice(i + 2, found) });
        i = found + 2;
        continue;
      }
      buf += '$$';
      i += 2;
      continue;
    }

    // Display math: \[...\]
    if (src[i] === '\\' && src[i + 1] === '[') {
      const found = src.indexOf('\\]', i + 2);
      if (found !== -1) {
        flushText();
        out.push({ type: 'display-math', value: src.slice(i + 2, found) });
        i = found + 2;
        continue;
      }
      buf += '\\[';
      i += 2;
      continue;
    }

    // Inline math: \(...\)
    if (src[i] === '\\' && src[i + 1] === '(') {
      const found = src.indexOf('\\)', i + 2);
      if (found !== -1) {
        flushText();
        out.push({ type: 'inline-math', value: src.slice(i + 2, found) });
        i = found + 2;
        continue;
      }
      buf += '\\(';
      i += 2;
      continue;
    }

    // Inline math: $...$
    if (src[i] === '$') {
      let j = i + 1;
      let found = -1;
      while (j < src.length) {
        if (src[j] === '\\' && src[j + 1] === '$') {
          j += 2;
          continue;
        }
        if (src[j] === '$') {
          found = j;
          break;
        }
        j++;
      }
      if (found !== -1 && found > i + 1) {
        flushText();
        out.push({ type: 'inline-math', value: src.slice(i + 1, found) });
        i = found + 1;
        continue;
      }
      buf += '$';
      i += 1;
      continue;
    }

    buf += src[i];
    i += 1;
  }

  flushText();
  return out;
}

/**
 * Convert a LaTeX string into a scaled SVG node (cached by display + latex + color + fontSize).
 * Returns a styled placeholder badge if `latex` is empty and `display` is true.
 * @param {string} latex
 * @param {string} color
 * @param {number} fontSize
 * @param {boolean} [display=true]
 * @returns {SVGElement | HTMLSpanElement}
 */
export function getMathSvg(latex, color, fontSize, display = true) {
  const clean = (latex || '').trim();
  if (!clean) {
    const ph = document.createElement('span');
    if (display) {
      ph.className =
        'inline-block px-2 py-0.5 font-mono text-xs font-bold text-[#11110F] border-2 border-dashed border-[#11110F] bg-[#F2B705]/80 pointer-events-none';
      ph.textContent = 'TYPE EQUATION...';
    } else {
      ph.textContent = '';
    }
    return ph;
  }

  const key = `${display ? 'D' : 'I'}__${clean}__${color}__${fontSize}`;
  if (svgCache.has(key)) return svgCache.get(key).cloneNode(true);

  try {
    if (window.MathJax && typeof window.MathJax.tex2svg === 'function') {
      const wrap = window.MathJax.tex2svg(clean, { display });
      const svg = wrap.querySelector('svg');
      if (svg) {
        svg.style.color = color;
        svg.setAttribute('fill', 'currentColor');
        svg.classList.add(display ? 'display-math-svg' : 'inline-math-svg');

        const exScale = display ? fontSize * 0.52 : fontSize * 0.48;
        const exH = parseFloat(svg.getAttribute('height')) || 2;
        const pxH = exH * exScale;
        const vb = svg.getAttribute('viewBox');
        if (vb) {
          const p = vb.split(/\s+/).map(Number);
          if (p.length === 4 && p[3] > 0) {
            svg.setAttribute('width', Math.max(6, pxH * (p[2] / p[3])).toFixed(2) + 'px');
            svg.setAttribute('height', pxH.toFixed(2) + 'px');
          }
        }

        // Convert MathJax's vertical-align (in ex) into px so inline math sits accurately on the text baseline
        if (!display) {
          const vaMatch = (svg.style.verticalAlign || '').match(/^(-?[\d.]+)ex$/);
          const vaPx = vaMatch ? parseFloat(vaMatch[1]) * exScale : -fontSize * 0.14;
          svg.style.verticalAlign = `${vaPx.toFixed(2)}px`;
          svg.dataset.valignPx = vaPx.toFixed(2);
        }

        svgCache.set(key, svg.cloneNode(true));
        return svg;
      }
    }
  } catch {
    /* fallback to monospace span */
  }

  const span = document.createElement('span');
  span.style.color = color;
  span.style.fontSize = fontSize + 'px';
  span.style.fontFamily = '"Space Mono", monospace';
  span.textContent = clean;
  return span;
}

/**
 * Render mixed prose + inline/display LaTeX into a DOM container element.
 * @param {HTMLElement} container
 * @param {string} text
 * @param {string} color
 * @param {number} fontSize
 */
export function renderRichTextNode(container, text, color, fontSize) {
  container.innerHTML = '';
  const raw = text || '';
  if (!raw.trim()) {
    const ph = document.createElement('span');
    ph.className = 'opacity-65 italic pointer-events-none';
    ph.textContent = 'Note (supports $LaTeX$)';
    container.appendChild(ph);
    return;
  }

  const segments = parseMixedTextLatex(raw);
  for (const seg of segments) {
    if (seg.type === 'text') {
      container.appendChild(document.createTextNode(seg.value));
    } else if (seg.type === 'inline-math') {
      if (!seg.value.trim()) continue;
      const span = document.createElement('span');
      span.className = 'inline-math-wrap';
      span.appendChild(getMathSvg(seg.value, color, fontSize, false));
      container.appendChild(span);
    } else if (seg.type === 'display-math') {
      if (!seg.value.trim()) continue;
      const blk = document.createElement('div');
      blk.className = 'display-math-block';
      blk.appendChild(getMathSvg(seg.value, color, fontSize, true));
      container.appendChild(blk);
    }
  }
}

/**
 * Debounced (100ms) update of a single equation overlay node while the user types,
 * avoiding a full overlayLayer re-render on every keystroke.
 * @param {import('../core/contracts.js').MathElement} el
 */
export function scheduleSingleMathUpdate(el) {
  clearTimeout(singleEqTimer);
  singleEqTimer = setTimeout(() => {
    const overlayLayer = document.getElementById('overlayLayer');
    const node = overlayLayer?.querySelector(`[data-id="${el.id}"]`);
    if (!node) {
      bus.emit(EVENTS.RENDER_OVERLAYS);
      return;
    }
    const content = node.querySelector('.eq-content');
    if (content) {
      content.innerHTML = '';
      content.appendChild(getMathSvg(el.latex, el.color, el.fontSize, true));
    } else {
      bus.emit(EVENTS.RENDER_OVERLAYS);
    }
  }, 100);
}

/**
 * Debounced (60ms) update of a single text note overlay node while the user types
 * mixed prose and LaTeX.
 * @param {import('../core/contracts.js').TextElement} el
 */
export function scheduleSingleTextUpdate(el) {
  clearTimeout(singleTextTimer);
  singleTextTimer = setTimeout(() => {
    const overlayLayer = document.getElementById('overlayLayer');
    const node = overlayLayer?.querySelector(`[data-id="${el.id}"]`);
    if (!node) {
      bus.emit(EVENTS.RENDER_OVERLAYS);
      return;
    }
    const content = node.querySelector('.text-content');
    if (content) {
      node.style.color = el.color;
      node.style.fontSize = el.fontSize + 'px';
      node.style.fontFamily = el.fontFamily || 'Space Grotesk, sans-serif';
      node.style.fontWeight = el.bold ? '700' : '500';
      node.style.fontStyle = el.italic ? 'italic' : 'normal';
      renderRichTextNode(content, el.text, el.color, el.fontSize);
    } else {
      bus.emit(EVENTS.RENDER_OVERLAYS);
    }
  }, 60);
}

/**
 * Clear the memoized SVG cache (useful if MathJax finishes loading asynchronously).
 */
export function clearMathSvgCache() {
  svgCache.clear();
}
