/**
 * 3D perspective projection graph engine for surfaces z = f(x, y),
 * planes ax + by + cz = d, space curves r(t), 3D vectors, and 3D points.
 */

import { compileMathExpr } from './mathCompiler.js';
import { hexAlpha } from './graph2d.js';

/**
 * Render a 3D graph widget onto a 2D canvas context using painter's algorithm.
 * @param {CanvasRenderingContext2D} ctx
 * @param {import('../core/contracts.js').GraphElement} g
 * @param {number} dx
 * @param {number} dy
 * @param {number} dw
 * @param {number} dh
 */
export function drawGraph3D(ctx, g, dx, dy, dw, dh) {
  const sc = Math.min(dw, dh) / 300;
  const rng = Math.max(1, Number(g.range) || 5);
  const az = g.azimuth != null ? Number(g.azimuth) : 0.72;
  const el = g.elevation != null ? Number(g.elevation) : 0.46;
  const dist = Number(g.camDist) || 1.0;

  const cx = dx + dw / 2;
  const cy = dy + dh / 2;
  const baseScale = Math.min(dw, dh) * 0.32 * dist;
  const cosA = Math.cos(az);
  const sinA = Math.sin(az);
  const sinE = Math.sin(el);
  const cosE = Math.cos(el);

  function proj(x, y, z) {
    const nx = x / rng;
    const ny = y / rng;
    const nz = z / rng;
    const camX = -nx * sinA + ny * cosA;
    const camY = -(nx * cosA + ny * sinA) * sinE + nz * cosE;
    const depth = (nx * cosA + ny * sinA) * cosE + nz * sinE;
    const persp = 3.2 / Math.max(1.2, 3.2 - depth * 0.75);
    return { px: cx + camX * baseScale * persp, py: cy - camY * baseScale * persp, depth };
  }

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
  ctx.rect(dx + 2, dy + 2, dw - 4, dh - 4);
  ctx.clip();

  if (g.showGrid) {
    ctx.strokeStyle = g.bgStyle === 'transparent' ? 'rgba(17,17,15,0.22)' : '#E5DEC9';
    ctx.lineWidth = Math.max(0.8, 1 * sc);
    const step = rng <= 5 ? 1 : Math.ceil(rng / 5);
    ctx.beginPath();
    for (let x = -rng; x <= rng + 1e-6; x += step) {
      const a = proj(x, -rng, 0);
      const b = proj(x, rng, 0);
      ctx.moveTo(a.px, a.py);
      ctx.lineTo(b.px, b.py);
    }
    for (let y = -rng; y <= rng + 1e-6; y += step) {
      const a = proj(-rng, y, 0);
      const b = proj(rng, y, 0);
      ctx.moveTo(a.px, a.py);
      ctx.lineTo(b.px, b.py);
    }
    ctx.stroke();
  }

  if (g.showAxes) {
    const showLabels = g.showAxisLabels !== false;
    const xLbl = (g.xLabel !== undefined ? String(g.xLabel) : 'x').trim();
    const yLbl = (g.yLabel !== undefined ? String(g.yLabel) : 'y').trim();
    const zLbl = (g.zLabel !== undefined ? String(g.zLabel) : 'z').trim();
    const axes = [
      { a: [-rng, 0, 0], b: [rng, 0, 0], lbl: xLbl, col: '#D9381E' },
      { a: [0, -rng, 0], b: [0, rng, 0], lbl: yLbl, col: '#0D7A5F' },
      { a: [0, 0, -rng], b: [0, 0, rng], lbl: zLbl, col: '#0F4C81' },
    ];
    const lf = Math.max(10, Math.round(12 * sc));
    ctx.font = `700 italic ${lf}px Georgia, serif`;
    ctx.lineJoin = 'round';
    for (const ax of axes) {
      const p0 = proj(...ax.a);
      const p1 = proj(...ax.b);
      ctx.strokeStyle = '#11110F';
      ctx.lineWidth = Math.max(1.2, 1.5 * sc);
      ctx.beginPath();
      ctx.moveTo(p0.px, p0.py);
      ctx.lineTo(p1.px, p1.py);
      ctx.stroke();
      const ang = Math.atan2(p1.py - p0.py, p1.px - p0.px);
      const ah = 6.5 * sc;
      ctx.fillStyle = '#11110F';
      ctx.beginPath();
      ctx.moveTo(p1.px, p1.py);
      ctx.lineTo(p1.px - ah * Math.cos(ang - 0.4), p1.py - ah * Math.sin(ang - 0.4));
      ctx.lineTo(p1.px - ah * Math.cos(ang + 0.4), p1.py - ah * Math.sin(ang + 0.4));
      ctx.closePath();
      ctx.fill();
      if (showLabels && ax.lbl) {
        const tx = p1.px + Math.cos(ang) * 11 * sc;
        const ty = p1.py + Math.sin(ang) * 11 * sc;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.lineWidth = Math.max(2.5, 3 * sc);
        ctx.strokeText(ax.lbl, tx, ty);
        ctx.fillStyle = ax.col;
        ctx.fillText(ax.lbl, tx, ty);
      }
    }
  }

  // Painter's algorithm surface & plane mesh quads
  const quads = [];
  for (const item of g.items || []) {
    if (item.visible === false) continue;
    let fn = null;
    if (item.kind === 'surface3d') {
      fn = compileMathExpr(item.expr, ['x', 'y']);
    } else if (item.kind === 'plane3d') {
      const a = Number(item.a) || 0;
      const b = Number(item.b) || 0;
      const c = Number(item.c) || 1;
      const d = Number(item.d) || 0;
      if (Math.abs(c) > 1e-6) fn = (x, y) => (d - a * x - b * y) / c;
    }
    if (!fn) continue;
    const res = item.kind === 'plane3d' ? 8 : 18;
    const dS = (2 * rng) / res;
    const grid = Array.from({ length: res + 1 }, (_, i) => {
      const xv = -rng + i * dS;
      return Array.from({ length: res + 1 }, (_, j) => {
        const yv = -rng + j * dS;
        let zv;
        try {
          zv = fn(xv, yv);
        } catch {
          zv = NaN;
        }
        if (!isFinite(zv) || Math.abs(zv) > rng * 2.2) return null;
        return { ...proj(xv, yv, zv), zv };
      });
    });
    for (let i = 0; i < res; i++) {
      for (let j = 0; j < res; j++) {
        const p00 = grid[i][j];
        const p10 = grid[i + 1][j];
        const p11 = grid[i + 1][j + 1];
        const p01 = grid[i][j + 1];
        if (!p00 || !p10 || !p11 || !p01) continue;
        const avgZ = (p00.zv + p10.zv + p11.zv + p01.zv) / 4;
        const t = Math.max(0, Math.min(1, (avgZ + rng) / (2 * rng)));
        quads.push({
          depth: (p00.depth + p10.depth + p11.depth + p01.depth) / 4,
          pts: [p00, p10, p11, p01],
          fill: hexAlpha(item.color || '#0F4C81', 0.2 + t * 0.25),
          stroke: hexAlpha(item.color || '#0F4C81', 0.5),
        });
      }
    }
  }
  quads.sort((a, b) => a.depth - b.depth);
  for (const q of quads) {
    ctx.beginPath();
    ctx.moveTo(q.pts[0].px, q.pts[0].py);
    ctx.lineTo(q.pts[1].px, q.pts[1].py);
    ctx.lineTo(q.pts[2].px, q.pts[2].py);
    ctx.lineTo(q.pts[3].px, q.pts[3].py);
    ctx.closePath();
    ctx.fillStyle = q.fill;
    ctx.fill();
    ctx.strokeStyle = q.stroke;
    ctx.lineWidth = Math.max(0.6, 0.8 * sc);
    ctx.stroke();
  }

  for (const item of g.items || []) {
    if (item.visible === false) continue;
    const color = item.color || '#0F4C81';
    if (item.kind === 'curve3d') {
      const fx = compileMathExpr(item.xt, ['t']);
      const fy = compileMathExpr(item.yt, ['t']);
      const fz = compileMathExpr(item.zt, ['t']);
      if (!fx || !fy || !fz) continue;
      const t0 = Number.isFinite(Number(item.tMin)) ? Number(item.tMin) : 0;
      const t1 = Number.isFinite(Number(item.tMax)) ? Number(item.tMax) : 6.283;
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2, 2.5 * sc);
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 180; i++) {
        const tv = t0 + (i / 180) * (t1 - t0);
        let xv;
        let yv;
        let zv;
        try {
          xv = fx(tv);
          yv = fy(tv);
          zv = fz(tv);
        } catch {
          xv = NaN;
        }
        if (!isFinite(xv) || !isFinite(yv) || !isFinite(zv)) {
          started = false;
          continue;
        }
        const p = proj(xv, yv, zv);
        if (!started) {
          ctx.moveTo(p.px, p.py);
          started = true;
        } else {
          ctx.lineTo(p.px, p.py);
        }
      }
      ctx.stroke();
    } else if (item.kind === 'vector3d') {
      const x0 = Number(item.x0) || 0;
      const y0 = Number(item.y0) || 0;
      const z0 = Number(item.z0) || 0;
      const x1 = Number(item.x1) || 0;
      const y1 = Number(item.y1) || 0;
      const z1 = Number(item.z1) || 0;
      const p0 = proj(x0, y0, z0);
      const p1 = proj(x1, y1, z1);
      const pBase = proj(x1, y1, 0);
      const pOrig = proj(x0, y0, 0);
      ctx.save();
      ctx.strokeStyle = hexAlpha(color, 0.45);
      ctx.lineWidth = Math.max(1, 1.2 * sc);
      ctx.setLineDash([4 * sc, 4 * sc]);
      ctx.beginPath();
      ctx.moveTo(p1.px, p1.py);
      ctx.lineTo(pBase.px, pBase.py);
      ctx.lineTo(pOrig.px, pOrig.py);
      ctx.stroke();
      ctx.restore();
      const ang = Math.atan2(p1.py - p0.py, p1.px - p0.px);
      const head = 11 * sc;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = Math.max(2, 2.8 * sc);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p0.px, p0.py);
      ctx.lineTo(p1.px - Math.cos(ang) * head * 0.65, p1.py - Math.sin(ang) * head * 0.65);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p1.px, p1.py);
      ctx.lineTo(p1.px - head * Math.cos(ang - 0.42), p1.py - head * Math.sin(ang - 0.42));
      ctx.lineTo(p1.px - head * Math.cos(ang + 0.42), p1.py - head * Math.sin(ang + 0.42));
      ctx.closePath();
      ctx.fill();
      if (item.label) {
        const lf = Math.max(10, Math.round(12 * sc));
        ctx.font = `700 italic ${lf}px Georgia, serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.lineWidth = 3 * sc;
        ctx.strokeText(item.label, p1.px + 5 * sc, p1.py - 3 * sc);
        ctx.fillStyle = color;
        ctx.fillText(item.label, p1.px + 5 * sc, p1.py - 3 * sc);
      }
    } else if (item.kind === 'point3d') {
      const p = proj(Number(item.x) || 0, Number(item.y) || 0, Number(item.z) || 0);
      const r = Math.max(4, 5 * sc);
      ctx.beginPath();
      ctx.arc(p.px, p.py, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = '#11110F';
      ctx.lineWidth = 1.5 * sc;
      ctx.stroke();
    }
  }

  ctx.restore();
  ctx.restore();
}
