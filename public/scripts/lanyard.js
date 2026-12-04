/**
 * Interactive 3D Draggable ID-Card Lanyard
 * Dynamically mounted ONLY on desktop (>= 1024px) when prefers-reduced-motion is not set.
 * Pointer events are strictly isolated to the hanging badge bounds so page scrolling is never blocked.
 */

const CARD_W = 228;
const CARD_H = 312;
const SEGMENTS = 5;
const SEG_LEN = 42;

function createPhysicsState(anchorX, anchorY) {
  const nodes = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    const x = anchorX + Math.sin(i * 0.25) * 8;
    const y = anchorY + i * SEG_LEN;
    nodes.push({ x, y, ox: x - (i === SEGMENTS ? 0.6 : 0), oy: y });
  }
  return {
    nodes,
    dragging: false,
    dragOffsetX: 0,
    dragOffsetY: 0,
    tiltX: 0,
    tiltY: 0,
    spinVel: 0,
    cardAngle: -0.04,
  };
}

function stepPhysics(phys, anchorX, anchorY, dt) {
  const damping = 0.968;
  const gravity = 0.58 * Math.min(dt * 60, 2);

  phys.nodes[0].x = anchorX;
  phys.nodes[0].y = anchorY;
  phys.nodes[0].ox = anchorX;
  phys.nodes[0].oy = anchorY;

  for (let i = 1; i <= SEGMENTS; i++) {
    const n = phys.nodes[i];
    if (phys.dragging && i === SEGMENTS) continue;
    const vx = (n.x - n.ox) * damping;
    const vy = (n.y - n.oy) * damping;
    n.ox = n.x;
    n.oy = n.y;
    n.x += vx;
    n.y += vy + gravity;
  }

  for (let iter = 0; iter < 6; iter++) {
    phys.nodes[0].x = anchorX;
    phys.nodes[0].y = anchorY;
    for (let i = 0; i < SEGMENTS; i++) {
      const a = phys.nodes[i];
      const b = phys.nodes[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.001;
      const diff = (SEG_LEN - dist) / dist;
      if (i === 0) {
        b.x += dx * diff;
        b.y += dy * diff;
      } else if (phys.dragging && i + 1 === SEGMENTS) {
        a.x -= dx * diff;
        a.y -= dy * diff;
      } else {
        a.x -= dx * diff * 0.5;
        a.y -= dy * diff * 0.5;
        b.x += dx * diff * 0.5;
        b.y += dy * diff * 0.5;
      }
    }
  }

  const topClip = phys.nodes[SEGMENTS - 1];
  const tip = phys.nodes[SEGMENTS];
  const targetAngle = Math.atan2(tip.x - topClip.x, Math.max(12, tip.y - topClip.y)) * -0.85;
  phys.cardAngle += (targetAngle - phys.cardAngle) * 0.14;

  const vx = tip.x - tip.ox;
  const vy = tip.y - tip.oy;
  phys.tiltY += (Math.max(-0.42, Math.min(0.42, vx * 0.04)) - phys.tiltY) * 0.14;
  phys.tiltX += (Math.max(-0.28, Math.min(0.28, -vy * 0.03)) - phys.tiltX) * 0.14;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function createCanvas2DRenderer(canvas, phys, img, getSize) {
  const ctx = canvas.getContext("2d");

  function renderFrame() {
    const { width, height, dpr } = getSize();
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const nodes = phys.nodes;
    const clip = nodes[SEGMENTS];

    // Draw back strap shadow
    ctx.strokeStyle = "rgba(0,0,0,0.45)";
    ctx.lineWidth = 22;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(nodes[0].x + 6, nodes[0].y);
    for (let i = 1; i < nodes.length; i++) {
      ctx.lineTo(nodes[i].x + 6, nodes[i].y + 4);
    }
    ctx.stroke();

    // Vivid red lanyard strap (#FF1212) with subtle central weave line
    ctx.strokeStyle = "#FF1212";
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(nodes[0].x, nodes[0].y);
    for (let i = 1; i < nodes.length - 1; i++) {
      const xc = (nodes[i].x + nodes[i + 1].x) * 0.5;
      const yc = (nodes[i].y + nodes[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(nodes[i].x, nodes[i].y, xc, yc);
    }
    ctx.lineTo(clip.x, clip.y);
    ctx.stroke();

    // Subtle dark stitch trace along strap
    ctx.strokeStyle = "rgba(11,11,11,0.32)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Card pivot & pseudo-3D foreshortening from velocity tilt
    ctx.translate(clip.x, clip.y);
    ctx.rotate(phys.cardAngle);
    const cosY = Math.cos(phys.tiltY);
    const skewY = Math.sin(phys.tiltY) * 0.14;
    ctx.transform(Math.max(0.72, Math.abs(cosY)), skewY, 0, 1 - Math.abs(phys.tiltX) * 0.18, 0, 0);

    // Metallic clasp & slot punch
    ctx.fillStyle = "#2A2A2A";
    ctx.fillRect(-18, -10, 36, 16);
    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.lineWidth = 1;
    ctx.strokeRect(-18, -10, 36, 16);

    const cx = -CARD_W / 2;
    const cy = 8;

    // Card drop shadow
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(cx + 8, cy + 12, CARD_W, CARD_H);

    // Card sharp editorial body (#1A1A1A + hairline white border)
    ctx.fillStyle = "#1A1A1A";
    drawRoundedRect(ctx, cx, cy, CARD_W, CARD_H, 2);
    ctx.fill();
    ctx.strokeStyle = phys.dragging ? "#FF1212" : "rgba(255,255,255,0.22)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Top punch hole
    ctx.fillStyle = "#0B0B0B";
    ctx.fillRect(-20, cy + 10, 40, 8);

    // Portrait frame inside card
    const pad = 12;
    const photoX = cx + pad;
    const photoY = cy + 28;
    const photoW = CARD_W - pad * 2;
    const photoH = CARD_H - 96;

    if (img.complete && img.naturalWidth > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(photoX, photoY, photoW, photoH);
      ctx.clip();
      const imgAspect = img.naturalWidth / img.naturalHeight;
      const boxAspect = photoW / photoH;
      let dw = photoW;
      let dh = photoH;
      let dx = photoX;
      let dy = photoY;
      if (imgAspect > boxAspect) {
        dw = photoH * imgAspect;
        dx = photoX - (dw - photoW) / 2;
      } else {
        dh = photoW / imgAspect;
        dy = photoY - (dh - photoH) * 0.2;
      }
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
    } else {
      ctx.fillStyle = "#0B0B0B";
      ctx.fillRect(photoX, photoY, photoW, photoH);
    }

    // Card hairline divider & mono footer labels
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx + pad, photoY + photoH + 10);
    ctx.lineTo(cx + CARD_W - pad, photoY + photoH + 10);
    ctx.stroke();

    ctx.fillStyle = "#FFFFFF";
    ctx.font = '600 13px "Geist", sans-serif';
    ctx.fillText("DŨNG D.X", cx + pad, photoY + photoH + 30);

    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.font = '400 10px "Fragment Mono", monospace';
    ctx.fillText("168 STUDIO · PASS 01", cx + pad, photoY + photoH + 48);

    ctx.fillStyle = "#FF1212";
    ctx.font = '400 10px "Fragment Mono", monospace';
    ctx.fillText("ALL ACCESS", cx + CARD_W - pad - 66, photoY + photoH + 30);

    ctx.restore();
    return { x: clip.x - CARD_W / 2, y: clip.y + 4, w: CARD_W, h: CARD_H + 12 };
  }

  return { renderFrame, dispose: function () {} };
}

async function tryInitThreeRenderer(canvas, phys, getSize) {
  const THREE = await import("https://esm.sh/three@0.170.0");
  const { width, height, dpr } = getSize();
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(dpr, 2));
  renderer.setSize(width, height, false);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, width, 0, -height, 0.1, 2000);
  camera.position.z = 600;

  const ambient = new THREE.AmbientLight(0xffffff, 1.35);
  scene.add(ambient);
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.6);
  keyLight.position.set(220, -140, 420);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0xff2222, 0.75);
  rimLight.position.set(-220, -80, 180);
  scene.add(rimLight);

  // Build front badge texture onto offscreen canvas for crisp typography + hero photo
  const texCanvas = document.createElement("canvas");
  texCanvas.width = 512;
  texCanvas.height = 700;
  const tctx = texCanvas.getContext("2d");
  const tex = new THREE.CanvasTexture(texCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  function paintBadgeTexture(photo) {
    tctx.fillStyle = "#1A1A1A";
    tctx.fillRect(0, 0, 512, 700);
    tctx.strokeStyle = "rgba(255,255,255,0.28)";
    tctx.lineWidth = 4;
    tctx.strokeRect(2, 2, 508, 696);

    tctx.fillStyle = "#0B0B0B";
    tctx.fillRect(216, 18, 80, 14);

    const px = 24;
    const py = 54;
    const pw = 464;
    const ph = 500;
    if (photo && photo.complete && photo.naturalWidth > 0) {
      tctx.save();
      tctx.beginPath();
      tctx.rect(px, py, pw, ph);
      tctx.clip();
      const ia = photo.naturalWidth / photo.naturalHeight;
      const ba = pw / ph;
      let dw = pw;
      let dh = ph;
      let dx = px;
      let dy = py;
      if (ia > ba) {
        dw = ph * ia;
        dx = px - (dw - pw) / 2;
      } else {
        dh = pw / ia;
        dy = py - (dh - ph) * 0.2;
      }
      tctx.drawImage(photo, dx, dy, dw, dh);
      tctx.restore();
    } else {
      tctx.fillStyle = "#0B0B0B";
      tctx.fillRect(px, py, pw, ph);
    }

    tctx.strokeStyle = "rgba(255,255,255,0.14)";
    tctx.lineWidth = 2;
    tctx.beginPath();
    tctx.moveTo(24, 574);
    tctx.lineTo(488, 574);
    tctx.stroke();

    tctx.fillStyle = "#FFFFFF";
    tctx.font = '600 30px "Geist", sans-serif';
    tctx.fillText("DŨNG D.X", 24, 620);

    tctx.fillStyle = "rgba(255,255,255,0.55)";
    tctx.font = '400 20px "Fragment Mono", monospace';
    tctx.fillText("168 STUDIO · PASS 01", 24, 660);

    tctx.fillStyle = "#FF1212";
    tctx.font = '400 20px "Fragment Mono", monospace';
    tctx.fillText("ALL ACCESS", 358, 620);
    tex.needsUpdate = true;
  }

  const photo = new Image();
  photo.crossOrigin = "anonymous";
  photo.onload = () => paintBadgeTexture(photo);
  photo.src = "/assets/images/hero-dx.jpg";
  paintBadgeTexture(photo);

  const cardGroup = new THREE.Group();
  const sideMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.45, metalness: 0.2 });
  const frontMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, metalness: 0.1 });
  const cardGeo = new THREE.BoxGeometry(CARD_W, CARD_H, 6);
  const cardMesh = new THREE.Mesh(cardGeo, [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat]);
  cardMesh.position.y = -(CARD_H / 2 + 12);
  cardGroup.add(cardMesh);

  const clipGeo = new THREE.BoxGeometry(36, 16, 12);
  const clipMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.25, metalness: 0.8 });
  const clipMesh = new THREE.Mesh(clipGeo, clipMat);
  clipMesh.position.y = 0;
  cardGroup.add(clipMesh);

  scene.add(cardGroup);

  const strapMat = new THREE.MeshStandardMaterial({ color: 0xff1212, roughness: 0.65, metalness: 0.05 });
  let strapMesh = null;

  function renderFrame() {
    const s = getSize();
    if (s.width !== camera.right || -s.height !== camera.bottom) {
      renderer.setSize(s.width, s.height, false);
      camera.right = s.width;
      camera.bottom = -s.height;
      camera.updateProjectionMatrix();
    }

    const pts = phys.nodes.map((n) => new THREE.Vector3(n.x, -n.y, 0));
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubeGeo = new THREE.TubeGeometry(curve, 24, 9, 8, false);
    if (strapMesh) {
      strapMesh.geometry.dispose();
      strapMesh.geometry = tubeGeo;
    } else {
      strapMesh = new THREE.Mesh(tubeGeo, strapMat);
      scene.add(strapMesh);
    }

    const tip = phys.nodes[SEGMENTS];
    cardGroup.position.set(tip.x, -tip.y, 0);
    cardGroup.rotation.z = -phys.cardAngle;
    cardGroup.rotation.y = phys.tiltY * 1.45;
    cardGroup.rotation.x = phys.tiltX * 1.1;

    renderer.render(scene, camera);
    return { x: tip.x - CARD_W / 2, y: tip.y + 4, w: CARD_W, h: CARD_H + 12 };
  }

  return {
    renderFrame,
    dispose() {
      renderer.dispose();
      tex.dispose();
    },
  };
}

