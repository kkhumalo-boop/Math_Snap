/**
 * Bulletproof math expression compiler for 2D/3D graphing.
 * Converts student-friendly math and LaTeX syntax (e.g. sin^2(x), \frac{1}{2}, |x|,
 * implicit multiplication like 2x or 3cos(t)) into executable JS functions.
 */

/**
 * Replace balanced vertical bars |...| with abs(...).
 * @param {string} str
 * @returns {string}
 */
export function replaceBalancedBars(str) {
  let s = str;
  let safety = 0;
  while (s.includes('|') && safety++ < 20) {
    const next = s.replace(/\|([^|]+)\|/g, 'abs($1)');
    if (next === s) break;
    s = next;
  }
  return s;
}

/**
 * Replace LaTeX \frac{a}{b} and \dfrac{a}{b} with ((a)/(b)).
 * Handles nested braces safely.
 * @param {string} str
 * @returns {string}
 */
export function replaceLatexFracs(str) {
  let s = str;
  let safety = 0;
  while (/\\d?frac\s*\{/.test(s) && safety++ < 20) {
    const idx = s.search(/\\d?frac\s*\{/);
    const b1 = s.indexOf('{', idx);
    let d = 0;
    let e1 = -1;
    for (let i = b1; i < s.length; i++) {
      if (s[i] === '{') d++;
      else if (s[i] === '}' && --d === 0) {
        e1 = i;
        break;
      }
    }
    if (e1 === -1) break;
    const b2 = s.indexOf('{', e1 + 1);
    if (b2 === -1) break;
    d = 0;
    let e2 = -1;
    for (let i = b2; i < s.length; i++) {
      if (s[i] === '{') d++;
      else if (s[i] === '}' && --d === 0) {
        e2 = i;
        break;
      }
    }
    if (e2 === -1) break;
    s = s.slice(0, idx) + `((${s.slice(b1 + 1, e1)})/(${s.slice(b2 + 1, e2)}))` + s.slice(e2 + 1);
  }
  return s;
}

/**
 * Compile a math string into a callable JS function over `vars`.
 * Returns null if the expression contains disallowed tokens or fails validation.
 * @param {string} raw
 * @param {string[]} [vars=['x']]
 * @returns {Function | null}
 */
export function compileMathExpr(raw, vars = ['x']) {
  if (!raw || !raw.trim()) return null;
  let expr = raw.trim().replace(/^(z|y|r|[a-z]\s*\([^)]*\))\s*=\s*/i, '');

  expr = expr
    .replace(/[−–—]/g, '-')
    .replace(/×|\\cdot|\\times/g, '*')
    .replace(/÷/g, '/')
    .replace(/π|\\pi\b/gi, 'pi')
    .replace(/θ|\\theta\b/gi, 'theta')
    .replace(/\\left\s*|\\right\s*|\\,|\\;|\\!/g, '');

  expr = replaceLatexFracs(expr);
  expr = expr.replace(/\\sqrt\s*\{([^{}]+)\}/g, 'sqrt($1)');
  expr = expr.replace(/\\(sin|cos|tan|sec|csc|cot|sinh|cosh|tanh|asin|acos|atan|arcsin|arccos|arctan|ln|log|exp|abs)\b/gi, '$1');
  expr = expr.replace(/\^\s*\{([^{}]+)\}/g, '^($1)');
  expr = replaceBalancedBars(expr).toLowerCase();

  // Whitelist guard: reject anything outside math syntax
  if (/[^0-9a-z+\-*/^().\s]/.test(expr)) return null;

  expr = expr.replace(/\barcsin\b/g, 'asin').replace(/\barccos\b/g, 'acos').replace(/\barctan\b/g, 'atan');

  const invMap = { sin: 'asin', cos: 'acos', tan: 'atan', sinh: 'asinh', cosh: 'acosh', tanh: 'atanh' };
  expr = expr.replace(/\b(sin|cos|tan|sinh|cosh|tanh)\s*\^\s*\(?-1\)?\s*\(([^()]+)\)/g, (_, fn, arg) => `${invMap[fn]}(${arg})`);
  expr = expr.replace(/\b(sin|cos|tan|sinh|cosh|tanh)\s*\^\s*\(?-1\)?\s*([a-z0-9.]+)/g, (_, fn, arg) => `${invMap[fn]}(${arg})`);

  const powFuncs = 'sin|cos|tan|sec|csc|cot|sinh|cosh|tanh|asin|acos|atan|ln|log';
  let prev;
  let pass = 0;
  do {
    prev = expr;
    expr = expr.replace(new RegExp(`\\b(${powFuncs})\\s*\\^\\s*(\\(?-?\\d+(?:\\.\\d+)?\\)?)\\s*\\(([^()]+)\\)`, 'g'), '($1($3))^$2');
    expr = expr.replace(new RegExp(`\\b(${powFuncs})\\s*\\^\\s*(\\(?-?\\d+(?:\\.\\d+)?\\)?)\\s+([a-z0-9.]+)`, 'g'), '($1($3))^$2');
  } while (expr !== prev && ++pass < 6);

  expr = expr.replace(new RegExp(`\\b(${powFuncs}|sqrt|abs|exp)\\s+([a-z0-9.]+)`, 'g'), '$1($2)');
  expr = expr.replace(/(\d|\))\s*(?=[a-z(])/g, '$1*');
  for (const v of vars) expr = expr.replace(new RegExp(`\\b${v}\\s*(?=[a-z(])`, 'g'), `${v}*`);
  expr = expr.replace(/\b(pi|e)\s*(?=[a-z0-9(])/g, '$1*');
  expr = expr.replace(/\^\s*(-[a-z0-9.]+)/g, '**($1)').replace(/\^/g, '**');

  const fnMap = {
    asin: 'Math.asin', acos: 'Math.acos', atan: 'Math.atan',
    asinh: 'Math.asinh', acosh: 'Math.acosh', atanh: 'Math.atanh',
    sinh: 'Math.sinh', cosh: 'Math.cosh', tanh: 'Math.tanh',
    sin: 'Math.sin', cos: 'Math.cos', tan: 'Math.tan',
    sec: '((v)=>1/Math.cos(v))', csc: '((v)=>1/Math.sin(v))', cot: '((v)=>1/Math.tan(v))',
    sqrt: 'Math.sqrt', abs: 'Math.abs',
    ln: 'Math.log', log: 'Math.log10', exp: 'Math.exp',
    pi: 'Math.PI', e: 'Math.E'
  };

  let unknown = false;
  expr = expr.replace(/\b[a-z]+\b/g, (tok) => {
    if (vars.includes(tok)) return tok;
    if (fnMap[tok]) return fnMap[tok];
    unknown = true;
    return tok;
  });
  if (unknown) return null;

  try {
    const fn = new Function(...vars, `"use strict"; return (${expr});`);
    fn(...vars.map(() => 0.7));
    return fn;
  } catch {
    return null;
  }
}

/**
 * Parse a 2D curve input string into polar, explicit (with optional inequality),
 * or implicit f(x, y) = 0 form.
 * @param {string} raw
 * @returns {{ mode: 'polar' | 'explicit' | 'implicit', rel?: string, fn: Function } | null}
 */
export function parseCurveInput2D(raw) {
  const s = (raw || '').trim();
  if (!s) return null;
  if (/^r\s*=/i.test(s)) {
    const fn = compileMathExpr(s, ['theta']);
    return fn ? { mode: 'polar', fn } : null;
  }
  const ineq = s.match(/^y\s*(<=|>=|<|>)\s*(.+)$/i);
  if (ineq) {
    const fn = compileMathExpr(ineq[2], ['x']);
    return fn ? { mode: 'explicit', rel: ineq[1], fn } : null;
  }
  if (/^y\s*=/i.test(s) || !s.includes('=')) {
    const fn = compileMathExpr(s, ['x']);
    return fn ? { mode: 'explicit', rel: '=', fn } : null;
  }
  const parts = s.split('=');
  if (parts.length === 2) {
    const fn2 = compileMathExpr(`(${parts[0]}) - (${parts[1]})`, ['x', 'y']);
    return fn2 ? { mode: 'implicit', fn: fn2 } : null;
  }
  return null;
}
