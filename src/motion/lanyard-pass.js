/**
 * Interactive Physics Hanging Lanyard Pass
 * Anchored at top-right of the hero; swings with spring physics and supports pointer drag.
 */
export function mountLanyardPass(layerEl, canvasEl, cardEl) {
  if (!layerEl || !canvasEl || !cardEl) return () => {};

  const mqReduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
  const ctx = canvasEl.getContext("2d");

  const anchorX = 120;
  const anchorY = 0;
  const restLen = 96;
  const cardW = 174;

  let curX = anchorX;
  let curY = restLen;
  let velX = 1.6;
  let velY = 0;
  let tiltDeg = 0;

  let dragging = false;
  let dragOffsetX = 0;
  let dragOffsetY = 0;
  let rafId = 0;

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = layerEl.clientWidth || 240;
    const h = layerEl.clientHeight || 410;
    canvasEl.width = Math.round(w * dpr);
    canvasEl.height = Math.round(h * dpr);
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function drawStrap(x, y) {
    if (!ctx) return;
    const w = layerEl.clientWidth || 240;
    const h = layerEl.clientHeight || 410;
    ctx.clearRect(0, 0, w, h);

    const midX = (anchorX + x) * 0.5;
    const midY = (anchorY + y) * 0.5 + 10;

    // Outer strap shadow
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(0,0,0,0.65)";
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(anchorX, anchorY);
    ctx.quadraticCurveTo(midX, midY, x, y);
    ctx.stroke();

    // Vivid Red Lanyard woven strap
    ctx.strokeStyle = "#FF1212";
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(anchorX, anchorY);
    ctx.quadraticCurveTo(midX, midY, x, y);
    ctx.stroke();

    // Subtle woven center highlight
    ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.moveTo(anchorX, anchorY);
    ctx.quadraticCurveTo(midX, midY, x, y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Anchor rivet at top
    ctx.fillStyle = "#141414";
    ctx.beginPath();
    ctx.arc(anchorX, 6, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  function applyCardTransform(x, y, angleDeg) {
    const left = x - cardW * 0.5;
    const top = y;
    const ry = Math.max(-18, Math.min(18, (x - anchorX) * 0.16));
    cardEl.style.transform = `translate3d(${left.toFixed(1)}px, ${top.toFixed(1)}px, 0) rotate(${angleDeg.toFixed(2)}deg) perspective(600px) rotateY(${ry.toFixed(1)}deg)`;
  }

  function step() {
    if (mqReduce && mqReduce.matches) {
      curX = anchorX;
      curY = restLen;
      drawStrap(curX, curY);
      applyCardTransform(curX, curY, 0);
      rafId = 0;
      return;
    }

    if (!dragging) {
      const k = 0.048;
      const damp = 0.91;
      const fx = (anchorX - curX) * k;
      const fy = (restLen - curY) * k;
      velX = (velX + fx) * damp;
      velY = (velY + fy) * damp;
      curX += velX;
      curY += velY;
    }

    const dx = curX - anchorX;
    const targetTilt = Math.max(-20, Math.min(20, -dx * 0.22));
    tiltDeg += (targetTilt - tiltDeg) * 0.18;

    drawStrap(curX, curY);
    applyCardTransform(curX, curY, tiltDeg);

    rafId = window.requestAnimationFrame(step);
  }

  function onPointerDown(e) {
    if (mqReduce && mqReduce.matches) return;
    dragging = true;
    const rect = layerEl.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    dragOffsetX = px - curX;
    dragOffsetY = py - curY;
    try {
      cardEl.setPointerCapture(e.pointerId);
    } catch {}
  }

  function onPointerMove(e) {
    if (!dragging) return;
    const rect = layerEl.getBoundingClientRect();
    const px = e.clientX - rect.left - dragOffsetX;
    const py = e.clientY - rect.top - dragOffsetY;
    const clampedX = Math.max(40, Math.min(200, px));
    const clampedY = Math.max(55, Math.min(155, py));
    velX = clampedX - curX;
    velY = clampedY - curY;
    curX = clampedX;
    curY = clampedY;
  }

  function onPointerUp() {
    dragging = false;
  }

  function onHeroPointerMove(e) {
    if (dragging || (mqReduce && mqReduce.matches)) return;
    const rect = layerEl.getBoundingClientRect();
    if (e.clientX >= rect.left - 80 && e.clientX <= rect.right + 40 && e.clientY <= rect.bottom) {
      const rel = (e.clientX - (rect.left + anchorX)) * 0.004;
      velX += Math.max(-0.4, Math.min(0.4, rel));
    }
  }

  cardEl.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointermove", onHeroPointerMove, { passive: true });
  window.addEventListener("resize", resizeCanvas);

  resizeCanvas();
  rafId = window.requestAnimationFrame(step);

  return function unmount() {
    if (rafId) window.cancelAnimationFrame(rafId);
    cardEl.removeEventListener("pointerdown", onPointerDown);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointermove", onHeroPointerMove);
    window.removeEventListener("resize", resizeCanvas);
  };
}
