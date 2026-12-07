/**
 * Graph factory, 2D/3D dispatcher, and 2x DPI offscreen bitmap cache.
 * Keeps panning/dragging smooth by re-drawing graphs only when `_dirty` is true
 * or when widget dimensions change.
 */

import { uid } from '../core/state.js';
import { drawGraph2D } from './graph2d.js';
import { drawGraph3D } from './graph3d.js';

/**
 * Create a new blank 2D or 3D GraphElement ready for user-added plots.
 * @param {number} x
 * @param {number} y
 * @param {'2d' | '3d'} [dim='2d']
 * @returns {import('../core/contracts.js').GraphElement}
 */
export function createGraphWidget(x, y, dim = '2d') {
  return {
    id: uid(),
    type: 'graph',
    visible: true,
    dim,
    x: Math.round(x),
    y: Math.round(y),
    w: 340,
    h: 260,
    xMin: -6,
    xMax: 6,
    yMin: -5,
    yMax: 5,
    range: 5,
    azimuth: 0.72,
    elevation: 0.46,
    camDist: 1.0,
    showGrid: true,
    showAxes: true,
    showAxisLabels: true,
    xLabel: 'x',
    yLabel: 'y',
    zLabel: 'z',
    bgStyle: 'white',
    items: [],
    calcOverlays: [],
    vectorFields: [],
    _dirty: true,
    _cacheCanvas: null,
  };
}

/**
 * Mark a graph widget's cached bitmap as stale so the next render redraws it.
 * @param {import('../core/contracts.js').GraphElement | null | undefined} g
 */
export function markGraphDirty(g) {
  if (g) g._dirty = true;
}

/**
 * Draw either a 2D or 3D graph directly onto a canvas context.
 * @param {CanvasRenderingContext2D} ctx
 * @param {import('../core/contracts.js').GraphElement} g
 * @param {number} dx
 * @param {number} dy
 * @param {number} dw
 * @param {number} dh
 */
export function drawGraph(ctx, g, dx, dy, dw, dh) {
  if (g.dim === '3d') drawGraph3D(ctx, g, dx, dy, dw, dh);
  else drawGraph2D(ctx, g, dx, dy, dw, dh);
}

/**
 * Return an offscreen 2x retina canvas snapshot of the graph, rebuilding only when dirty.
 * @param {import('../core/contracts.js').GraphElement} g
 * @returns {HTMLCanvasElement}
 */
export function getCachedGraphBitmap(g) {
  const tw = Math.round(g.w * 2);
  const th = Math.round(g.h * 2);
  if (!g._cacheCanvas || g._dirty || g._cacheCanvas.width !== tw || g._cacheCanvas.height !== th) {
    const c = g._cacheCanvas || document.createElement('canvas');
    c.width = tw;
    c.height = th;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, tw, th);
    ctx.save();
    ctx.scale(2, 2);
    drawGraph(ctx, g, 0, 0, g.w, g.h);
    ctx.restore();
    g._cacheCanvas = c;
    g._dirty = false;
  }
  return g._cacheCanvas;
}
