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
    if (e.pointerType && e.pointerType !== "mouse") return;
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

export function initViewfinderList(container, options = {}) {
  if (!container) return () => {};
  const list = container.querySelector(".dx-vf-list");
  const brackets = container.querySelector(".dx-vf-brackets");
  const items = Array.from(container.querySelectorAll(".dx-vf-item"));
  const cards = Array.from(container.querySelectorAll(".dx-vf-preview-card"));
  if (!list || !brackets || items.length === 0) return () => {};

  const { autoAdvanceMs = 0, cycleCount = 3 } = options;
  const maxCycle = Math.max(0, Math.min(cycleCount, items.length));

  let activeIdx = 0;
  let paused = false;
  let disposed = false;
  let timerId = 0;
  let rafId = 0;

  function activate(index) {
    const safeIdx = Math.max(0, Math.min(index, items.length - 1));
    activeIdx = safeIdx;
    items.forEach((item, idx) => {
      item.classList.toggle("is-active", idx === safeIdx);
    });
    cards.forEach((card, idx) => {
      card.classList.toggle("is-active", idx === safeIdx);
    });
    const active = items[safeIdx];
    if (active && active.offsetHeight > 0) {
      brackets.style.top = `${active.offsetTop}px`;
      brackets.style.left = "0px";
      brackets.style.width = `${active.offsetWidth}px`;
      brackets.style.height = `${active.offsetHeight}px`;
      brackets.style.opacity = "1";
    }
  }

  function clearTimer() {
    if (timerId) {
      window.clearTimeout(timerId);
      timerId = 0;
    }
  }

  function scheduleNext() {
    clearTimer();
    if (disposed || paused || autoAdvanceMs <= 0 || maxCycle <= 1) return;
    timerId = window.setTimeout(() => {
      if (disposed || !container.isConnected) return;
      if (document.hidden || container.offsetParent === null) {
        scheduleNext();
        return;
      }
      const nextIdx = activeIdx >= 0 && activeIdx < maxCycle - 1 ? activeIdx + 1 : 0;
      activate(nextIdx);
      scheduleNext();
    }, autoAdvanceMs);
  }

  const itemListeners = [];
  items.forEach((item, idx) => {
    const onActivate = () => {
      activate(idx);
      if (!paused) scheduleNext();
    };
    item.addEventListener("mouseenter", onActivate);
    item.addEventListener("focus", onActivate);
    itemListeners.push({ item, onActivate });
  });

  function onContainerEnter() {
    paused = true;
    clearTimer();
  }

  function onContainerLeave() {
    paused = false;
    scheduleNext();
  }

  function onContainerFocusIn() {
    paused = true;
    clearTimer();
  }

  function onContainerFocusOut(e) {
    if (!container.contains(e.relatedTarget)) {
      paused = false;
      scheduleNext();
    }
  }

  function onResize() {
    if (!disposed) activate(activeIdx);
  }

  container.addEventListener("mouseenter", onContainerEnter);
  container.addEventListener("mouseleave", onContainerLeave);
  container.addEventListener("focusin", onContainerFocusIn);
  container.addEventListener("focusout", onContainerFocusOut);
  window.addEventListener("resize", onResize);

  document.fonts?.ready?.then(() => {
    if (!disposed) activate(activeIdx);
  });

  rafId = window.requestAnimationFrame(() => {
    if (!disposed) {
      activate(0);
      scheduleNext();
    }
  });

  return () => {
    disposed = true;
    clearTimer();
    if (rafId) window.cancelAnimationFrame(rafId);
    itemListeners.forEach(({ item, onActivate }) => {
      item.removeEventListener("mouseenter", onActivate);
      item.removeEventListener("focus", onActivate);
    });
    container.removeEventListener("mouseenter", onContainerEnter);
    container.removeEventListener("mouseleave", onContainerLeave);
    container.removeEventListener("focusin", onContainerFocusIn);
    container.removeEventListener("focusout", onContainerFocusOut);
    window.removeEventListener("resize", onResize);
  };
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

const LW_ASPECT_CYCLE = [
  "314 / 370",
  "314 / 288",
  "314 / 330",
  "314 / 264",
  "314 / 408",
  "314 / 450",
];

const LW_SPEEDS = {
  5: [-0.142, -0.032, -0.092, -0.032, -0.142],
  3: [-0.1, -0.03, -0.1],
  2: [-0.06, -0.02],
};

function getLwColCount(width) {
  if (width >= 1024) return 5;
  if (width >= 641) return 3;
  return 2;
}

export function initLanyardWorkGallery(rootEl, items, options = {}) {
  if (!rootEl) return () => {};
  const pool = Array.isArray(items) ? items : [];
  const headEl = options.headEl || rootEl.parentElement?.querySelector("[data-lw-head]") || null;
  const ambientSwap = Boolean(options.ambientSwap);
  const maxVisible = Number(options.maxVisible) > 0 ? Number(options.maxVisible) : pool.length;
  const onCardClick = typeof options.onCardClick === "function" ? options.onCardClick : null;

  if (pool.length === 0) {
    rootEl.innerHTML = "";
    headEl?.classList.add("is-inview");
    return () => {};
  }

  const mqReduce =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
  const reducedMotion = Boolean(mqReduce && mqReduce.matches);

  let currentCols = getLwColCount(window.innerWidth);
  let colNodes = [];
  let cardNodes = [];
  let headObs = null;
  let cardObs = null;
  let parallaxRaf = 0;
  let swapInterval = 0;
  let destroyed = false;
  const timers = new Set();

  function clearTimers() {
    for (const id of timers) clearTimeout(id);
    timers.clear();
  }

  function setupHeadObserver() {
    if (!headEl) return;
    if (reducedMotion || typeof window.IntersectionObserver !== "function") {
      headEl.classList.add("is-inview");
      return;
    }
    headEl.classList.remove("is-inview");
    headObs = new window.IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            headEl.classList.add("is-inview");
            headObs?.disconnect();
            headObs = null;
            break;
          }
        }
      },
      { threshold: 0.12 }
    );
    headObs.observe(headEl);
  }

  function updateParallax() {
    parallaxRaf = 0;
    if (destroyed || reducedMotion || colNodes.length === 0) return;
    const rect = rootEl.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    const totalTravel = Math.max(1, rect.height + vh);
    const rawDelta = Math.max(0, Math.min(totalTravel, vh - rect.top));
    const speeds = LW_SPEEDS[colNodes.length] || LW_SPEEDS[2];

    for (let i = 0; i < colNodes.length; i++) {
      const y = rawDelta * (speeds[i] ?? 0);
      colNodes[i].style.transform = `translate3d(0px, ${y.toFixed(2)}px, 0px)`;
    }
  }

  function scheduleParallax() {
    if (destroyed || reducedMotion || parallaxRaf) return;
    parallaxRaf = window.requestAnimationFrame(updateParallax);
  }

  function buildGrid(colCount) {
    if (cardObs) {
      cardObs.disconnect();
      cardObs = null;
    }
    clearTimers();
    rootEl.innerHTML = "";
    colNodes = [];
    cardNodes = [];

    const grid = document.createElement("div");
    grid.className = "dx-lw-cols";
    grid.setAttribute("data-cols", String(colCount));
    grid.setAttribute("role", "group");
    grid.setAttribute("aria-label", "Dũng D.x Gallery");

    for (let c = 0; c < colCount; c++) {
      const col = document.createElement("div");
      col.className = `dx-lw-col dx-lw-col-${c}`;
      colNodes.push(col);
      grid.appendChild(col);
    }

    const visibleItems = pool.slice(0, maxVisible);
    visibleItems.forEach((item, idx) => {
      const colIdx = idx % colCount;
      const rowIdx = Math.floor(idx / colCount);
      const ratio = LW_ASPECT_CYCLE[(colIdx * 2 + rowIdx) % LW_ASPECT_CYCLE.length];

      const card = document.createElement("button");
      card.type = "button";
      card.className = "dx-lw-card";
      card.style.aspectRatio = ratio;
      card.dataset.poolIndex = String(idx);
      card.setAttribute("aria-label", item.title || item.folder || `Frame ${idx + 1}`);
      card.innerHTML = `
        <div class="dx-lw-card-inner">
          <img src="${item.src}" alt="${(item.title || "Dũng D.x").replace(/"/g, "&quot;")}" loading="lazy" decoding="async" />
          <div class="dx-lw-curtain" aria-hidden="true"></div>
        </div>
      `;
      card.addEventListener("click", () => {
        if (onCardClick) {
          onCardClick(pool, Number(card.dataset.poolIndex) || 0);
        }
      });

      colNodes[colIdx].appendChild(card);
      cardNodes.push(card);
    });

    rootEl.appendChild(grid);

    if (reducedMotion || typeof window.IntersectionObserver !== "function") {
      cardNodes.forEach((card) => card.classList.add("is-inview"));
    } else {
      cardObs = new window.IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            entry.target.classList.add("is-inview");
            cardObs?.unobserve(entry.target);
          }
        },
        { threshold: 0.01, rootMargin: "140px 0px 140px 0px" }
      );
      cardNodes.forEach((card) => cardObs.observe(card));
    }

    if (!reducedMotion) {
      updateParallax();
    } else {
      colNodes.forEach((c) => {
        c.style.transform = "";
      });
    }
  }

  function startAmbientSwap() {
    if (!ambientSwap || reducedMotion || pool.length <= maxVisible) return;
    swapInterval = window.setInterval(() => {
      if (destroyed || cardNodes.length === 0) return;
      const stageRect = rootEl.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      if (stageRect.bottom < 0 || stageRect.top > vh) return;

      const visibleCards = cardNodes.filter((card) => {
        if (!card.classList.contains("is-inview") || card.classList.contains("is-swapping")) {
          return false;
        }
        const r = card.getBoundingClientRect();
        return r.bottom > 40 && r.top < vh - 40;
      });
      if (visibleCards.length === 0) return;

      const usedIndices = new Set(cardNodes.map((c) => Number(c.dataset.poolIndex)));
      const unusedIndices = [];
      for (let i = 0; i < pool.length; i++) {
        if (!usedIndices.has(i)) unusedIndices.push(i);
      }
      if (unusedIndices.length === 0) return;

      const targetCard = visibleCards[Math.floor(Math.random() * visibleCards.length)];
      const nextIdx = unusedIndices[Math.floor(Math.random() * unusedIndices.length)];
      const nextItem = pool[nextIdx];
      const img = targetCard.querySelector("img");
      if (!img || !nextItem) return;

      targetCard.classList.add("is-swapping");
      const t1 = window.setTimeout(() => {
        timers.delete(t1);
        if (destroyed) return;
        targetCard.dataset.poolIndex = String(nextIdx);
        img.src = nextItem.src;
        img.alt = nextItem.title || "Dũng D.x";

        let settled = false;
        const finishSwap = () => {
          if (settled || destroyed) return;
          settled = true;
          targetCard.classList.remove("is-swapping");
        };

        if (typeof img.decode === "function") {
          img.decode().then(finishSwap).catch(finishSwap);
        } else {
          img.addEventListener("load", finishSwap, { once: true });
          img.addEventListener("error", finishSwap, { once: true });
        }
        const fallback = window.setTimeout(() => {
          timers.delete(fallback);
          finishSwap();
        }, 550);
        timers.add(fallback);
      }, 380);
      timers.add(t1);
    }, 3400);
  }

  function onResize() {
    const nextCols = getLwColCount(window.innerWidth);
    if (nextCols !== currentCols) {
      currentCols = nextCols;
      buildGrid(currentCols);
    } else {
      scheduleParallax();
    }
  }

  setupHeadObserver();
  buildGrid(currentCols);
  startAmbientSwap();

  window.addEventListener("scroll", scheduleParallax, { passive: true });
  window.addEventListener("resize", onResize, { passive: true });

  return () => {
    destroyed = true;
    if (parallaxRaf) window.cancelAnimationFrame(parallaxRaf);
    if (swapInterval) window.clearInterval(swapInterval);
    clearTimers();
    headObs?.disconnect();
    cardObs?.disconnect();
    window.removeEventListener("scroll", scheduleParallax);
    window.removeEventListener("resize", onResize);
  };
}
