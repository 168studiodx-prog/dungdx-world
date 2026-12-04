/**
 * Photorealistic 3D Draggable ID-Card Lanyard
 * Mounted strictly on desktop (>= 1024px) when prefers-reduced-motion is not reduced.
 * Uses PerspectiveCamera + studio PMREM lightformers + swept woven twill band + brushed chrome clasp +
 * beveled laminated PVC pass textured with Dũng D.x's portrait (/assets/images/portrait-dx.jpg).
 * Pointer events are strictly contained to .dx-lanyard-hit so page scrolling is never blocked.
 */

const PORTRAIT_URL = "/assets/images/portrait-dx.jpg";
const SEGMENTS = 7;

function createPhysics(anchorX, anchorY) {
  const segLen = 0.34;
  const nodes = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    const t = i / SEGMENTS;
    const x = anchorX + Math.sin(t * Math.PI * 0.7) * 0.16;
    const y = anchorY - i * segLen;
    const z = Math.sin(t * Math.PI) * 0.22;
    nodes.push({ x, y, z, ox: x - (i === SEGMENTS ? 0.015 : 0), oy: y, oz: z });
  }
  return {
    nodes,
    segLen,
    dragging: false,
    dragPlaneZ: 0,
    tiltX: 0.04,
    tiltY: -0.24,
    cardRoll: 0.02,
    twistVel: 0,
  };
}

function stepPhysics(phys, anchorX, anchorY, dt, timeSec) {
  const damping = 0.962;
  const grav = 0.0115 * Math.min(dt * 60, 2);

  phys.nodes[0].x = anchorX;
  phys.nodes[0].y = anchorY;
  phys.nodes[0].z = 0;
  phys.nodes[0].ox = anchorX;
  phys.nodes[0].oy = anchorY;
  phys.nodes[0].oz = 0;

  for (let i = 1; i <= SEGMENTS; i++) {
    const n = phys.nodes[i];
    if (phys.dragging && i === SEGMENTS) continue;
    const vx = (n.x - n.ox) * damping;
    const vy = (n.y - n.oy) * damping;
    const vz = (n.z - n.oz) * damping;
    n.ox = n.x;
    n.oy = n.y;
    n.oz = n.z;
    n.x += vx;
    n.y += vy - grav;
    n.z += vz;
  }

  for (let iter = 0; iter < 8; iter++) {
    phys.nodes[0].x = anchorX;
    phys.nodes[0].y = anchorY;
    phys.nodes[0].z = 0;
    for (let i = 0; i < SEGMENTS; i++) {
      const a = phys.nodes[i];
      const b = phys.nodes[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dy, dz) || 0.0001;
      const diff = (phys.segLen - dist) / dist;
      if (i === 0) {
        b.x += dx * diff;
        b.y += dy * diff;
        b.z += dz * diff;
      } else if (phys.dragging && i + 1 === SEGMENTS) {
        a.x -= dx * diff;
        a.y -= dy * diff;
        a.z -= dz * diff;
      } else {
        a.x -= dx * diff * 0.5;
        a.y -= dy * diff * 0.5;
        a.z -= dz * diff * 0.5;
        b.x += dx * diff * 0.5;
        b.y += dy * diff * 0.5;
        b.z += dz * diff * 0.5;
      }
    }
  }

  const prev = phys.nodes[SEGMENTS - 1];
  const tip = phys.nodes[SEGMENTS];
  const vx = tip.x - tip.ox;
  const vy = tip.y - tip.oy;
  const vz = tip.z - tip.oz;

  const targetRoll = Math.atan2(prev.x - tip.x, Math.max(0.12, prev.y - tip.y)) * 0.72;
  phys.cardRoll += (targetRoll - phys.cardRoll) * 0.14;

  const restYaw = -0.28 + Math.sin(timeSec * 1.15) * 0.08;
  const targetYaw = phys.dragging
    ? Math.max(-0.85, Math.min(0.85, vx * 7.5))
    : restYaw + Math.max(-0.85, Math.min(0.85, vx * 10));
  phys.tiltY += (targetYaw - phys.tiltY) * 0.1;

  const targetPitch = 0.06 + Math.max(-0.35, Math.min(0.35, (vy + vz) * 4.2));
  phys.tiltX += (targetPitch - phys.tiltX) * 0.12;
}

