/**
 * Pure quadratic Bezier pen & highlighter stroke renderer.
 * Shared by both the live ink canvas (Phase 2) and high-res document export (Phase 1).
 */

/**
 * Draw a single StrokeElement onto a 2D canvas context.
 * @param {CanvasRenderingContext2D} ctx
 * @param {import('../core/contracts.js').StrokeElement} s
 */
export function drawStroke(ctx, s) {
  if (!s.points || !s.points.length) return;
  ctx.save();
  ctx.strokeStyle = s.color;
  ctx.globalAlpha = s.highlighter ? 0.32 : 1.0;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = s.highlighter ? s.width * 3.2 : s.width;

  if (s.points.length === 1) {
    const pt = s.points[0];
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, Math.max(1, ctx.lineWidth / 2), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(s.points[0].x, s.points[0].y);
  for (let i = 1; i < s.points.length - 1; i++) {
    const mx = (s.points[i].x + s.points[i + 1].x) / 2;
    const my = (s.points[i].y + s.points[i + 1].y) / 2;
    ctx.quadraticCurveTo(s.points[i].x, s.points[i].y, mx, my);
  }
  const last = s.points[s.points.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  ctx.restore();
}
