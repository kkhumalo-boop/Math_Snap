/**
 * 2D Cartesian, polar, implicit (marching squares), parametric, vector,
 * and point plotting engine.
 */

import { compileMathExpr, parseCurveInput2D } from './mathCompiler.js';

/**
 * Convert a hex color (e.g. #0F4C81) into an rgba() CSS string.
 * @param {string} hex
 * @param {number} a Alpha in [0, 1]
 * @returns {string}
 */
export function hexAlpha(hex, a) {
  const c = (hex || '#0F4C81').replace('#', '');
  const f = c.length === 3 ? c.split('').map((x) => x + x).join('') : c;
  const n = parseInt(f, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/**
 * Compute pixel-to-math and math-to-pixel coordinate mappers for a 2D graph box.
 * @param {import('../core/contracts.js').GraphElement} g
 * @param {number} w
 * @param {number} h
 */
export function getGraphMetrics2D(g, w, h) {
  const pad = Math.round(14 * (Math.min(w, h) / 300));
  const pw = Math.max(10, w - pad * 2);
  const ph = Math.max(10, h - pad * 2);
  return {
    px: pad,
    py: pad,
    pw,
    ph,
    toPxX: (gx) => pad + ((gx - g.xMin) / (g.xMax - g.xMin)) * pw,
    toPxY: (gy) => pad + ((g.yMax - gy) / (g.yMax - g.yMin)) * ph,
    toMathX: (lx) => g.xMin + ((lx - pad) / pw) * (g.xMax - g.xMin),
    toMathY: (ly) => g.yMax - ((ly - pad) / ph) * (g.yMax - g.yMin),
  };
}

/**
 * Render a 2D graph widget onto a 2D canvas context.
 * @param {CanvasRenderingContext2D} ctx
 * @param {import('../core/contracts.js').GraphElement} g
 * @param {number} dx
 * @param {number} dy
 * @param {number} dw
 * @param {number} dh
 */
export function drawGraph2D(ctx, g, dx, dy, dw, dh) {
  const xMin = Number(g.xMin);
  const xMax = Number(g.xMax);
  const yMin = Number(g.yMin);
  const yMax = Number(g.yMax);
  if (!(xMax > xMin) || !(yMax > yMin)) return;

  const sc = Math.min(dw, dh) / 300;
  const m = getGraphMetrics2D(g, dw, dh);
  const plotX = dx + m.px;
  const plotY = dy + m.py;
  const toX = (x) => dx + m.toPxX(x);
  const toY = (y) => dy + m.toPxY(y);
  const span = Math.max(xMax - xMin, yMax - yMin);
  const step = span <= 5 ? 0.5 : span <= 14 ? 1 : span <= 30 ? 2 : span <= 70 ? 5 : 10;

  ctx.save();
  if (g.bgStyle === 'white') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(dx, dy, dw, dh);
    ctx.strokeStyle = '#11110F';
    ctx.lineWidth = Math.max(1.5, 2 * sc);
    ctx.strokeRect(dx + 1, dy + 1, dw - 2, dh - 2);
  } else if (g.bgStyle === 'frosted') {
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.fillRect(dx, dy, dw, dh);
    ctx.strokeStyle = 'rgba(17,17,15,0.45)';
    ctx.lineWidth = Math.max(1, 1.5 * sc);
    ctx.strokeRect(dx + 1, dy + 1, dw - 2, dh - 2);
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(plotX, plotY, m.pw, m.ph);
  ctx.clip();

  if (g.showGrid) {
    ctx.strokeStyle = g.bgStyle === 'transparent' ? 'rgba(17,17,15,0.22)' : '#E5DEC9';
    ctx.lineWidth = Math.max(0.8, 1 * sc);
    ctx.beginPath();
    for (let x = Math.ceil(xMin / step) * step; x <= xMax + 1e-6; x += step) {
      const px = toX(x);
      ctx.moveTo(px, plotY);
      ctx.lineTo(px, plotY + m.ph);
    }
    for (let y = Math.ceil(yMin / step) * step; y <= yMax + 1e-6; y += step) {
      const py = toY(y);
      ctx.moveTo(plotX, py);
      ctx.lineTo(plotX + m.pw, py);
    }
    ctx.stroke();
  }

  if (g.showAxes) {
    ctx.strokeStyle = '#11110F';
    ctx.fillStyle = '#11110F';
    ctx.lineWidth = Math.max(1.3, 1.8 * sc);
    const a = 6 * sc;
    if (yMin <= 0 && yMax >= 0) {
      const y0 = toY(0);
      ctx.beginPath();
      ctx.moveTo(plotX, y0);
      ctx.lineTo(plotX + m.pw, y0);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(plotX + m.pw, y0);
      ctx.lineTo(plotX + m.pw - a, y0 - a * 0.5);
      ctx.lineTo(plotX + m.pw - a, y0 + a * 0.5);
      ctx.closePath();
      ctx.fill();
    }
    if (xMin <= 0 && xMax >= 0) {
      const x0 = toX(0);
      ctx.beginPath();
      ctx.moveTo(x0, plotY);
      ctx.lineTo(x0, plotY + m.ph);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x0, plotY);
      ctx.lineTo(x0 - a * 0.5, plotY + a);
      ctx.lineTo(x0 + a * 0.5, plotY + a);
      ctx.closePath();
      ctx.fill();
    }

    const fs = Math.max(9, Math.round(10 * sc));
    ctx.font = `700 ${fs}px "Space Mono", monospace`;
    ctx.fillStyle = '#5C574C';
    const x0 = xMin <= 0 && xMax >= 0 ? toX(0) : plotX + 4 * sc;
    const y0 = yMin <= 0 && yMax >= 0 ? toY(0) : plotY + m.ph - 4 * sc;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let x = Math.ceil(xMin / step) * step; x <= xMax + 1e-6; x += step) {
      if (Math.abs(x) < 1e-6) continue;
      const px = toX(x);
      if (px > plotX + 10 * sc && px < plotX + m.pw - 10 * sc) {
        ctx.fillText(String(Math.round(x * 100) / 100), px, Math.min(plotY + m.ph - fs - 2, y0 + 3 * sc));
      }
    }
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let y = Math.ceil(yMin / step) * step; y <= yMax + 1e-6; y += step) {
      if (Math.abs(y) < 1e-6) continue;
      const py = toY(y);
      if (py > plotY + 10 * sc && py < plotY + m.ph - 10 * sc) {
        ctx.fillText(String(Math.round(y * 100) / 100), Math.max(plotX + 20 * sc, x0 - 4 * sc), py);
      }
    }

    if (g.showAxisLabels !== false) {
      const xLbl = (g.xLabel !== undefined ? String(g.xLabel) : 'x').trim();
      const yLbl = (g.yLabel !== undefined ? String(g.yLabel) : 'y').trim();
      const lf = Math.max(11, Math.round(12.5 * sc));
      ctx.font = `700 italic ${lf}px Georgia, serif`;
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(2.5, 3.2 * sc);

      if (xLbl) {
        ctx.textAlign = 'right';
        const lx = plotX + m.pw - 5 * sc;
        let ly;
        if (yMin <= 0 && yMax >= 0) {
          const axisY = toY(0);
          if (axisY - lf - 6 * sc >= plotY + 2 * sc) {
            ctx.textBaseline = 'bottom';
            ly = axisY - 5 * sc;
          } else {
            ctx.textBaseline = 'top';
            ly = axisY + 5 * sc;
          }
        } else {
          ctx.textBaseline = 'bottom';
          ly = plotY + m.ph - fs - 5 * sc;
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.strokeText(xLbl, lx, ly);
        ctx.fillStyle = '#11110F';
        ctx.fillText(xLbl, lx, ly);
      }

      if (yLbl) {
        ctx.textBaseline = 'top';
        const ly = plotY + 4 * sc;
        let lx;
        if (xMin <= 0 && xMax >= 0) {
          const axisX = toX(0);
          const lblW = ctx.measureText(yLbl).width;
          if (axisX + lblW + 10 * sc <= plotX + m.pw - 2 * sc) {
            ctx.textAlign = 'left';
            lx = axisX + 7 * sc;
          } else {
            ctx.textAlign = 'right';
            lx = axisX - 7 * sc;
          }
        } else {
          ctx.textAlign = 'left';
          lx = plotX + 6 * sc;
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.strokeText(yLbl, lx, ly);
        ctx.fillStyle = '#11110F';
        ctx.fillText(yLbl, lx, ly);
      }
    }
  }

  const samples = Math.max(240, Math.round(m.pw * 1.4));
  for (const item of g.items || []) {
    if (item.visible === false) continue;
    const color = item.color || '#0F4C81';

    if (item.kind === 'curve') {
      const parsed = parseCurveInput2D(item.expr);
      if (!parsed) continue;

      if (parsed.mode === 'explicit') {
        const ySpan = yMax - yMin;
        const segs = [];
        let cur = [];
        for (let i = 0; i <= samples; i++) {
          const xv = xMin + (i / samples) * (xMax - xMin);
          let yv;
          try {
            yv = parsed.fn(xv);
          } catch {
            yv = NaN;
          }
          if (typeof yv !== 'number' || !isFinite(yv)) {
            if (cur.length > 1) segs.push(cur);
            cur = [];
            continue;
          }
          if (cur.length > 0 && Math.abs(yv - cur[cur.length - 1].yv) > ySpan * 1.5) {
            if (cur.length > 1) segs.push(cur);
            cur = [{ x: toX(xv), y: toY(yv), yv }];
            continue;
          }
          cur.push({ x: toX(xv), y: toY(yv), yv });
        }
        if (cur.length > 1) segs.push(cur);

        const isGt = parsed.rel === '>' || parsed.rel === '>=';
        const isLt = parsed.rel === '<' || parsed.rel === '<=';
        if (isGt || isLt) {
          ctx.fillStyle = hexAlpha(color, 0.18);
          for (const s of segs) {
            ctx.beginPath();
            ctx.moveTo(s[0].x, isGt ? plotY : plotY + m.ph);
            for (const p of s) ctx.lineTo(p.x, p.y);
            ctx.lineTo(s[s.length - 1].x, isGt ? plotY : plotY + m.ph);
            ctx.closePath();
            ctx.fill();
          }
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(2, 2.6 * sc);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.setLineDash(parsed.rel === '<' || parsed.rel === '>' ? [6 * sc, 4 * sc] : []);
        for (const s of segs) {
          ctx.beginPath();
          ctx.moveTo(s[0].x, s[0].y);
          for (let i = 1; i < s.length; i++) ctx.lineTo(s[i].x, s[i].y);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      } else if (parsed.mode === 'polar') {
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(2, 2.6 * sc);
        ctx.beginPath();
        let started = false;
        for (let i = 0; i <= samples; i++) {
          const th = (i / samples) * Math.PI * 2;
          let r;
          try {
            r = parsed.fn(th);
          } catch {
            r = NaN;
          }
          if (!isFinite(r)) {
            started = false;
            continue;
          }
          const px = toX(r * Math.cos(th));
          const py = toY(r * Math.sin(th));
          if (!started) {
            ctx.moveTo(px, py);
            started = true;
          } else {
            ctx.lineTo(px, py);
          }
        }
        ctx.stroke();
      } else if (parsed.mode === 'implicit') {
        const cols = 64;
        const rows = 64;
        const dxG = (xMax - xMin) / cols;
        const dyG = (yMax - yMin) / rows;
        const vals = Array.from({ length: rows + 1 }, (_, r) => {
          const yv = yMax - r * dyG;
          return Array.from({ length: cols + 1 }, (_, c) => {
            const xv = xMin + c * dxG;
            try {
              return parsed.fn(xv, yv);
            } catch {
              return NaN;
            }
          });
        });
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(2, 2.6 * sc);
        ctx.lineCap = 'round';
        ctx.beginPath();
        const interp = (p1, p2, v1, v2) =>
          Math.abs(v2 - v1) < 1e-9
            ? (p1 + p2) / 2
            : p1 + Math.max(0, Math.min(1, -v1 / (v2 - v1))) * (p2 - p1);
        for (let r = 0; r < rows; r++) {
          const yTop = yMax - r * dyG;
          const yBot = yTop - dyG;
          for (let c = 0; c < cols; c++) {
            const xLeft = xMin + c * dxG;
            const xRight = xLeft + dxG;
            const v0 = vals[r][c];
            const v1 = vals[r][c + 1];
            const v2 = vals[r + 1][c + 1];
            const v3 = vals[r + 1][c];
            if (!isFinite(v0) || !isFinite(v1) || !isFinite(v2) || !isFinite(v3)) continue;
            const idx = (v0 > 0 ? 1 : 0) | (v1 > 0 ? 2 : 0) | (v2 > 0 ? 4 : 0) | (v3 > 0 ? 8 : 0);
            if (idx === 0 || idx === 15) continue;
            const top = [toX(interp(xLeft, xRight, v0, v1)), toY(yTop)];
            const right = [toX(xRight), toY(interp(yTop, yBot, v1, v2))];
            const bottom = [toX(interp(xLeft, xRight, v3, v2)), toY(yBot)];
            const left = [toX(xLeft), toY(interp(yTop, yBot, v0, v3))];
            const seg = (a, b) => {
              ctx.moveTo(a[0], a[1]);
              ctx.lineTo(b[0], b[1]);
            };
            if (idx === 1 || idx === 14) seg(left, top);
            else if (idx === 2 || idx === 13) seg(top, right);
            else if (idx === 3 || idx === 12) seg(left, right);
            else if (idx === 4 || idx === 11) seg(right, bottom);
            else if (idx === 5) {
              seg(left, top);
              seg(right, bottom);
            } else if (idx === 6 || idx === 9) seg(top, bottom);
            else if (idx === 7 || idx === 8) seg(left, bottom);
            else if (idx === 10) {
              seg(top, right);
              seg(left, bottom);
            }
          }
        }
        ctx.stroke();
      }
    } else if (item.kind === 'parametric2d') {
      const fx = compileMathExpr(item.xt, ['t']);
      const fy = compileMathExpr(item.yt, ['t']);
      if (!fx || !fy) continue;
      const t0 = Number.isFinite(Number(item.tMin)) ? Number(item.tMin) : 0;
      const t1 = Number.isFinite(Number(item.tMax)) ? Number(item.tMax) : 6.283;
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2, 2.6 * sc);
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= samples; i++) {
        const tv = t0 + (i / samples) * (t1 - t0);
        let xv;
        let yv;
        try {
          xv = fx(tv);
          yv = fy(tv);
        } catch {
          xv = NaN;
          yv = NaN;
        }
        if (!isFinite(xv) || !isFinite(yv)) {
          started = false;
          continue;
        }
        const px = toX(xv);
        const py = toY(yv);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
    } else if (item.kind === 'vector2d') {
      const px0 = toX(Number(item.x0) || 0);
      const py0 = toY(Number(item.y0) || 0);
      const px1 = toX(Number(item.x1) || 0);
      const py1 = toY(Number(item.y1) || 0);
      const ang = Math.atan2(py1 - py0, px1 - px0);
      const head = 11 * sc;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = Math.max(2, 2.8 * sc);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px0, py0);
      ctx.lineTo(px1 - Math.cos(ang) * head * 0.65, py1 - Math.sin(ang) * head * 0.65);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px1, py1);
      ctx.lineTo(px1 - head * Math.cos(ang - 0.42), py1 - head * Math.sin(ang - 0.42));
      ctx.lineTo(px1 - head * Math.cos(ang + 0.42), py1 - head * Math.sin(ang + 0.42));
      ctx.closePath();
      ctx.fill();
      if (item.label) {
        const lf = Math.max(10, Math.round(12 * sc));
        ctx.font = `700 italic ${lf}px Georgia, serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        const mx = (px0 + px1) / 2 + 6 * sc;
        const my = (py0 + py1) / 2 - 4 * sc;
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.lineWidth = 3 * sc;
        ctx.strokeText(item.label, mx, my);
        ctx.fillStyle = color;
        ctx.fillText(item.label, mx, my);
      }
    } else if (item.kind === 'point2d') {
      const px = toX(Number(item.x) || 0);
      const py = toY(Number(item.y) || 0);
      const r = Math.max(4, 5 * sc);
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fillStyle = item.open ? '#FFFFFF' : color;
      ctx.fill();
      ctx.strokeStyle = item.open ? color : '#11110F';
      ctx.lineWidth = 1.8 * sc;
      ctx.stroke();
      if (item.label) {
        const lf = Math.max(10, Math.round(11 * sc));
        ctx.font = `700 ${lf}px "Space Mono", monospace`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.lineWidth = 3 * sc;
        ctx.strokeText(item.label, px + r + 3 * sc, py - r);
        ctx.fillStyle = color;
        ctx.fillText(item.label, px + r + 3 * sc, py - r);
      }
    }
  }

  if (!g.items || g.items.length === 0) {
    const tLen = 7 * sc;
    ctx.strokeStyle = 'rgba(17, 17, 15, 0.35)';
    ctx.lineWidth = Math.max(1, 1.2 * sc);
    ctx.beginPath();
    ctx.moveTo(plotX, plotY + tLen); ctx.lineTo(plotX, plotY); ctx.lineTo(plotX + tLen, plotY);
    ctx.moveTo(plotX + m.pw - tLen, plotY); ctx.lineTo(plotX + m.pw, plotY); ctx.lineTo(plotX + m.pw, plotY + tLen);
    ctx.moveTo(plotX, plotY + m.ph - tLen); ctx.lineTo(plotX, plotY + m.ph); ctx.lineTo(plotX + tLen, plotY + m.ph);
    ctx.moveTo(plotX + m.pw - tLen, plotY + m.ph); ctx.lineTo(plotX + m.pw, plotY + m.ph); ctx.lineTo(plotX + m.pw, plotY + m.ph - tLen);
    ctx.stroke();
  }

  ctx.restore();
  ctx.restore();
}