function buildStrapTexture(THREE) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 1024;
  const ctx = c.getContext("2d");

  // Rich crimson-red base (#DF0E0E) with woven twill grain
  ctx.fillStyle = "#DF0E0E";
  ctx.fillRect(0, 0, c.width, c.height);

  for (let y = -512; y < c.height + 512; y += 8) {
    ctx.strokeStyle = "rgba(255, 48, 48, 0.28)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(c.width, y + 180);
    ctx.stroke();

    ctx.strokeStyle = "rgba(40, 0, 0, 0.26)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, y + 4);
    ctx.lineTo(c.width, y + 184);
    ctx.stroke();
  }

  // Dark woven edge selvedges
  ctx.fillStyle = "rgba(11, 11, 11, 0.55)";
  ctx.fillRect(0, 0, 22, c.height);
  ctx.fillRect(c.width - 22, 0, 22, c.height);

  // Subtle repeating printed artist mark along strap
  ctx.save();
  ctx.translate(c.width / 2, 0);
  ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
  ctx.font = '600 42px "Geist", sans-serif';
  ctx.textAlign = "center";
  for (let y = 120; y < c.height; y += 260) {
    ctx.save();
    ctx.translate(0, y);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("Dũng D.x  ✦  168 STUDIO", 0, 14);
    ctx.restore();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2.2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBadgeTextures(THREE, photo) {
  function drawFront(img) {
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 1440;
    const ctx = c.getContext("2d");

    // Dark brushed carbon card chassis
    ctx.fillStyle = "#121212";
    ctx.fillRect(0, 0, c.width, c.height);

    // Subtle top red editorial header bar
    ctx.fillStyle = "#FF1212";
    ctx.fillRect(48, 92, c.width - 96, 8);

    // Top punch slot cutout graphic
    ctx.fillStyle = "#080808";
    ctx.fillRect(422, 26, 180, 32);
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 3;
    ctx.strokeRect(422, 26, 180, 32);

    // Inner studio typography header
    ctx.fillStyle = "rgba(255,255,255,0.58)";
    ctx.font = '400 24px "Fragment Mono", monospace';
    ctx.fillText("168 STUDIO // OFFICIAL ARTIST PASS", 48, 144);
    ctx.fillStyle = "#FF1212";
    ctx.textAlign = "right";
    ctx.fillText("(01)", c.width - 48, 144);
    ctx.textAlign = "left";

    // Portrait frame
    const px = 48;
    const py = 176;
    const pw = c.width - 96;
    const ph = 910;
    ctx.fillStyle = "#0B0B0B";
    ctx.fillRect(px, py, pw, ph);

    if (img && img.complete && img.naturalWidth > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(px, py, pw, ph);
      ctx.clip();
      const ia = img.naturalWidth / img.naturalHeight;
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
        dy = py - (dh - ph) * 0.14;
      }
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
    }

    // Inner portrait hairline border + subtle dark vignette bottom
    const vgrad = ctx.createLinearGradient(0, py + ph - 160, 0, py + ph);
    vgrad.addColorStop(0, "rgba(18,18,18,0)");
    vgrad.addColorStop(1, "rgba(18,18,18,0.88)");
    ctx.fillStyle = vgrad;
    ctx.fillRect(px, py + ph - 160, pw, 160);

    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 2;
    ctx.strokeRect(px, py, pw, ph);

    // Lower hairline
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.moveTo(48, 1126);
    ctx.lineTo(c.width - 48, 1126);
    ctx.stroke();

    // Artist Name — exact casing: Dũng D.x
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '600 72px "Geist", sans-serif';
    ctx.fillText("Dũng D.x", 48, 1218);

    // Red ALL ACCESS stamp pill
    ctx.fillStyle = "#FF1212";
    ctx.fillRect(c.width - 278, 1164, 230, 52);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '400 24px "Fragment Mono", monospace';
    ctx.textAlign = "center";
    ctx.fillText("ALL ACCESS", c.width - 163, 1198);
    ctx.textAlign = "left";

    // Serial & micro-barcode row
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.font = '400 22px "Fragment Mono", monospace';
    ctx.fillText("EST. 2026 · HCMC · SERIAL DX-001", 48, 1340);

    // Procedural editorial barcode on bottom right
    let bx = c.width - 278;
    const widths = [4, 2, 6, 3, 2, 7, 4, 2, 5, 3, 6, 2, 4, 3, 7, 2, 5, 3, 4, 6, 2, 4];
    ctx.fillStyle = "rgba(255,255,255,0.72)";
    for (let i = 0; i < widths.length && bx < c.width - 48; i++) {
      if (i % 2 === 0) ctx.fillRect(bx, 1304, widths[i] * 2, 44);
      bx += widths[i] * 2 + 4;
    }

    // Fine outer specular rim line
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, c.width - 4, c.height - 4);
    return c;
  }

  function drawBack() {
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 1440;
    const ctx = c.getContext("2d");

    ctx.fillStyle = "#101010";
    ctx.fillRect(0, 0, c.width, c.height);

    // Subtle diagonal grid
    ctx.strokeStyle = "rgba(255,255,255,0.04)";
    ctx.lineWidth = 2;
    for (let i = 64; i < c.width; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, c.height);
      ctx.stroke();
    }

    ctx.fillStyle = "#FF1212";
    ctx.fillRect(48, 92, c.width - 96, 8);

    ctx.fillStyle = "#FFFFFF";
    ctx.font = '600 92px "Geist", sans-serif';
    ctx.fillText("Dũng D.x", 48, 320);

    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.font = '400 24px "Fragment Mono", monospace';
    ctx.fillText("168 STUDIO OFFICIAL CREDENTIAL", 48, 380);
    ctx.fillText("NON-TRANSFERABLE · STUDIO & TOUR ACCESS", 48, 1290);
    ctx.fillText("CONTACT@DUNGDX.WORLD", 48, 1340);

    return c;
  }

  const frontCanvas = drawFront(photo);
  const frontTex = new THREE.CanvasTexture(frontCanvas);
  frontTex.colorSpace = THREE.SRGBColorSpace;
  frontTex.anisotropy = 8;

  const backCanvas = drawBack();
  const backTex = new THREE.CanvasTexture(backCanvas);
  backTex.colorSpace = THREE.SRGBColorSpace;

  return {
    frontTex,
    backTex,
    refreshFront(img) {
      const updated = drawFront(img);
      const fctx = frontCanvas.getContext("2d");
      fctx.clearRect(0, 0, frontCanvas.width, frontCanvas.height);
      fctx.drawImage(updated, 0, 0);
      frontTex.needsUpdate = true;
    },
  };
}