export async function mountLanyard(slotEl) {
  if (!slotEl || slotEl.dataset.lanyardMounted === "1") return () => {};
  slotEl.dataset.lanyardMounted = "1";

  const staticFallback = slotEl.querySelector(".dx-lanyard-static-card");
  if (staticFallback) staticFallback.style.display = "none";

  const host = document.createElement("div");
  host.className = "dx-lanyard-3d-host";
  const canvas = document.createElement("canvas");
  canvas.className = "dx-lanyard-canvas";
  const hit = document.createElement("div");
  hit.className = "dx-lanyard-hit";
  hit.setAttribute("role", "img");
  hit.setAttribute("aria-label", "Interactive 3D Dũng D.x VIP Pass Lanyard (drag to swing)");
  hit.title = "Drag to swing badge";

  host.appendChild(canvas);
  host.appendChild(hit);
  slotEl.appendChild(host);

  function getSize() {
    const rect = host.getBoundingClientRect();
    return {
      width: Math.max(300, Math.round(rect.width)),
      height: Math.max(440, Math.round(rect.height)),
      dpr: Math.min(window.devicePixelRatio || 1, 2),
    };
  }

  const initSize = getSize();
  const phys = createPhysicsState(initSize.width * 0.56, 0);

  const img = new Image();
  img.src = "/assets/images/hero-dx.jpg";

  let engine = createCanvas2DRenderer(canvas, phys, img, getSize);
  let threeReady = null;
  tryInitThreeRenderer(canvas, phys, getSize)
    .then((threeEngine) => {
      if (!slotEl.isConnected || slotEl.dataset.lanyardMounted !== "1") {
        threeEngine.dispose();
        return;
      }
      threeReady = threeEngine;
      engine = threeReady;
    })
    .catch(() => {
      // Canvas2D 3D-perspective fallback remains active seamlessly
    });

  let rafId = 0;
  let lastTime = performance.now();

  function onPointerDown(e) {
    e.preventDefault();
    const rect = host.getBoundingClientRect();
    const tip = phys.nodes[SEGMENTS];
    phys.dragging = true;
    phys.dragOffsetX = e.clientX - rect.left - tip.x;
    phys.dragOffsetY = e.clientY - rect.top - tip.y;
    hit.classList.add("is-grabbing");
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
  }

  function onPointerMove(e) {
    if (!phys.dragging) return;
    const rect = host.getBoundingClientRect();
    const nx = Math.max(80, Math.min(rect.width - 80, e.clientX - rect.left - phys.dragOffsetX));
    const ny = Math.max(90, Math.min(rect.height - CARD_H * 0.65, e.clientY - rect.top - phys.dragOffsetY));
    const tip = phys.nodes[SEGMENTS];
    tip.ox = tip.x;
    tip.oy = tip.y;
    tip.x = nx;
    tip.y = ny;
  }

  function onPointerUp() {
    phys.dragging = false;
    hit.classList.remove("is-grabbing");
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerUp);
  }

  hit.addEventListener("pointerdown", onPointerDown);

  function loop(now) {
    const dt = (now - lastTime) / 1000;
    lastTime = now;
    const { width } = getSize();
    const anchorX = width * 0.56;
    stepPhysics(phys, anchorX, 0, dt);
    const box = engine.renderFrame();
    if (box) {
      hit.style.left = Math.round(box.x) + "px";
      hit.style.top = Math.round(box.y) + "px";
      hit.style.width = Math.round(box.w) + "px";
      hit.style.height = Math.round(box.h) + "px";
    }
    rafId = window.requestAnimationFrame(loop);
  }

  rafId = window.requestAnimationFrame(loop);

  return function unmountLanyard() {
    window.cancelAnimationFrame(rafId);
    onPointerUp();
    hit.removeEventListener("pointerdown", onPointerDown);
    if (threeReady) threeReady.dispose();
    if (host.parentNode) host.parentNode.removeChild(host);
    if (staticFallback) staticFallback.style.display = "";
    delete slotEl.dataset.lanyardMounted;
  };
}
