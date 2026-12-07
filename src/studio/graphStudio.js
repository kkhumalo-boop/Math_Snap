/**
 * Graph Studio controller: interactive 296x204 preview canvas (2D vector/point drag,
 * 2D pan/zoom, 3D orbit/zoom), plot item CRUD, vector sum/cross, and bounds/backing.
 */

import { CURVE_PALETTE, uid, selectedElement } from '../core/state.js';
import { bus, EVENTS } from '../core/events.js';
import { pushHistory, scheduleHistory } from '../core/history.js';
import { showToast } from '../core/toast.js';
import { compileMathExpr, parseCurveInput2D } from '../engines/mathCompiler.js';
import { getGraphMetrics2D } from '../engines/graph2d.js';
import { drawGraph, markGraphDirty } from '../engines/graphCache.js';

let stageDrag = null;

/**
 * Redraw the 296x204 interactive Graph Studio canvas with 2D handle markers.
 */
export function renderGraphPreview() {
  const g = selectedElement();
  const canvas = document.getElementById('graphPreviewCanvas');
  if (!g || g.type !== 'graph' || !canvas) return;

  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 592, 408);
  ctx.save();
  ctx.scale(2, 2);
  drawGraph(ctx, g, 0, 0, 296, 204);

  if (g.dim === '2d') {
    const m = getGraphMetrics2D(g, 296, 204);
    for (const item of g.items || []) {
      if (item.visible === false) continue;
      if (item.kind === 'vector2d') {
        ctx.beginPath();
        ctx.arc(m.toPxX(item.x0), m.toPxY(item.y0), 4, 0, Math.PI * 2);
        ctx.fillStyle = '#F2B705';
        ctx.fill();
        ctx.strokeStyle = '#11110F';
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(m.toPxX(item.x1), m.toPxY(item.y1), 5.5, 0, Math.PI * 2);
        ctx.fillStyle = item.color;
        ctx.fill();
        ctx.strokeStyle = '#11110F';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      } else if (item.kind === 'point2d') {
        ctx.beginPath();
        ctx.arc(m.toPxX(item.x), m.toPxY(item.y), 5.5, 0, Math.PI * 2);
        ctx.fillStyle = item.color;
        ctx.fill();
        ctx.strokeStyle = '#11110F';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

/**
 * Refresh Graph Studio controls, 3D vector dot/angle readout, and plot item cards.
 * @param {import('../core/contracts.js').GraphElement} g
 */
export function syncGraphStudio(g) {
  const is3D = g.dim === '3d';
  document.querySelectorAll('.gdim-btn').forEach((b) => {
    const act = b.dataset.gdim === g.dim;
    b.style.backgroundColor = act ? 'var(--gold)' : 'transparent';
    b.style.color = act ? 'var(--gold-ink)' : 'inherit';
  });

  document.getElementById('addMenu2D')?.classList.toggle('hidden', is3D);
  document.getElementById('addMenu3D')?.classList.toggle('hidden', !is3D);
  document.getElementById('optsBounds2D')?.classList.toggle('hidden', is3D);
  document.getElementById('optsBounds3D')?.classList.toggle('hidden', !is3D);
  document.getElementById('btnVecCross')?.classList.toggle('hidden', !is3D);

  const hint = document.getElementById('graphStageHint');
  if (hint) {
    hint.textContent = is3D
      ? 'DRAG TO ORBIT 3D CAMERA • SCROLL ZOOM'
      : 'DRAG VECTOR TIPS / PAN • SCROLL ZOOM';
  }

  const chkGrid = document.getElementById('gChkGrid');
  const chkAxes = document.getElementById('gChkAxes');
  const chkLabels = document.getElementById('gChkAxisLabels');
  const labelsOn = !!g.showAxes && g.showAxisLabels !== false;
  if (chkGrid) chkGrid.checked = !!g.showGrid;
  if (chkAxes) chkAxes.checked = !!g.showAxes;
  if (chkLabels) chkLabels.checked = labelsOn;

  const axisLabelsRow = document.getElementById('axisLabelsRow');
  const zWrap = document.getElementById('gZLabelWrap');
  const xLblInp = document.getElementById('gXLabel');
  const yLblInp = document.getElementById('gYLabel');
  const zLblInp = document.getElementById('gZLabel');
  if (axisLabelsRow) {
    axisLabelsRow.classList.toggle('grid-cols-3', is3D);
    axisLabelsRow.classList.toggle('grid-cols-2', !is3D);
    axisLabelsRow.classList.toggle('opacity-45', !labelsOn);
  }
  if (zWrap) zWrap.classList.toggle('hidden', !is3D);
  if (xLblInp && document.activeElement !== xLblInp) {
    xLblInp.value = g.xLabel !== undefined ? String(g.xLabel) : 'x';
  }
  if (yLblInp && document.activeElement !== yLblInp) {
    yLblInp.value = g.yLabel !== undefined ? String(g.yLabel) : 'y';
  }
  if (zLblInp && document.activeElement !== zLblInp) {
    zLblInp.value = g.zLabel !== undefined ? String(g.zLabel) : 'z';
  }

  document.querySelectorAll('.gbg-pill').forEach((b) => {
    const act = b.dataset.gbg === g.bgStyle;
    b.style.backgroundColor = act ? 'var(--gold)' : 'transparent';
    b.style.color = act ? 'var(--gold-ink)' : 'inherit';
  });

  if (is3D) {
    const rEl = document.getElementById('g3Range');
    if (rEl) rEl.value = g.range || 5;
  } else {
    const xMinEl = document.getElementById('gXMin');
    const xMaxEl = document.getElementById('gXMax');
    const yMinEl = document.getElementById('gYMin');
    const yMaxEl = document.getElementById('gYMax');
    if (xMinEl) xMinEl.value = g.xMin;
    if (xMaxEl) xMaxEl.value = g.xMax;
    if (yMinEl) yMinEl.value = g.yMin;
    if (yMaxEl) yMaxEl.value = g.yMax;
  }

  const vec3Box = document.getElementById('vec3Readout');
  const v3s = (g.items || []).filter((i) => i.kind === 'vector3d' && i.visible !== false);
  if (vec3Box) {
    if (is3D && v3s.length >= 2) {
      const u = [v3s[0].x1 - v3s[0].x0, v3s[0].y1 - v3s[0].y0, v3s[0].z1 - v3s[0].z0];
      const v = [v3s[1].x1 - v3s[1].x0, v3s[1].y1 - v3s[1].y0, v3s[1].z1 - v3s[1].z0];
      const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
      const mag = Math.hypot(...u) * Math.hypot(...v);
      const deg =
        mag > 1e-6
          ? Math.round((Math.acos(Math.max(-1, Math.min(1, dot / mag))) * 180) / Math.PI * 10) / 10
          : 0;
      vec3Box.innerHTML = `<span>u·v = ${Math.round(dot * 100) / 100}</span><span>θ = ${deg}°</span>`;
      vec3Box.classList.remove('hidden');
    } else {
      vec3Box.classList.add('hidden');
    }
  }

  const list = document.getElementById('graphItemsList');
  if (!list) return;
  list.innerHTML = '';

  if (!g.items || g.items.length === 0) {
    const emptyCue = document.createElement('div');
    emptyCue.className = 'mech-card p-3 text-center space-y-1';
    emptyCue.innerHTML = `
      <div class="font-mono text-[10px] font-bold uppercase tracking-wider opacity-70">BLANK ${is3D ? 'ℝ³ SPACE' : 'CARTESIAN PLANE'}</div>
      <p class="text-[11px] opacity-75">No plots active yet. Use <span class="font-mono font-bold">+ ADD PLOT ELEMENT</span> above to plot a curve, vector, point, or surface.</p>
    `;
    list.appendChild(emptyCue);
  }

  (g.items || []).forEach((item) => {
    const card = document.createElement('div');
    card.className = 'mech-card p-2 space-y-1.5';

    const head = document.createElement('div');
    head.className = 'flex items-center gap-1.5';

    const col = document.createElement('input');
    col.type = 'color';
    col.value = item.color || '#0F4C81';
    col.className = 'w-4 h-4 rounded-full cursor-pointer border-0 bg-transparent shrink-0';
    col.addEventListener('input', () => {
      item.color = col.value;
      markGraphDirty(g);
      renderGraphPreview();
      bus.emit(EVENTS.RENDER_OVERLAYS);
    });
    col.addEventListener('change', pushHistory);

    const badge = document.createElement('span');
    badge.className =
      'font-mono text-[9px] font-bold uppercase px-1.5 py-0.5 border border-[var(--border)] bg-[var(--panel-alt)]';
    badge.textContent = item.kind.replace('2d', '').replace('3d', ' 3D');

    const statusBadge = document.createElement('span');
    const refreshStatus = () => {
      let ok = true;
      if (item.kind === 'curve') ok = !!parseCurveInput2D(item.expr);
      else if (item.kind === 'surface3d') ok = !!compileMathExpr(item.expr, ['x', 'y']);
      else if (item.kind === 'parametric2d') {
        ok = !!(compileMathExpr(item.xt, ['t']) && compileMathExpr(item.yt, ['t']));
      } else if (item.kind === 'curve3d') {
        ok = !!(compileMathExpr(item.xt, ['t']) && compileMathExpr(item.yt, ['t']) && compileMathExpr(item.zt, ['t']));
      }
      statusBadge.textContent = ok ? 'OK' : 'ERR';
      statusBadge.className = ok
        ? 'font-mono text-[9px] font-bold px-1.5 py-0.5 bg-[#0D7A5F] text-[#FAF5E8]'
        : 'font-mono text-[9px] font-bold px-1.5 py-0.5 bg-[#D9381E] text-[#FAF5E8]';
    };
    refreshStatus();

    const sp = document.createElement('div');
    sp.className = 'flex-1';

    const visBtn = document.createElement('button');
    visBtn.type = 'button';
    visBtn.className = 'p-0.5 hover:opacity-70';
    visBtn.innerHTML = `<i data-lucide="${item.visible === false ? 'eye-off' : 'eye'}" class="w-3.5 h-3.5"></i>`;
    visBtn.addEventListener('click', () => {
      item.visible = item.visible === false ? true : false;
      markGraphDirty(g);
      pushHistory();
      renderGraphPreview();
      bus.emit(EVENTS.RENDER_OVERLAYS);
      syncGraphStudio(g);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'bauhaus-circle-btn w-5 h-5 hover:bg-[#AD342B] hover:text-white';
    delBtn.innerHTML = '<i data-lucide="x" class="w-3.5 h-3.5"></i>';
    delBtn.addEventListener('click', () => {
      g.items = g.items.filter((x) => x.id !== item.id);
      markGraphDirty(g);
      pushHistory();
      renderGraphPreview();
      bus.emit(EVENTS.RENDER_OVERLAYS);
      syncGraphStudio(g);
    });

    head.append(col, badge, statusBadge, sp, visBtn, delBtn);
    card.appendChild(head);

    const mkNum = (lbl, val, onCh) => {
      const w = document.createElement('label');
      w.className = 'block';
      w.innerHTML = `<span class="font-mono text-[9px] opacity-70 block">${lbl}</span>`;
      const i = document.createElement('input');
      i.type = 'number';
      i.step = '0.5';
      i.value = val;
      i.className = 'mech-input w-full px-1 py-0.5 text-xs font-mono select-text';
      i.addEventListener('input', () => {
        onCh(Number(i.value));
        markGraphDirty(g);
        renderGraphPreview();
        bus.emit(EVENTS.RENDER_OVERLAYS);
        scheduleHistory();
      });
      w.appendChild(i);
      return w;
    };

    const mkTxt = (lbl, val, ph, onCh) => {
      const w = document.createElement('label');
      w.className = 'block';
      if (lbl) w.innerHTML = `<span class="font-mono text-[9px] opacity-70 block">${lbl}</span>`;
      const i = document.createElement('input');
      i.type = 'text';
      i.value = val;
      i.placeholder = ph;
      i.className = 'mech-input w-full px-1.5 py-0.5 text-xs font-mono select-text';
      i.addEventListener('input', () => {
        onCh(i.value);
        refreshStatus();
        markGraphDirty(g);
        renderGraphPreview();
        bus.emit(EVENTS.RENDER_OVERLAYS);
        scheduleHistory();
      });
      w.appendChild(i);
      return w;
    };

    if (item.kind === 'curve') {
      card.appendChild(mkTxt('', item.expr, 'y = sin^2(x) or x^2 + y^2 = 9', (v) => (item.expr = v)));
    } else if (item.kind === 'parametric2d') {
      const r = document.createElement('div');
      r.className = 'grid grid-cols-2 gap-1';
      r.append(
        mkTxt('x(t)', item.xt, '3cos(t)', (v) => (item.xt = v)),
        mkTxt('y(t)', item.yt, '3sin(t)', (v) => (item.yt = v))
      );
      card.appendChild(r);
    } else if (item.kind === 'vector2d') {
      const dx = Math.round(((item.x1 || 0) - (item.x0 || 0)) * 100) / 100;
      const dy = Math.round(((item.y1 || 0) - (item.y0 || 0)) * 100) / 100;
      const r = document.createElement('div');
      r.className = 'grid grid-cols-3 gap-1';
      r.append(
        mkTxt('LBL', item.label || '', 'u', (v) => (item.label = v)),
        mkNum('Δx', dx, (v) => {
          item.x1 = (item.x0 || 0) + v;
        }),
        mkNum('Δy', dy, (v) => {
          item.y1 = (item.y0 || 0) + v;
        })
      );
      card.appendChild(r);
    } else if (item.kind === 'point2d') {
      const r = document.createElement('div');
      r.className = 'grid grid-cols-3 gap-1';
      r.append(
        mkNum('x', item.x || 0, (v) => (item.x = v)),
        mkNum('y', item.y || 0, (v) => (item.y = v)),
        mkTxt('LBL', item.label || '', '(2,2)', (v) => (item.label = v))
      );
      card.appendChild(r);
    } else if (item.kind === 'vector3d') {
      const vx = Math.round(((item.x1 || 0) - (item.x0 || 0)) * 100) / 100;
      const vy = Math.round(((item.y1 || 0) - (item.y0 || 0)) * 100) / 100;
      const vz = Math.round(((item.z1 || 0) - (item.z0 || 0)) * 100) / 100;
      const r = document.createElement('div');
      r.className = 'grid grid-cols-4 gap-1';
      r.append(
        mkTxt('LBL', item.label || '', 'u', (v) => (item.label = v)),
        mkNum('vx', vx, (v) => {
          item.x1 = (item.x0 || 0) + v;
        }),
        mkNum('vy', vy, (v) => {
          item.y1 = (item.y0 || 0) + v;
        }),
        mkNum('vz', vz, (v) => {
          item.z1 = (item.z0 || 0) + v;
        })
      );
      card.appendChild(r);
    } else if (item.kind === 'surface3d') {
      card.appendChild(mkTxt('z = f(x, y)', item.expr, '0.2*(x^2 + y^2)', (v) => (item.expr = v)));
    } else if (item.kind === 'plane3d') {
      const r = document.createElement('div');
      r.className = 'grid grid-cols-4 gap-1';
      r.append(
        mkNum('a', item.a ?? 1, (v) => (item.a = v)),
        mkNum('b', item.b ?? 1, (v) => (item.b = v)),
        mkNum('c', item.c ?? 2, (v) => (item.c = v)),
        mkNum('d', item.d ?? 2, (v) => (item.d = v))
      );
      card.appendChild(r);
    } else if (item.kind === 'curve3d') {
      const r = document.createElement('div');
      r.className = 'grid grid-cols-3 gap-1';
      r.append(
        mkTxt('x(t)', item.xt, '2cos(t)', (v) => (item.xt = v)),
        mkTxt('y(t)', item.yt, '2sin(t)', (v) => (item.yt = v)),
        mkTxt('z(t)', item.zt, '0.4t', (v) => (item.zt = v))
      );
      card.appendChild(r);
    } else if (item.kind === 'point3d') {
      const r = document.createElement('div');
      r.className = 'grid grid-cols-3 gap-1';
      r.append(
        mkNum('x', item.x || 0, (v) => (item.x = v)),
        mkNum('y', item.y || 0, (v) => (item.y = v)),
        mkNum('z', item.z || 0, (v) => (item.z = v))
      );
      card.appendChild(r);
    }

    list.appendChild(card);
  });

  if (typeof window !== 'undefined' && window.lucide) {
    window.lucide.createIcons();
  }
}

/**
 * Initialize interactive graph preview events, plot adders, vector math, and bounds.
 */
export function initGraphStudio() {
  const graphPreviewCanvas = document.getElementById('graphPreviewCanvas');

  graphPreviewCanvas?.addEventListener('pointerdown', (e) => {
    const g = selectedElement();
    if (!g || g.type !== 'graph') return;
    const rect = graphPreviewCanvas.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;

    if (g.dim === '3d') {
      stageDrag = {
        mode: 'orbit3d',
        sx: e.clientX,
        sy: e.clientY,
        az: g.azimuth ?? 0.72,
        el: g.elevation ?? 0.46,
      };
      graphPreviewCanvas.setPointerCapture(e.pointerId);
      return;
    }

    const m = getGraphMetrics2D(g, 296, 204);
    for (let i = g.items.length - 1; i >= 0; i--) {
      const it = g.items[i];
      if (it.visible === false) continue;
      if (it.kind === 'vector2d') {
        if (Math.hypot(m.toPxX(it.x1) - lx, m.toPxY(it.y1) - ly) <= 11) {
          stageDrag = { mode: 'vecHead', item: it };
          graphPreviewCanvas.setPointerCapture(e.pointerId);
          return;
        }
        if (Math.hypot(m.toPxX(it.x0) - lx, m.toPxY(it.y0) - ly) <= 10) {
          stageDrag = { mode: 'vecTail', item: it };
          graphPreviewCanvas.setPointerCapture(e.pointerId);
          return;
        }
      } else if (it.kind === 'point2d') {
        if (Math.hypot(m.toPxX(it.x) - lx, m.toPxY(it.y) - ly) <= 11) {
          stageDrag = { mode: 'point', item: it };
          graphPreviewCanvas.setPointerCapture(e.pointerId);
          return;
        }
      }
    }

    stageDrag = {
      mode: 'pan2d',
      sx: lx,
      sy: ly,
      xMin: g.xMin,
      xMax: g.xMax,
      yMin: g.yMin,
      yMax: g.yMax,
      pw: m.pw,
      ph: m.ph,
    };
    graphPreviewCanvas.setPointerCapture(e.pointerId);
  });

  graphPreviewCanvas?.addEventListener('pointermove', (e) => {
    const g = selectedElement();
    if (!g || g.type !== 'graph' || !stageDrag) return;
    const rect = graphPreviewCanvas.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;
    const d = stageDrag;

    if (d.mode === 'orbit3d') {
      g.azimuth = d.az - (e.clientX - d.sx) * 0.015;
      g.elevation = Math.max(-1.45, Math.min(1.45, d.el + (e.clientY - d.sy) * 0.015));
      markGraphDirty(g);
      renderGraphPreview();
      bus.emit(EVENTS.RENDER_OVERLAYS);
      return;
    }

    const m = getGraphMetrics2D(g, 296, 204);
    const snap = (v) => (e.altKey ? Math.round(v * 100) / 100 : Math.round(v * 2) / 2);

    if (d.mode === 'vecHead') {
      d.item.x1 = snap(m.toMathX(lx));
      d.item.y1 = snap(m.toMathY(ly));
      markGraphDirty(g);
      renderGraphPreview();
      bus.emit(EVENTS.RENDER_OVERLAYS);
      syncGraphStudio(g);
    } else if (d.mode === 'vecTail') {
      const dx = d.item.x1 - d.item.x0;
      const dy = d.item.y1 - d.item.y0;
      const nx = snap(m.toMathX(lx));
      const ny = snap(m.toMathY(ly));
      d.item.x0 = nx;
      d.item.y0 = ny;
      if (!e.shiftKey) {
        d.item.x1 = nx + dx;
        d.item.y1 = ny + dy;
      }
      markGraphDirty(g);
      renderGraphPreview();
      bus.emit(EVENTS.RENDER_OVERLAYS);
      syncGraphStudio(g);
    } else if (d.mode === 'point') {
      d.item.x = snap(m.toMathX(lx));
      d.item.y = snap(m.toMathY(ly));
      markGraphDirty(g);
      renderGraphPreview();
      bus.emit(EVENTS.RENDER_OVERLAYS);
      syncGraphStudio(g);
    } else if (d.mode === 'pan2d') {
      const dxM = ((lx - d.sx) / d.pw) * (d.xMax - d.xMin);
      const dyM = ((ly - d.sy) / d.ph) * (d.yMax - d.yMin);
      g.xMin = Math.round((d.xMin - dxM) * 100) / 100;
      g.xMax = Math.round((d.xMax - dxM) * 100) / 100;
      g.yMin = Math.round((d.yMin + dyM) * 100) / 100;
      g.yMax = Math.round((d.yMax + dyM) * 100) / 100;
      markGraphDirty(g);
      renderGraphPreview();
      bus.emit(EVENTS.RENDER_OVERLAYS);
      syncGraphStudio(g);
    }
  });

  graphPreviewCanvas?.addEventListener('pointerup', () => {
    if (!stageDrag) return;
    stageDrag = null;
    pushHistory();
  });

  graphPreviewCanvas?.addEventListener(
    'wheel',
    (e) => {
      const g = selectedElement();
      if (!g || g.type !== 'graph') return;
      e.preventDefault();
      e.stopPropagation();
      if (g.dim === '3d') {
        g.camDist = Math.max(0.45, Math.min(2.5, (g.camDist || 1) * (e.deltaY > 0 ? 0.92 : 1.08)));
        markGraphDirty(g);
        renderGraphPreview();
        bus.emit(EVENTS.RENDER_OVERLAYS);
        scheduleHistory();
      } else {
        const f = e.deltaY > 0 ? 1.12 : 0.89;
        const cx = (g.xMin + g.xMax) / 2;
        const cy = (g.yMin + g.yMax) / 2;
        const rx = ((g.xMax - g.xMin) / 2) * f;
        const ry = ((g.yMax - g.yMin) / 2) * f;
        g.xMin = Math.round((cx - rx) * 100) / 100;
        g.xMax = Math.round((cx + rx) * 100) / 100;
        g.yMin = Math.round((cy - ry) * 100) / 100;
        g.yMax = Math.round((cy + ry) * 100) / 100;
        markGraphDirty(g);
        renderGraphPreview();
        bus.emit(EVENTS.RENDER_OVERLAYS);
        syncGraphStudio(g);
        scheduleHistory();
      }
    },
    { passive: false }
  );

  document.querySelectorAll('.gdim-btn').forEach((b) =>
    b.addEventListener('click', () => {
      const g = selectedElement();
      if (!g || g.type !== 'graph') return;
      g.dim = b.dataset.gdim;
      markGraphDirty(g);
      renderGraphPreview();
      bus.emit(EVENTS.RENDER_OVERLAYS);
      syncGraphStudio(g);
      pushHistory();
    })
  );

  document.querySelectorAll('[data-gadd]').forEach((b) =>
    b.addEventListener('click', () => {
      const g = selectedElement();
      if (!g || g.type !== 'graph') return;
      const kind = b.dataset.gadd;
      const color = CURVE_PALETTE[g.items.length % CURVE_PALETTE.length];

      if (kind === 'curve') g.items.push({ id: uid(), kind, expr: 'y = sin^2(x)', color, visible: true });
      else if (kind === 'parametric2d') {
        g.items.push({ id: uid(), kind, xt: '3cos(t)', yt: '3sin(t)', tMin: 0, tMax: 6.283, color, visible: true });
      } else if (kind === 'vector2d') {
        g.items.push({
          id: uid(),
          kind,
          x0: 0,
          y0: 0,
          x1: 3,
          y1: 2,
          label: g.items.length ? 'v' : 'u',
          color,
          visible: true,
        });
      } else if (kind === 'point2d') {
        g.items.push({ id: uid(), kind, x: 2, y: 2, label: '(2,2)', open: false, color, visible: true });
      } else if (kind === 'vector3d') {
        g.items.push({
          id: uid(),
          kind,
          x0: 0,
          y0: 0,
          z0: 0,
          x1: 3,
          y1: 1,
          z1: 2,
          label: g.items.length ? 'v' : 'u',
          color,
          visible: true,
        });
      } else if (kind === 'surface3d') {
        g.items.push({ id: uid(), kind, expr: '0.2*(x^2 + y^2)', color, visible: true });
      } else if (kind === 'plane3d') {
        g.items.push({ id: uid(), kind, a: 1, b: 1, c: 2, d: 2, color, visible: true });
      } else if (kind === 'curve3d') {
        g.items.push({ id: uid(), kind, xt: '2cos(t)', yt: '2sin(t)', zt: '0.4t', tMin: 0, tMax: 12.56, color, visible: true });
      } else if (kind === 'point3d') {
        g.items.push({ id: uid(), kind, x: 2, y: 2, z: 3, color, visible: true });
      }

      markGraphDirty(g);
      renderGraphPreview();
      bus.emit(EVENTS.RENDER_OVERLAYS);
      syncGraphStudio(g);
      pushHistory();
      document.querySelectorAll('.sym-popover').forEach((p) => p.classList.add('hidden'));
    })
  );

  document.getElementById('btnVecSum')?.addEventListener('click', () => {
    const g = selectedElement();
    if (!g || g.type !== 'graph') return;
    const k = g.dim === '3d' ? 'vector3d' : 'vector2d';
    const vs = g.items.filter((i) => i.kind === k && i.visible !== false);
    if (vs.length < 2) {
      showToast('ADD AT LEAST 2 VECTORS FIRST');
      return;
    }
    const u = vs[0];
    const v = vs[1];
    if (k === 'vector2d') {
      g.items.push({
        id: uid(),
        kind: 'vector2d',
        x0: 0,
        y0: 0,
        x1: u.x1 - u.x0 + (v.x1 - v.x0),
        y1: u.y1 - u.y0 + (v.y1 - v.y0),
        label: 'u+v',
        color: '#0D7A5F',
        visible: true,
      });
    } else {
      g.items.push({
        id: uid(),
        kind: 'vector3d',
        x0: 0,
        y0: 0,
        z0: 0,
        x1: u.x1 - u.x0 + (v.x1 - v.x0),
        y1: u.y1 - u.y0 + (v.y1 - v.y0),
        z1: u.z1 - u.z0 + (v.z1 - v.z0),
        label: 'u+v',
        color: '#0D7A5F',
        visible: true,
      });
    }
    markGraphDirty(g);
    renderGraphPreview();
    bus.emit(EVENTS.RENDER_OVERLAYS);
    syncGraphStudio(g);
    pushHistory();
  });

  document.getElementById('btnVecCross')?.addEventListener('click', () => {
    const g = selectedElement();
    if (!g || g.type !== 'graph' || g.dim !== '3d') return;
    const vs = g.items.filter((i) => i.kind === 'vector3d' && i.visible !== false);
    if (vs.length < 2) {
      showToast('ADD AT LEAST 2 3D VECTORS FIRST');
      return;
    }
    const u = [vs[0].x1 - vs[0].x0, vs[0].y1 - vs[0].y0, vs[0].z1 - vs[0].z0];
    const v = [vs[1].x1 - vs[1].x0, vs[1].y1 - vs[1].y0, vs[1].z1 - vs[1].z0];
    g.items.push({
      id: uid(),
      kind: 'vector3d',
      x0: 0,
      y0: 0,
      z0: 0,
      x1: u[1] * v[2] - u[2] * v[1],
      y1: u[2] * v[0] - u[0] * v[2],
      z1: u[0] * v[1] - u[1] * v[0],
      label: 'u×v',
      color: '#D9381E',
      visible: true,
    });
    markGraphDirty(g);
    renderGraphPreview();
    bus.emit(EVENTS.RENDER_OVERLAYS);
    syncGraphStudio(g);
    pushHistory();
  });

  [
    ['gXMin', 'xMin'],
    ['gXMax', 'xMax'],
    ['gYMin', 'yMin'],
    ['gYMax', 'yMax'],
    ['g3Range', 'range'],
  ].forEach(([id, prop]) => {
    document.getElementById(id)?.addEventListener('input', (e) => {
      const g = selectedElement();
      if (!g || g.type !== 'graph') return;
      g[prop] = Number(e.target.value);
      markGraphDirty(g);
      renderGraphPreview();
      bus.emit(EVENTS.RENDER_OVERLAYS);
      scheduleHistory();
    });
  });

  document.getElementById('gChkGrid')?.addEventListener('change', (e) => {
    const g = selectedElement();
    if (!g) return;
    g.showGrid = e.target.checked;
    markGraphDirty(g);
    renderGraphPreview();
    bus.emit(EVENTS.RENDER_OVERLAYS);
    pushHistory();
  });

  document.getElementById('gChkAxes')?.addEventListener('change', (e) => {
    const g = selectedElement();
    if (!g) return;
    g.showAxes = e.target.checked;
    markGraphDirty(g);
    renderGraphPreview();
    bus.emit(EVENTS.RENDER_OVERLAYS);
    syncGraphStudio(g);
    pushHistory();
  });

  document.getElementById('gChkAxisLabels')?.addEventListener('change', (e) => {
    const g = selectedElement();
    if (!g) return;
    g.showAxisLabels = e.target.checked;
    if (g.showAxisLabels && !g.showAxes) {
      g.showAxes = true;
    }
    markGraphDirty(g);
    renderGraphPreview();
    bus.emit(EVENTS.RENDER_OVERLAYS);
    syncGraphStudio(g);
    pushHistory();
  });

  [
    ['gXLabel', 'xLabel'],
    ['gYLabel', 'yLabel'],
    ['gZLabel', 'zLabel'],
  ].forEach(([id, prop]) => {
    document.getElementById(id)?.addEventListener('input', (e) => {
      const g = selectedElement();
      if (!g || g.type !== 'graph') return;
      g[prop] = e.target.value;
      if (g.showAxisLabels === false && e.target.value.trim() !== '') {
        g.showAxisLabels = true;
        if (!g.showAxes) g.showAxes = true;
        const chkLabels = document.getElementById('gChkAxisLabels');
        const chkAxes = document.getElementById('gChkAxes');
        const row = document.getElementById('axisLabelsRow');
        if (chkLabels) chkLabels.checked = true;
        if (chkAxes) chkAxes.checked = true;
        row?.classList.remove('opacity-45');
      }
      markGraphDirty(g);
      renderGraphPreview();
      bus.emit(EVENTS.RENDER_OVERLAYS);
      scheduleHistory();
    });
  });

  document.querySelectorAll('.gbg-pill').forEach((b) =>
    b.addEventListener('click', () => {
      const g = selectedElement();
      if (!g) return;
      g.bgStyle = b.dataset.gbg;
      markGraphDirty(g);
      renderGraphPreview();
      bus.emit(EVENTS.RENDER_OVERLAYS);
      syncGraphStudio(g);
      pushHistory();
    })
  );

  document.querySelectorAll('[data-cam]').forEach((b) =>
    b.addEventListener('click', () => {
      const g = selectedElement();
      if (!g || g.type !== 'graph') return;
      const m = b.dataset.cam;
      if (m === 'iso') {
        g.azimuth = 0.72;
        g.elevation = 0.46;
      } else if (m === 'xy') {
        g.azimuth = 0;
        g.elevation = 1.44;
      } else if (m === 'xz') {
        g.azimuth = -Math.PI / 2;
        g.elevation = 0.02;
      } else if (m === 'yz') {
        g.azimuth = 0;
        g.elevation = 0.02;
      }
      markGraphDirty(g);
      renderGraphPreview();
      bus.emit(EVENTS.RENDER_OVERLAYS);
      pushHistory();
    })
  );

  bus.on(EVENTS.RENDER_GRAPH_PREVIEW, renderGraphPreview);
}