function buildStudioEnvironment(THREE, renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0b0b0b);

  const softboxGeo = new THREE.PlaneGeometry(8, 3);
  const topBox = new THREE.Mesh(softboxGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
  topBox.position.set(0, 6, 4);
  topBox.rotation.x = Math.PI / 3;
  envScene.add(topBox);

  const leftStrip = new THREE.Mesh(new THREE.PlaneGeometry(2, 10), new THREE.MeshBasicMaterial({ color: 0xffe4e4, side: THREE.DoubleSide }));
  leftStrip.position.set(-7, 1, 3);
  leftStrip.rotation.y = Math.PI / 2.2;
  envScene.add(leftStrip);

  const redAccentStrip = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 9), new THREE.MeshBasicMaterial({ color: 0xff1818, side: THREE.DoubleSide }));
  redAccentStrip.position.set(7, 0.5, 2);
  redAccentStrip.rotation.y = -Math.PI / 2.2;
  envScene.add(redAccentStrip);

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt;
}

function createRoundedCardGeometry(THREE, w, h, r, depth) {
  const shape = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.012,
    bevelThickness: 0.012,
  });
  geo.center();
  return geo;
}

function createRibbonMeshGeometry(THREE, points, width, twistRad) {
  const segs = 36;
  const curve = new THREE.CatmullRomCurve3(points);
  const positions = [];
  const uvs = [];
  const indices = [];

  const tangent = new THREE.Vector3();
  const forward = new THREE.Vector3(0, 0, 1);
  const side = new THREE.Vector3();

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const p = curve.getPoint(t);
    curve.getTangent(t, tangent).normalize();

    side.crossVectors(tangent, forward);
    if (side.lengthSq() < 0.0001) side.set(1, 0, 0);
    side.normalize();

    // Organic slight fabric twist flowing from ceiling entry down to the flat D-ring fold
    const angle = (1 - t) * 0.25 + twistRad * Math.sin(t * Math.PI);
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const rx = side.x * cosA - forward.x * sinA;
    const rz = side.z * cosA - forward.z * sinA;
    const halfW = (width * (1 - 0.16 * Math.pow(t, 3))) / 2;

    positions.push(
      p.x - rx * halfW,
      p.y,
      p.z - rz * halfW,
      p.x + rx * halfW,
      p.y,
      p.z + rz * halfW
    );
    uvs.push(0, t, 1, t);

    if (i < segs) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

async function importThree() {
  const urls = [
    "https://cdn.jsdelivr.net/npm/three@0.170.0/+esm",
    "https://esm.sh/three@0.170.0",
  ];
  for (const url of urls) {
    try {
      const mod = await import(url);
      if (mod && mod.WebGLRenderer) return mod;
    } catch (_) {}
  }
  throw new Error("Unable to load Three.js ESM module");
}

async function initThreeLanyard(canvas, phys, getSize) {
  const THREE = await importThree();
  const { width, height, dpr } = getSize();

  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(dpr, 2));
  renderer.setSize(width, height, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const envRT = buildStudioEnvironment(THREE, renderer);
  const scene = new THREE.Scene();
  scene.environment = envRT.texture;

  const camera = new THREE.PerspectiveCamera(28, width / height, 0.1, 100);
  camera.position.set(0, 0.15, 11.4);

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.9);
  keyLight.position.set(3.2, 4.5, 6);
  scene.add(keyLight);

  const redRim = new THREE.PointLight(0xff1212, 3.2, 12);
  redRim.position.set(-2.6, 1.2, 3.2);
  scene.add(redRim);

  const photo = new Image();
  photo.crossOrigin = "anonymous";
  const badgeTex = createBadgeTextures(THREE, photo);
  photo.onload = () => badgeTex.refreshFront(photo);
  photo.src = PORTRAIT_URL;

  const strapTex = buildStrapTexture(THREE);
  const strapMat = new THREE.MeshStandardMaterial({
    map: strapTex,
    roughness: 0.72,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  // Assembly hanging from the bottom tip node
  const cardAssembly = new THREE.Group();
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd0d4dc,
    metalness: 0.94,
    roughness: 0.16,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x262626,
    metalness: 0.85,
    roughness: 0.28,
  });

  // 1. Crimson folded cloth collar around the D-ring
  const cuffMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.18, 0.075),
    new THREE.MeshStandardMaterial({ color: 0xd90e0e, roughness: 0.78 })
  );
  cuffMesh.position.set(0, 0.14, 0);
  cardAssembly.add(cuffMesh);

  // Metal rivet on strap fold
  const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.085, 16), chromeMat);
  rivet.rotation.x = Math.PI / 2;
  rivet.position.set(0, 0.14, 0);
  cardAssembly.add(rivet);

  // 2. Brushed chrome keeper bar & D-ring loop
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.34, 16), chromeMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 0.04, 0);
  cardAssembly.add(bar);

  // 3. Swivel barrel post
  const swivel = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.052, 0.11, 20), chromeMat);
  swivel.position.set(0, -0.05, 0);
  cardAssembly.add(swivel);

  // 4. Lobster clasp hook passing into badge punch slot
  const hookRing = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 12, 24, Math.PI * 1.65), chromeMat);
  hookRing.position.set(0, -0.17, 0);
  hookRing.rotation.z = Math.PI * 0.65;
  cardAssembly.add(hookRing);

  // 5. Rounded Beveled 3D PVC ID Badge (mounted below hook)
  const cardW = 1.82;
  const cardH = 2.56;
  const cardGeo = createRoundedCardGeometry(THREE, cardW, cardH, 0.08, 0.04);

  const edgeMat = new THREE.MeshStandardMaterial({
    color: 0x3a3a3f,
    metalness: 0.72,
    roughness: 0.24,
  });

  // Main PVC slab + clean front/back textured face plates
  const cardChassis = new THREE.Mesh(cardGeo, edgeMat);
  cardChassis.position.set(0, -(cardH / 2 + 0.18), 0);
  cardAssembly.add(cardChassis);

  const frontPlateMat = new THREE.MeshPhysicalMaterial({
    map: badgeTex.frontTex,
    roughness: 0.28,
    metalness: 0.04,
    clearcoat: 0.72,
    clearcoatRoughness: 0.16,
  });
  const frontPlate = new THREE.Mesh(new THREE.PlaneGeometry(cardW - 0.03, cardH - 0.03), frontPlateMat);
  frontPlate.position.set(0, -(cardH / 2 + 0.18), 0.033);
  cardAssembly.add(frontPlate);

  const backPlateMat = new THREE.MeshPhysicalMaterial({
    map: badgeTex.backTex,
    roughness: 0.36,
    metalness: 0.05,
    clearcoat: 0.4,
  });
  const backPlate = new THREE.Mesh(new THREE.PlaneGeometry(cardW - 0.03, cardH - 0.03), backPlateMat);
  backPlate.position.set(0, -(cardH / 2 + 0.18), -0.033);
  backPlate.rotation.y = Math.PI;
  cardAssembly.add(backPlate);

  // Dark metallic eyelet sleeve around top punch
  const eyelet = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.065, 0.08), darkMetalMat);
  eyelet.position.set(0, -0.25, 0);
  cardAssembly.add(eyelet);

  scene.add(cardAssembly);
  let strapMesh = null;

  const projTL = new THREE.Vector3();
  const projBR = new THREE.Vector3();

  function renderFrame() {
    const s = getSize();
    const aspect = s.width / s.height;
    if (Math.abs(camera.aspect - aspect) > 0.002) {
      renderer.setSize(s.width, s.height, false);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }

    const pts = phys.nodes.map((n) => new THREE.Vector3(n.x, n.y, n.z));
    const ribbonGeo = createRibbonMeshGeometry(THREE, pts, 0.28, phys.tiltY * 0.5);
    if (strapMesh) {
      strapMesh.geometry.dispose();
      strapMesh.geometry = ribbonGeo;
    } else {
      strapMesh = new THREE.Mesh(ribbonGeo, strapMat);
      scene.add(strapMesh);
    }

    const tip = phys.nodes[SEGMENTS];
    cardAssembly.position.set(tip.x, tip.y, tip.z);
    cardAssembly.rotation.set(phys.tiltX, phys.tiltY, phys.cardRoll);
    cardAssembly.updateMatrixWorld(true);

    renderer.render(scene, camera);

    // Project card corners to canvas coordinates for exact pointer containment
    projTL.set(-cardW / 2, -0.18, 0.04).applyMatrix4(cardAssembly.matrixWorld).project(camera);
    projBR.set(cardW / 2, -(cardH + 0.2), 0.04).applyMatrix4(cardAssembly.matrixWorld).project(camera);

    const x1 = (Math.min(projTL.x, projBR.x) * 0.5 + 0.5) * s.width;
    const x2 = (Math.max(projTL.x, projBR.x) * 0.5 + 0.5) * s.width;
    const y1 = (-Math.max(projTL.y, projBR.y) * 0.5 + 0.5) * s.height;
    const y2 = (-Math.min(projTL.y, projBR.y) * 0.5 + 0.5) * s.height;

    return {
      x: Math.max(0, x1 - 12),
      y: Math.max(0, y1 - 12),
      w: Math.max(120, x2 - x1 + 24),
      h: Math.max(180, y2 - y1 + 24),
    };
  }

  function screenToWorld(clientX, clientY, rect) {
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    const vec = new THREE.Vector3(nx, ny, 0.5).unproject(camera);
    const dir = vec.sub(camera.position).normalize();
    const dist = (0 - camera.position.z) / dir.z;
    return camera.position.clone().add(dir.multiplyScalar(dist));
  }

  return {
    engineName: "threejs",
    renderFrame,
    screenToWorld,
    dispose() {
      if (strapMesh) strapMesh.geometry.dispose();
      strapMat.dispose();
      strapTex.dispose();
      cardGeo.dispose();
      badgeTex.frontTex.dispose();
      badgeTex.backTex.dispose();
      envRT.dispose();
      renderer.dispose();
    },
  };
}

