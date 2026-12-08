/**
 * Editorial Motion Modules:
 * - IntersectionObserver staggered scroll reveals
 * - Hero pointer/scroll parallax
 * - Lanyard Viewfinder Corner Brackets + Tilted Card Preview Stack
 * - 2D Draggable Spatial Canvas with Inertia + Keyboard Arrows
 */

export function initScrollReveals(root = document) {
  const targets = Array.from(root.querySelectorAll("[data-reveal]"));
  if (targets.length === 0) return;

  const reduced =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced || typeof window.IntersectionObserver !== "function") {
    targets.forEach((el) => el.classList.add("is-revealed"));
    return;
  }

  const obs = new window.IntersectionObserver(
    (entries) => {
      let idx = 0;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target;
        el.style.transitionDelay = `${Math.min(idx * 65, 390)}ms`;
        el.classList.add("is-revealed");
        idx++;
        obs.unobserve(el);
      }
    },
    { threshold: 0.08, rootMargin: "0px 0px -20px 0px" }
  );

  for (const el of targets) {
    if (!el.classList.contains("is-revealed")) {
      obs.observe(el);
    }
  }
}

export function initHeroParallax() {
  const hero = document.querySelector(".dx-hero");
  const els = Array.from(document.querySelectorAll("[data-parallax-speed]"));
  if (!hero || els.length === 0) return () => {};

  const mqReduce =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");

  let targetMx = 0;
  let targetMy = 0;
  let curMx = 0;
  let curMy = 0;
  let rafId = 0;

  function tick() {
    if (mqReduce && mqReduce.matches) {
      els.forEach((el) => {
        el.style.transform = "";
      });
      rafId = 0;
      return;
    }
    curMx += (targetMx - curMx) * 0.08;
    curMy += (targetMy - curMy) * 0.08;
    const sy = Math.min(window.scrollY || 0, 500);
    for (const el of els) {
      const speed = Number(el.getAttribute("data-parallax-speed")) || 0;
      const tx = curMx * speed * 240;
      const ty = curMy * speed * 200 + sy * speed * 0.8;
      el.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0)`;
    }
    rafId = window.requestAnimationFrame(tick);
  }

  function onMove(e) {
    if (mqReduce && mqReduce.matches) return;
    const rect = hero.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    targetMx = (e.clientX - rect.left) / rect.width - 0.5;
    targetMy = (e.clientY - rect.top) / rect.height - 0.5;
  }

  function onLeave() {
    targetMx = 0;
    targetMy = 0;
  }

  hero.addEventListener("pointermove", onMove, { passive: true });
  hero.addEventListener("pointerleave", onLeave);

  if (!(mqReduce && mqReduce.matches)) {
    rafId = window.requestAnimationFrame(tick);
  }

  return () => {
    if (rafId) window.cancelAnimationFrame(rafId);
    hero.removeEventListener("pointermove", onMove);
    hero.removeEventListener("pointerleave", onLeave);
  };
}

export function initViewfinderList(container) {
  if (!container) return;
  const list = container.querySelector(".dx-vf-list");
  const brackets = container.querySelector(".dx-vf-brackets");
  const items = Array.from(container.querySelectorAll(".dx-vf-item"));
  const cards = Array.from(container.querySelectorAll(".dx-vf-preview-card"));
  if (!list || !brackets || items.length === 0) return;

  function activate(index) {
    items.forEach((item, idx) => {
      item.classList.toggle("is-active", idx === index);
    });
    cards.forEach((card, idx) => {
      card.classList.toggle("is-active", idx === index);
    });
    const active = items[index];
    if (active) {
      brackets.style.top = `${active.offsetTop}px`;
      brackets.style.left = "0px";
      brackets.style.width = `${active.offsetWidth}px`;
      brackets.style.height = `${active.offsetHeight}px`;
      brackets.style.opacity = "1";
    }
  }

  items.forEach((item, idx) => {
    item.addEventListener("mouseenter", () => activate(idx));
    item.addEventListener("focus", () => activate(idx));
  });

  window.requestAnimationFrame(() => activate(0));
  window.addEventListener("resize", () => {
    const activeIdx = items.findIndex((i) => i.classList.contains("is-active"));
    activate(activeIdx >= 0 ? activeIdx : 0);
  });
}

export function initSpatialCanvas(viewport, stage) {
  if (!viewport || !stage) return () => {};

  let x = -220;
  let y = -120;
  let vx = 0;
  let vy = 0;
  let dragging = false;
  let movedDist = 0;
  let lastX = 0;
  let lastY = 0;
  let rafId = 0;

  function clampPosition() {
    const minX = Math.min(0, viewport.clientWidth - stage.offsetWidth);
    const minY = Math.min(0, viewport.clientHeight - stage.offsetHeight);
    if (x > 40) x = 40;
    if (y > 40) y = 40;
    if (x < minX - 40) x = minX - 40;
    if (y < minY - 40) y = minY - 40;
  }

  function tick() {
    if (!dragging && (Math.abs(vx) > 0.1 || Math.abs(vy) > 0.1)) {
      x += vx;
      y += vy;
      vx *= 0.92;
      vy *= 0.92;
      clampPosition();
    }
    stage.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    rafId = window.requestAnimationFrame(tick);
  }

  function onPointerDown(e) {
    dragging = true;
    movedDist = 0;
    lastX = e.clientX;
    lastY = e.clientY;
    vx = 0;
    vy = 0;
  }

  function onPointerMove(e) {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    movedDist += Math.hypot(dx, dy);
    lastX = e.clientX;
    lastY = e.clientY;
    x += dx;
    y += dy;
    vx = dx * 0.65;
    vy = dy * 0.65;
    clampPosition();
  }

  function onPointerUp() {
    dragging = false;
  }

  function onClickCapture(e) {
    if (movedDist > 8) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  function onKeyDown(e) {
    const step = 90;
    if (e.key === "ArrowLeft") {
      x += step;
      e.preventDefault();
    } else if (e.key === "ArrowRight") {
      x -= step;
      e.preventDefault();
    } else if (e.key === "ArrowUp") {
      y += step;
      e.preventDefault();
    } else if (e.key === "ArrowDown") {
      y -= step;
      e.preventDefault();
    }
    clampPosition();
  }

  viewport.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerup", onPointerUp);
  viewport.addEventListener("click", onClickCapture, true);
  viewport.addEventListener("keydown", onKeyDown);

  clampPosition();
  rafId = window.requestAnimationFrame(tick);

  return () => {
    if (rafId) window.cancelAnimationFrame(rafId);
    viewport.removeEventListener("pointerdown", onPointerDown);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    viewport.removeEventListener("click", onClickCapture, true);
    viewport.removeEventListener("keydown", onKeyDown);
  };
}
