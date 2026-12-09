/**
 * Editorial Motion Modules:
 * - IntersectionObserver staggered scroll reveals
 * - Hero pointer/scroll parallax
 * - Lanyard Viewfinder Corner Brackets + Tilted Card Preview Stack
 * - 2D Draggable Spatial Canvas with Inertia + Keyboard Arrows
 */

import { escapeHtml } from "../lib/api.js";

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
  "314 / 292",
  "314 / 340",
  "314 / 270",
  "314 / 404",
  "314 / 436",
];

const LW_TRAVEL = {
  5: [-40, 32, -22, 32, -40],
  4: [-34, 28, -20, 34],
  3: [-24, 22, -24],
  2: [-18, 18],
};

function getLwColCount(width) {
  if (width >= 1440) return 5;
  if (width >= 1024) return 4;
  if (width >= 641) return 3;
  return 2;
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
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
  let cardStates = [];
  let headObs = null;
  let cardObs = null;
  let parallaxRaf = 0;
  let swapInterval = 0;
  let destroyed = false;
  let curProgress = 0;
  let targetProgress = 0;
  let curSkew = 0;
  let targetSkew = 0;
  let lastScrollY = window.scrollY || 0;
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

  function computeTargetProgress() {
    const rect = rootEl.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    const raw = (vh * 0.5 - (rect.top + rect.height * 0.5)) / Math.max(1, (vh + rect.height) * 0.5);
    return clamp(raw, -1, 1);
  }

  function revealVisibleCardsImmediate() {
    const vh = window.innerHeight || 800;
    cardNodes.forEach((card) => {
      if (card.classList.contains("is-inview")) return;
      const r = card.getBoundingClientRect();
      if (r.top < vh * 0.96 && r.bottom > 0) {
        card.classList.add("is-inview");
        cardObs?.unobserve(card);
      }
    });
  }

  function applyTransforms(snapImmediate = false) {
    if (destroyed || reducedMotion || colNodes.length === 0) return true;
    const vh = window.innerHeight || 800;
    targetProgress = computeTargetProgress();

    if (snapImmediate) {
      curProgress = targetProgress;
      curSkew = 0;
      targetSkew = 0;
    } else {
      curProgress += (targetProgress - curProgress) * 0.11;
      curSkew += (targetSkew - curSkew) * 0.15;
      targetSkew *= 0.8;
    }

    const travels = LW_TRAVEL[colNodes.length] || LW_TRAVEL[2];
    for (let i = 0; i < colNodes.length; i++) {
      const y = curProgress * (travels[i] ?? 0);
      colNodes[i].style.transform = `translate3d(0px, ${y.toFixed(2)}px, 0px) skewY(${curSkew.toFixed(2)}deg)`;
    }

    const imgRange = currentCols <= 2 ? 4.2 : 5.5;
    let maxCardDelta = 0;
    for (let i = 0; i < cardNodes.length; i++) {
      const card = cardNodes[i];
      const st = cardStates[i];
      const r = card.getBoundingClientRect();
      if (r.bottom <= -180 || r.top >= vh + 180) continue;
      const norm = clamp((r.top + r.height * 0.5 - vh * 0.5) / Math.max(1, vh * 0.65), -1, 1);
      const targetPy = norm * -imgRange;
      if (snapImmediate) {
        st.py = targetPy;
      } else {
        const delta = targetPy - st.py;
        maxCardDelta = Math.max(maxCardDelta, Math.abs(delta));
        st.py += delta * 0.14;
      }
      card.style.setProperty("--lw-py", `${st.py.toFixed(2)}%`);
    }

    const settled =
      snapImmediate ||
      (Math.abs(targetProgress - curProgress) < 0.0008 &&
        Math.abs(curSkew) < 0.02 &&
        Math.abs(targetSkew) < 0.02 &&
        maxCardDelta < 0.03);

    if (settled) {
      curProgress = targetProgress;
      curSkew = 0;
      targetSkew = 0;
      for (let i = 0; i < colNodes.length; i++) {
        const y = curProgress * (travels[i] ?? 0);
        colNodes[i].style.transform = `translate3d(0px, ${y.toFixed(2)}px, 0px) skewY(0deg)`;
      }
      return true;
    }
    return false;
  }

  function tick() {
    parallaxRaf = 0;
    if (destroyed || reducedMotion) return;
    const settled = applyTransforms(false);
    if (!settled) {
      parallaxRaf = window.requestAnimationFrame(tick);
    }
  }

  function kickLoop() {
    if (destroyed || reducedMotion || parallaxRaf) return;
    parallaxRaf = window.requestAnimationFrame(tick);
  }

  function onScroll() {
    if (destroyed || reducedMotion) return;
    const sy = window.scrollY || 0;
    const delta = sy - lastScrollY;
    lastScrollY = sy;
    const maxSkew = currentCols <= 2 ? 1.15 : 2.1;
    const factor = currentCols <= 2 ? 0.032 : 0.05;
    targetSkew = clamp(delta * factor, -maxSkew, maxSkew);
    kickLoop();
  }

  function buildGrid(colCount) {
    if (cardObs) {
      cardObs.disconnect();
      cardObs = null;
    }
    if (parallaxRaf) {
      window.cancelAnimationFrame(parallaxRaf);
      parallaxRaf = 0;
    }
    clearTimers();
    rootEl.innerHTML = "";
    colNodes = [];
    cardNodes = [];
    cardStates = [];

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
      const flipAxis = (colIdx + rowIdx) % 3 === 1 ? "y" : "x";
      const safeSrc = escapeHtml(item.src || "");
      const alt = escapeHtml(item.title || "Dũng D.x");
      const frameNum = escapeHtml(String(idx + 1).padStart(2, "0"));

      const card = document.createElement("button");
      card.type = "button";
      card.className = "dx-lw-card";
      card.style.aspectRatio = ratio;
      card.style.setProperty("--lw-delay", `${(colIdx % 5) * 65}ms`);
      card.setAttribute("data-flip-axis", flipAxis);
      card.dataset.poolIndex = String(idx);
      card.dataset.flipped = "0";
      card.dataset.lastFlipAt = "0";
      card.setAttribute("aria-label", item.title || item.folder || `Frame ${idx + 1}`);
      card.innerHTML = `
        <div class="dx-lw-card-inner">
          <div class="dx-lw-flipper">
            <div class="dx-lw-face dx-lw-face-front">
              <div class="dx-lw-card-zoom">
                <img src="${safeSrc}" alt="${alt}" loading="lazy" decoding="async" />
              </div>
              <div class="dx-lw-curtain" aria-hidden="true"></div>
              <span class="dx-lw-idx" aria-hidden="true">${frameNum}</span>
            </div>
            <div class="dx-lw-face dx-lw-face-back">
              <div class="dx-lw-card-zoom">
                <img src="${safeSrc}" alt="" loading="lazy" decoding="async" />
              </div>
              <div class="dx-lw-curtain" aria-hidden="true"></div>
              <span class="dx-lw-idx" aria-hidden="true">${frameNum}</span>
            </div>
          </div>
        </div>
      `;
      card.addEventListener("click", () => {
        if (onCardClick) {
          onCardClick(pool, Number(card.dataset.poolIndex) || 0);
        }
      });

      colNodes[colIdx].appendChild(card);
      cardNodes.push(card);
      cardStates.push({ py: 0 });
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
        { threshold: 0.06, rootMargin: "0px 0px -36px 0px" }
      );
      cardNodes.forEach((card) => cardObs.observe(card));
      window.requestAnimationFrame(() => {
        if (!destroyed) revealVisibleCardsImmediate();
      });
    }

    if (!reducedMotion) {
      applyTransforms(true);
    } else {
      colNodes.forEach((c) => {
        c.style.transform = "";
      });
    }
  }

  function startLiveTileFlip() {
    if (!ambientSwap || reducedMotion || pool.length <= 1) return;

    function scheduleNextFlip(delayMs) {
      if (destroyed) return;
      if (swapInterval) window.clearTimeout(swapInterval);
      swapInterval = window.setTimeout(() => {
        swapInterval = 0;
        runFlip();
      }, delayMs);
    }

    function pickNextPoolIndex(currentIdx, visiblePoolIndices) {
      const assignedIndices = new Set(cardNodes.map((c) => Number(c.dataset.poolIndex)));
      const unusedIndices = [];
      for (let i = 0; i < pool.length; i++) {
        if (!assignedIndices.has(i)) unusedIndices.push(i);
      }
      if (unusedIndices.length > 0) {
        return unusedIndices[Math.floor(Math.random() * unusedIndices.length)];
      }

      const offscreenIndices = [];
      for (let i = 0; i < pool.length; i++) {
        if (i !== currentIdx && !visiblePoolIndices.has(i)) offscreenIndices.push(i);
      }
      if (offscreenIndices.length > 0) {
        return offscreenIndices[Math.floor(Math.random() * offscreenIndices.length)];
      }

      const fallbackIndices = [];
      for (let i = 0; i < pool.length; i++) {
        if (i !== currentIdx) fallbackIndices.push(i);
      }
      if (fallbackIndices.length === 0) return -1;
      return fallbackIndices[Math.floor(Math.random() * fallbackIndices.length)];
    }

    function runFlip() {
      if (destroyed) return;
      const nextDelay = 1800 + Math.floor(Math.random() * 1400);
      if (document.hidden || cardNodes.length === 0) {
        scheduleNextFlip(nextDelay);
        return;
      }

      const stageRect = rootEl.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      if (stageRect.bottom < 0 || stageRect.top > vh) {
        scheduleNextFlip(nextDelay);
        return;
      }

      const visibleCards = cardNodes.filter((card) => {
        if (!card.classList.contains("is-inview") || card.classList.contains("is-flipping")) {
          return false;
        }
        if (card.matches(":hover")) return false;
        const r = card.getBoundingClientRect();
        return r.bottom > 40 && r.top < vh - 40;
      });
      if (visibleCards.length === 0) {
        scheduleNextFlip(nextDelay);
        return;
      }

      const now = Date.now();
      const restedCards = visibleCards.filter(
        (card) => now - (Number(card.dataset.lastFlipAt) || 0) >= 6000
      );
      const candidates = restedCards.length > 0 ? restedCards : visibleCards;
      const targetCard = candidates[Math.floor(Math.random() * candidates.length)];

      const currentIdx = Number(targetCard.dataset.poolIndex) || 0;
      const visiblePoolIndices = new Set(
        visibleCards.map((c) => Number(c.dataset.poolIndex) || 0)
      );
      const nextIdx = pickNextPoolIndex(currentIdx, visiblePoolIndices);
      const nextItem = nextIdx >= 0 ? pool[nextIdx] : null;
      if (!nextItem) {
        scheduleNextFlip(nextDelay);
        return;
      }

      const isFlipped = targetCard.classList.contains("is-flipped");
      const hiddenFace = targetCard.querySelector(
        isFlipped ? ".dx-lw-face-front" : ".dx-lw-face-back"
      );
      const hiddenImg = hiddenFace?.querySelector("img");
      const hiddenBadge = hiddenFace?.querySelector(".dx-lw-idx");
      if (!hiddenImg) {
        scheduleNextFlip(nextDelay);
        return;
      }

      targetCard.classList.add("is-flipping");
      hiddenImg.alt = nextItem.title || "Dũng D.x";
      hiddenImg.src = nextItem.src;
      if (hiddenBadge) hiddenBadge.textContent = String(nextIdx + 1).padStart(2, "0");

      let settled = false;
      const triggerFlip = () => {
        if (settled || destroyed || !targetCard.isConnected) return;
        settled = true;
        targetCard.dataset.poolIndex = String(nextIdx);
        targetCard.dataset.flipped = isFlipped ? "0" : "1";
        targetCard.dataset.lastFlipAt = String(Date.now());
        targetCard.setAttribute(
          "aria-label",
          nextItem.title || nextItem.folder || `Frame ${nextIdx + 1}`
        );
        targetCard.classList.toggle("is-flipped", !isFlipped);

        const doneTid = window.setTimeout(() => {
          timers.delete(doneTid);
          targetCard.classList.remove("is-flipping");
        }, 920);
        timers.add(doneTid);
      };

      if (typeof hiddenImg.decode === "function") {
        hiddenImg.decode().then(triggerFlip).catch(triggerFlip);
      } else {
        hiddenImg.addEventListener("load", triggerFlip, { once: true });
        hiddenImg.addEventListener("error", triggerFlip, { once: true });
      }
      const decodeFallback = window.setTimeout(() => {
        timers.delete(decodeFallback);
        triggerFlip();
      }, 700);
      timers.add(decodeFallback);

      scheduleNextFlip(nextDelay);
    }

    scheduleNextFlip(1400);
  }

  function onResize() {
    const nextCols = getLwColCount(window.innerWidth);
    if (nextCols !== currentCols) {
      currentCols = nextCols;
      buildGrid(currentCols);
    } else {
      kickLoop();
    }
  }

  setupHeadObserver();
  buildGrid(currentCols);
  startLiveTileFlip();

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onResize, { passive: true });

  return () => {
    destroyed = true;
    if (parallaxRaf) window.cancelAnimationFrame(parallaxRaf);
    if (swapInterval) window.clearTimeout(swapInterval);
    clearTimers();
    headObs?.disconnect();
    cardObs?.disconnect();
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", onResize);
  };
}