function createCanvas2DFallback(canvas, phys, img, getSize) {
  const ctx = canvas.getContext("2d");

  function renderFrame() {
    const { width, height, dpr } = getSize();
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    const scalePx = height / 5.4;
    const originX = width * 0.52;
    const originY = height * 0.48;
    const toPx = (n) => ({ x: originX + n.x * scalePx, y: originY - n.y * scalePx });

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const pts = phys.nodes.map(toPx);
    const clip = pts[SEGMENTS];

    // Red woven strap band
    ctx.strokeStyle = "#DF0E0E";
    ctx.lineWidth = 22;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();

    const cw = 210;
    const ch = 296;
    ctx.translate(clip.x, clip.y);
    ctx.rotate(-phys.cardRoll);
    ctx.transform(Math.max(0.75, Math.cos(phys.tiltY)), Math.sin(phys.tiltY) * 0.14, 0, 1, 0, 0);

    // Chrome hardware
    ctx.fillStyle = "#B8BCC4";
    ctx.fillRect(-16, -6, 32, 16);

    const cx = -cw / 2;
    const cy = 12;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(cx + 10, cy + 12, cw, ch);

    ctx.fillStyle = "#121212";
    ctx.fillRect(cx, cy, cw, ch);
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(cx, cy, cw, ch);

    ctx.fillStyle = "#FF1212";
    ctx.fillRect(cx + 10, cy + 12, cw - 20, 3);

    if (img.complete && img.naturalWidth > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(cx + 10, cy + 28, cw - 20, 194);
      ctx.clip();
      const ia = img.naturalWidth / img.naturalHeight;
      const ba = (cw - 20) / 194;
      let dw = cw - 20;
      let dh = 194;
      let dx = cx + 10;
      let dy = cy + 28;
      if (ia > ba) {
        dw = 194 * ia;
        dx -= (dw - (cw - 20)) / 2;
      } else {
        dh = (cw - 20) / ia;
        dy -= (dh - 194) * 0.14;
      }
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
    }

    ctx.fillStyle = "#FFFFFF";
    ctx.font = '600 16px "Geist", sans-serif';
    ctx.fillText("Dũng D.x", cx + 10, cy + 248);

    ctx.fillStyle = "#FF1212";
    ctx.font = '400 10px "Fragment Mono", monospace';
    ctx.fillText("ALL ACCESS", cx + cw - 74, cy + 248);

    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.fillText("168 STUDIO · PASS 01", cx + 10, cy + 272);

    ctx.restore();
    return { x: clip.x - cw / 2, y: clip.y, w: cw, h: ch + 20 };
  }

  return {
    engineName: "canvas2d",
    renderFrame,
    screenToWorld(clientX, clientY, rect) {
      const { width, height } = getSize();
      const scalePx = height / 5.4;
      return {
        x: (clientX - rect.left - width * 0.52) / scalePx,
        y: -(clientY - rect.top - height * 0.48) / scalePx,
        z: 0,
      };
    },
    dispose() {},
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
  hit.title = "Kéo để tương tác với thẻ";

  host.appendChild(canvas);
  host.appendChild(hit);
  slotEl.appendChild(host);

  function getSize() {
    const rect = host.getBoundingClientRect();
    return {
      width: Math.max(300, Math.round(rect.width)),
      height: Math.max(500, Math.round(rect.height)),
      dpr: Math.min(window.devicePixelRatio || 1, 2),
    };
  }

  const phys = createPhysics(0.26, 3.08);
  const fallbackImg = new Image();
  fallbackImg.src = PORTRAIT_URL;

  let engine = null;
  let active = true;
  try {
    engine = await initThreeLanyard(canvas, phys, getSize);
  } catch (_) {
    engine = createCanvas2DFallback(canvas, phys, fallbackImg, getSize);
  }

  if (!active || !slotEl.isConnected) {
    engine.dispose();
    return () => {};
  }

  host.dataset.lanyardEngine = engine.engineName;

  let dragDeltaX = 0;
  let dragDeltaY = 0;

  function onPointerDown(e) {
    e.preventDefault();
    const rect = host.getBoundingClientRect();
    const worldPt = engine.screenToWorld(e.clientX, e.clientY, rect);
    const tip = phys.nodes[SEGMENTS];
    phys.dragging = true;
    dragDeltaX = tip.x - worldPt.x;
    dragDeltaY = tip.y - worldPt.y;
    hit.classList.add("is-grabbing");
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
  }

  function onPointerMove(e) {
    if (!phys.dragging) return;
    const rect = host.getBoundingClientRect();
    const worldPt = engine.screenToWorld(e.clientX, e.clientY, rect);
    const tip = phys.nodes[SEGMENTS];
    tip.ox = tip.x;
    tip.oy = tip.y;
    tip.x = Math.max(-1.6, Math.min(1.6, worldPt.x + dragDeltaX));
    tip.y = Math.max(-2.1, Math.min(2.1, worldPt.y + dragDeltaY));
  }

  function onPointerUp() {
    phys.dragging = false;
    hit.classList.remove("is-grabbing");
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerUp);
  }

  hit.addEventListener("pointerdown", onPointerDown);

  let rafId = 0;
  let lastTime = performance.now();
  const startTime = lastTime;

  function loop(now) {
    const dt = (now - lastTime) / 1000;
    lastTime = now;
    stepPhysics(phys, 0.26, 3.08, dt, (now - startTime) / 1000);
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
    active = false;
    window.cancelAnimationFrame(rafId);
    onPointerUp();
    hit.removeEventListener("pointerdown", onPointerDown);
    engine.dispose();
    if (host.parentNode) host.parentNode.removeChild(host);
    if (staticFallback) staticFallback.style.display = "";
    delete slotEl.dataset.lanyardMounted;
  };
}
