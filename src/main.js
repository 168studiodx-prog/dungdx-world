import "./styles/tokens.css";
import "./styles/main.css";
import { renderAdminPage } from "./features/admin.js";
import { api, escapeHtml, loc } from "./lib/api.js";
import { mountHeroShader } from "./motion/hero-shader.js";
import { mountLanyardPass } from "./motion/lanyard-pass.js";
import {
  initHeroParallax,
  initScrollReveals,
  initSpatialCanvas,
  initViewfinderList,
} from "./motion/motion.js";
import {
  renderCartDrawerContents,
  renderCheckoutPage,
  renderHomeMerchSpotlight,
  renderOrdersPage,
  renderProductDetail,
  renderShopCatalog,
} from "./features/shop.js";

const LANG_KEY = "dx_lang_v1";
const CONSENT_KEY = "dx_cookie_consent_v1";
const SAVED_KEY = "dx_saved_content_v1";
const NOTIF_READ_KEY = "dx_notif_read_v1";

const REACTION_EMOJIS = [
  { id: "fire", icon: "🔥" },
  { id: "heart", icon: "❤️" },
  { id: "music", icon: "🎵" },
  { id: "bolt", icon: "⚡" },
  { id: "clap", icon: "👏" },
];

const state = {
  lang: "vi",
  route: "/",
  siteData: null,
  user: null,
  googleConfigured: false,
  cart: { items: [], subtotalVnd: 0, totalQuantity: 0 },
  orders: [],
  reactions: {},
  savedIds: [],
  notifsRead: false,
  contentFilter: "all",
  galleryCollection: "all",
  galleryMode: "grid",
  shopCategory: "all",
};

let cleanupSpatial = null;

function readJsonStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonStorage(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {}
}

function announce(msg) {
  const el = document.getElementById("a11y-live-region");
  if (!el) return;
  el.textContent = "";
  setTimeout(() => {
    el.textContent = msg;
  }, 30);
}

/* ---------- MODALS & POPOVERS ---------- */
function openModal(title, renderFn) {
  const backdrop = document.getElementById("dx-modal-backdrop");
  const titleEl = document.getElementById("dx-modal-title");
  const bodyEl = document.getElementById("dx-modal-body");
  if (!backdrop || !titleEl || !bodyEl) return;
  titleEl.textContent = title;
  bodyEl.innerHTML = "";
  renderFn(bodyEl);
  backdrop.hidden = false;
  document.body.style.overflow = "hidden";
}

function closeModal() {
  const backdrop = document.getElementById("dx-modal-backdrop");
  const bodyEl = document.getElementById("dx-modal-body");
  if (!backdrop || backdrop.hidden) return;
  backdrop.hidden = true;
  if (bodyEl) bodyEl.innerHTML = "";
  document.body.style.overflow = "";
}

function openRedDrawer() {
  const drawer = document.getElementById("dx-red-drawer");
  const backdrop = document.getElementById("dx-drawer-backdrop");
  const btn = document.getElementById("dx-menu-open-btn");
  if (!drawer || !backdrop) return;
  backdrop.hidden = false;
  drawer.hidden = false;
  requestAnimationFrame(() => {
    backdrop.classList.add("is-open");
    drawer.classList.add("is-open");
  });
  btn?.setAttribute("aria-expanded", "true");
  document.body.style.overflow = "hidden";
}

function closeRedDrawer() {
  const drawer = document.getElementById("dx-red-drawer");
  const backdrop = document.getElementById("dx-drawer-backdrop");
  const btn = document.getElementById("dx-menu-open-btn");
  if (!drawer || drawer.hidden) return;
  backdrop?.classList.remove("is-open");
  drawer.classList.remove("is-open");
  btn?.setAttribute("aria-expanded", "false");
  document.body.style.overflow = "";
  setTimeout(() => {
    if (backdrop) backdrop.hidden = true;
    drawer.hidden = true;
  }, 420);
}

function openCartDrawer() {
  const drawer = document.getElementById("dx-cart-drawer");
  const backdrop = document.getElementById("dx-cart-backdrop");
  if (!drawer || !backdrop) return;
  renderCartDrawerContents(
    document.getElementById("dx-cart-body"),
    document.getElementById("dx-cart-foot"),
    ctx
  );
  backdrop.hidden = false;
  drawer.hidden = false;
  requestAnimationFrame(() => {
    backdrop.classList.add("is-open");
    drawer.classList.add("is-open");
  });
  document.body.style.overflow = "hidden";
}

function closeCartDrawer() {
  const drawer = document.getElementById("dx-cart-drawer");
  const backdrop = document.getElementById("dx-cart-backdrop");
  if (!drawer || drawer.hidden) return;
  backdrop?.classList.remove("is-open");
  drawer.classList.remove("is-open");
  document.body.style.overflow = "";
  setTimeout(() => {
    if (backdrop) backdrop.hidden = true;
    drawer.hidden = true;
  }, 380);
}

function closeNotifPopover() {
  const pop = document.getElementById("dx-notif-popover");
  const btn = document.getElementById("dx-notif-btn");
  if (pop && !pop.hidden) {
    pop.hidden = true;
    btn?.setAttribute("aria-expanded", "false");
  }
}

function toggleNotifPopover() {
  const pop = document.getElementById("dx-notif-popover");
  const btn = document.getElementById("dx-notif-btn");
  if (!pop) return;
  if (!pop.hidden) {
    closeNotifPopover();
    return;
  }
  const notifs = state.siteData?.notifications || [];
  pop.innerHTML = `
    <div class="dx-popover-head">
      <strong class="dx-mono" style="color:var(--dx-accent);">THÔNG BÁO</strong>
      <button type="button" class="dx-modal-close" style="width:26px;height:26px;font-size:14px;" id="dx-notif-close">×</button>
    </div>
    <div style="display:flex;flex-direction:column;gap:10px;">
      ${notifs
        .map(
          (n) => `
        <div class="dx-panel" style="padding:12px;">
          <div style="font-weight:600;color:#fff;font-size:13px;margin-bottom:4px;">${escapeHtml(
            loc(n.title, state.lang)
          )}</div>
          <p class="dx-card-text" style="font-size:12px;margin-bottom:4px;">${escapeHtml(
            loc(n.body, state.lang)
          )}</p>
          <span class="dx-mono-muted" style="font-size:10px;">${escapeHtml(
            loc(n.category, state.lang)
          )} · ${escapeHtml(n.date)}</span>
        </div>`
        )
        .join("")}
    </div>
    <button type="button" id="dx-notif-mark" class="dx-outline-btn" style="width:100%;margin-top:12px;">
      ${state.notifsRead ? "ĐÃ ĐỌC TẤT CẢ ✓" : "ĐÁNH DẤU ĐÃ ĐỌC"}
    </button>
  `;
  pop.querySelector("#dx-notif-close").addEventListener("click", closeNotifPopover);
  pop.querySelector("#dx-notif-mark").addEventListener("click", () => {
    state.notifsRead = true;
    writeJsonStorage(NOTIF_READ_KEY, true);
    updateNotifDot();
    pop.querySelector("#dx-notif-mark").textContent = "ĐÃ ĐỌC TẤT CẢ ✓";
  });

  pop.hidden = false;
  btn?.setAttribute("aria-expanded", "true");
}

function updateNotifDot() {
  const dot = document.getElementById("dx-notif-dot");
  if (dot) dot.style.display = state.notifsRead ? "none" : "block";
}

function updateCartBadge() {
  const badge = document.getElementById("dx-cart-count");
  const qty = state.cart?.totalQuantity || 0;
  if (badge) {
    badge.textContent = String(qty);
    badge.classList.toggle("is-empty", qty === 0);
  }
  const cartDrawer = document.getElementById("dx-cart-drawer");
  if (cartDrawer && !cartDrawer.hidden) {
    renderCartDrawerContents(
      document.getElementById("dx-cart-body"),
      document.getElementById("dx-cart-foot"),
      ctx
    );
  }
}

async function cartAction(payload) {
  const data = await api.postCart(payload);
  if (data.cart) state.cart = data.cart;
  if (Array.isArray(data.orders)) state.orders = data.orders;
  updateCartBadge();
  return data;
}

function buildWaitlistForm(topic, buttonText) {
  const form = document.createElement("form");
  form.innerHTML = `
    <div class="dx-field">
      <label for="wl-${escapeHtml(topic)}">${
    state.lang === "vi" ? "Email nhận thông báo" : "Email address"
  }</label>
      <input id="wl-${escapeHtml(topic)}" type="email" class="dx-input" required placeholder="you@example.com" value="${escapeHtml(
    state.user?.email || ""
  )}" />
    </div>
    <button type="submit" class="dx-btn-red">${escapeHtml(buttonText)}</button>
    <div class="dx-wl-status" role="status" aria-live="polite"></div>
  `;
  const input = form.querySelector("input");
  const status = form.querySelector(".dx-wl-status");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    status.className = "dx-status-msg";
    status.textContent = state.lang === "vi" ? "Đang đăng ký..." : "Submitting...";
    try {
      const res = await api.postWaitlist(input.value, topic);
      status.textContent =
        state.lang === "vi"
          ? `Đăng ký thành công! Mã xác nhận: ${res.confirmationId}`
          : `Subscribed! Ref: ${res.confirmationId}`;
      input.value = "";
    } catch (err) {
      status.className = "dx-status-msg is-error";
      status.textContent = err.message;
    }
  });
  return form;
}

function buildReactionsBar(contentId) {
  const bar = document.createElement("div");
  bar.className = "dx-reactions-bar";
  const currentCounts = state.reactions?.[contentId] || {};

  REACTION_EMOJIS.forEach((em) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "dx-react-btn";
    const count = Number(currentCounts[em.id]) || 0;
    btn.innerHTML = `<span>${em.icon}</span><span>${count}</span>`;
    btn.addEventListener("click", async () => {
      btn.classList.add("is-active");
      try {
        const res = await api.postReaction(contentId, em.id);
        state.reactions[contentId] = res.counts;
        btn.innerHTML = `<span>${em.icon}</span><span>${res.counts[em.id] || 0}</span>`;
      } catch {}
    });
    bar.appendChild(btn);
  });
  return bar;
}

function openPhotoLightbox(items, startIdx) {
  if (!Array.isArray(items) || items.length === 0) return;
  let cur = Math.max(0, Math.min(startIdx, items.length - 1));

  openModal("ARCHIVE VIEWER", (body) => {
    const renderFrame = () => {
      const item = items[cur];
      document.getElementById("dx-modal-title").textContent = `${
        item.folder || "ARCHIVE"
      } · ${String(cur + 1).padStart(2, "0")}/${String(items.length).padStart(2, "0")}`;
      body.innerHTML = `
        <img src="${escapeHtml(item.src)}" alt="${escapeHtml(
        item.title || "Dũng D.x"
      )}" style="width:100%;max-height:70vh;object-fit:contain;background:#070707;border:1px solid var(--dx-border);display:block;margin-bottom:14px;" />
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
          <span class="dx-mono-muted">${escapeHtml(item.folder || "")} — ${escapeHtml(
        item.title || ""
      )}</span>
          <div style="display:flex;gap:8px;">
            <button type="button" class="dx-outline-btn" id="lb-prev">← PREV</button>
            <button type="button" class="dx-outline-btn" id="lb-next">NEXT →</button>
          </div>
        </div>
      `;
      body.querySelector("#lb-prev").addEventListener("click", () => {
        cur = (cur - 1 + items.length) % items.length;
        renderFrame();
      });
      body.querySelector("#lb-next").addEventListener("click", () => {
        cur = (cur + 1) % items.length;
        renderFrame();
      });
    };
    renderFrame();
  });
}

function appendPhotoCards(gridEl, items) {
  if (!gridEl) return;
  gridEl.innerHTML = "";
  items.forEach((item, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "dx-work-card";
    btn.setAttribute("data-reveal", "");
    if (item.width && item.height && item.width > item.height * 1.18) {
      btn.classList.add("is-wide");
    }
    btn.innerHTML = `
      <div class="dx-work-thumb">
        <img src="${escapeHtml(item.src)}" alt="${escapeHtml(
      item.title || "Dũng D.x"
    )}" loading="lazy" decoding="async" />
      </div>
      <div class="dx-work-meta">
        <span>${escapeHtml(item.folder || "ARCHIVE")}</span>
        <span class="dx-work-meta-idx">#${String(idx + 1).padStart(2, "0")}</span>
      </div>
    `;
    btn.addEventListener("click", () => openPhotoLightbox(items, idx));
    gridEl.appendChild(btn);
  });
  initScrollReveals(gridEl);
}

/* ---------- HOME SECTIONS HYDRATION ---------- */
function hydrateHome() {
  const data = state.siteData;
  if (!data) return;

  const videoEl = document.getElementById("dx-hero-video");
  const reducedMotion =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (videoEl && data.artist?.heroVideoUrl && !reducedMotion) {
    if (videoEl.getAttribute("src") !== data.artist.heroVideoUrl) {
      videoEl.src = data.artist.heroVideoUrl;
      videoEl.addEventListener("canplay", () => {
        videoEl.classList.add("is-ready");
        videoEl.play().catch(() => {});
      });
      videoEl.load();
    }
  }

  // Bio & Hero language sync
  const bioEl = document.getElementById("dx-hero-bio");
  if (bioEl && data.artist?.bio) {
    bioEl.textContent = loc(data.artist.bio, state.lang);
  }

  // Viewfinder Release Showcase (Lanyard Services pattern)
  const vfEl = document.getElementById("dx-vf-release-layout");
  if (vfEl) {
    const socials = data.artist?.socials || [];
    const socialMap = Object.fromEntries(socials.map((s) => [s.id, s.url]));
    const rows = [
      {
        idx: "01",
        title: "YOUTUBE · OFFICIAL MV",
        sub: state.lang === "vi" ? "MV chính thức, Live Session & Hậu trường 168 Studio" : "Official Music Videos & Studio Sessions",
        url: socialMap.youtube,
        img: "/assets/images/hero-dx.jpg",
        badge: "VIDEO ARCHIVE",
      },
      {
        idx: "02",
        title: "SPOTIFY · STREAMING",
        sub: state.lang === "vi" ? "Nghe các đĩa đơn & playlist chính thức của Dũng D.x" : "Stream singles & artist playlists on Spotify",
        url: socialMap.spotify,
        img: "/assets/images/portrait-dx.jpg",
        badge: "AUDIO STREAM",
      },
      {
        idx: "03",
        title: "APPLE MUSIC · LOSSLESS",
        sub: state.lang === "vi" ? "Thưởng thức âm nhạc chất lượng cao trên Apple Music" : "High-resolution audio on Apple Music",
        url: socialMap.applemusic,
        img: "/assets/gallery/ang-45.jpg",
        badge: "HI-RES AUDIO",
      },
      {
        idx: "04",
        title: "CONTENT HUB · EDITORIAL",
        sub: state.lang === "vi" ? "Khám phá bộ ảnh, teaser & thông báo phát hành mới" : "Explore visual projects, teasers & release notes",
        route: "/contents",
        img: "/assets/gallery/dx-01.jpg",
        badge: "168 STUDIO",
      },
    ];

    vfEl.innerHTML = `
      <div class="dx-vf-list">
        <div class="dx-vf-brackets" aria-hidden="true">
          <span class="dx-vf-corner tl"></span>
          <span class="dx-vf-corner tr"></span>
          <span class="dx-vf-corner bl"></span>
          <span class="dx-vf-corner br"></span>
        </div>
        ${rows
          .map(
            (r) => `
          <a href="${escapeHtml(r.url || r.route || "/contents")}" ${
              r.url ? 'target="_blank" rel="noopener noreferrer"' : `data-route="${escapeHtml(r.route)}"`
            } class="dx-vf-item">
            <div class="dx-vf-item-main">
              <div class="dx-vf-item-title">${escapeHtml(r.title)}</div>
              <div class="dx-vf-item-sub">${escapeHtml(r.sub)}</div>
            </div>
            <div class="dx-vf-item-right">
              <span class="dx-vf-item-idx">(${r.idx})</span>
              <span>${r.url ? "↗" : "→"}</span>
            </div>
          </a>`
          )
          .join("")}
      </div>
      <div class="dx-vf-preview-stage" aria-hidden="true">
        ${rows
          .map(
            (r, idx) => `
          <div class="dx-vf-preview-card ${idx === 0 ? "is-active" : ""}">
            <img src="${escapeHtml(r.img)}" alt="" />
            <div class="dx-vf-preview-overlay">
              <span class="dx-index">${escapeHtml(r.badge)}</span>
              <strong style="font-family:var(--dx-font-display);font-size:24px;text-transform:uppercase;color:#fff;">${escapeHtml(
                r.title
              )}</strong>
            </div>
          </div>`
          )
          .join("")}
      </div>
    `;
    vfEl.querySelectorAll("[data-route]").forEach((a) => {
      a.addEventListener("click", (e) => {
        e.preventDefault();
        navigate(a.getAttribute("data-route"));
      });
    });
    initViewfinderList(vfEl);
  }

  // Home Merch Spotlight
  renderHomeMerchSpotlight(document.getElementById("dx-home-merch"), ctx);

  // Curated Home Work Grid (Ảng 9 frames)
  const allGallery = data.artist?.workGallery || [];
  const featuredFrames = allGallery.filter((x) => x.collection === "ang");
  appendPhotoCards(
    document.getElementById("dx-work-grid"),
    featuredFrames.length ? featuredFrames : allGallery.slice(0, 9)
  );
}

/* ---------- SUBPAGE ROUTING & RENDERING ---------- */
async function renderSubpage(route) {
  const container = document.getElementById("dx-subpage-view");
  if (!container) return;
  if (cleanupSpatial) {
    cleanupSpatial();
    cleanupSpatial = null;
  }

  if (!state.siteData) {
    state.siteData = (await api.getSiteData()).data;
  }
  const data = state.siteData;
  container.innerHTML = "";

  if (route === "/contents") {
    const hdr = document.createElement("div");
    hdr.className = "dx-page-header";
    hdr.innerHTML = `
      <div>
        <div class="dx-section-kicker"><span class="dx-index">(CONTENT)</span><span class="dx-mono-muted">— 168 STUDIO RELEASES</span></div>
        <h2 class="dx-page-title">CONTENT <em class="dx-serif-accent">hub</em></h2>
        <p class="dx-page-subtitle">${
          state.lang === "vi"
            ? "Âm nhạc, MV, hậu trường và bộ ảnh chính thức từ Dũng D.x."
            : "Music releases, visuals, studio sessions, and official editorial photography."
        }</p>
      </div>
      <a href="/gallery" class="dx-outline-btn" data-route="/gallery">XEM 53 FRAMES GALLERY &gt;</a>
    `;
    hdr.querySelector("[data-route]")?.addEventListener("click", (e) => {
      e.preventDefault();
      navigate("/gallery");
    });
    container.appendChild(hdr);

    const filterBar = document.createElement("div");
    filterBar.className = "dx-filter-bar";
    [
      { id: "all", vi: "Tất cả", en: "All" },
      { id: "music", vi: "Âm nhạc", en: "Music" },
      { id: "video", vi: "Video", en: "Video" },
      { id: "gallery", vi: "Hình ảnh", en: "Gallery" },
    ].forEach((cat) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `dx-filter-btn ${state.contentFilter === cat.id ? "is-active" : ""}`;
      b.textContent = state.lang === "vi" ? cat.vi : cat.en;
      b.addEventListener("click", () => {
        state.contentFilter = cat.id;
        renderSubpage("/contents");
      });
      filterBar.appendChild(b);
    });
    container.appendChild(filterBar);

    const grid = document.createElement("div");
    grid.className = "dx-grid-3";
    (data.contents || [])
      .filter((c) => state.contentFilter === "all" || c.category === state.contentFilter)
      .forEach((item, idx) => {
        const isSaved = state.savedIds.includes(item.id);
        const card = document.createElement("article");
        card.className = "dx-card";
        card.innerHTML = `
          <div class="dx-thumb-wrap"><img class="dx-card-thumb" src="${escapeHtml(item.image)}" alt="${escapeHtml(
          loc(item.title, state.lang)
        )}" /></div>
          <div class="dx-card-body">
            <div class="dx-card-meta">
              <span class="dx-index">(${String(idx + 1).padStart(2, "0")}) · ${escapeHtml(
          item.category.toUpperCase()
        )}</span>
              <span>${escapeHtml(item.date)}</span>
            </div>
            <h3 class="dx-card-heading">${escapeHtml(loc(item.title, state.lang))}</h3>
            <p class="dx-card-text">${escapeHtml(loc(item.summary, state.lang))}</p>
            <div class="dx-card-actions">
              <button type="button" class="dx-btn-primary" data-view-btn>${
                state.lang === "vi" ? "XEM CHI TIẾT" : "VIEW"
              }</button>
              <button type="button" class="dx-outline-btn" data-save-btn>${
                isSaved ? "★ ĐÃ LƯU" : "☆ LƯU"
              }</button>
            </div>
          </div>
        `;
        card.querySelector("[data-view-btn]").addEventListener("click", () => {
          openModal(loc(item.title, state.lang), (mBody) => {
            mBody.innerHTML = `
              <img src="${escapeHtml(item.image)}" alt="" style="width:100%;border:1px solid var(--dx-border);margin-bottom:14px;" />
              <p class="dx-card-text" style="margin-bottom:12px;">${escapeHtml(
                loc(item.summary, state.lang)
              )}</p>
            `;
            mBody.appendChild(buildReactionsBar(item.id));
          });
        });
        card.querySelector("[data-save-btn]").addEventListener("click", () => {
          const i = state.savedIds.indexOf(item.id);
          if (i === -1) state.savedIds.push(item.id);
          else state.savedIds.splice(i, 1);
          writeJsonStorage(SAVED_KEY, state.savedIds);
          renderSubpage("/contents");
        });
        grid.appendChild(card);
      });
    container.appendChild(grid);
    return;
  }

  if (route === "/gallery") {
    const allGallery = data.artist?.workGallery || [];
    const filtered = allGallery.filter(
      (x) => state.galleryCollection === "all" || x.collection === state.galleryCollection
    );

    const hdr = document.createElement("div");
    hdr.className = "dx-page-header";
    hdr.innerHTML = `
      <div>
        <div class="dx-section-kicker"><span class="dx-index">(GALLERY)</span><span class="dx-mono-muted">— ${allGallery.length} FRAMES</span></div>
        <h2 class="dx-page-title">GALLERY <em class="dx-serif-accent">dũng d.x</em></h2>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="dx-filter-btn ${state.galleryMode === "grid" ? "is-active" : ""}" data-mode="grid">LƯỚI ẢNH</button>
        <button type="button" class="dx-filter-btn ${state.galleryMode === "canvas" ? "is-active" : ""}" data-mode="canvas">CANVAS 2D (KÉO THẢ)</button>
      </div>
    `;
    hdr.querySelectorAll("[data-mode]").forEach((b) => {
      b.addEventListener("click", () => {
        state.galleryMode = b.getAttribute("data-mode");
        renderSubpage("/gallery");
      });
    });
    container.appendChild(hdr);

    const fbar = document.createElement("div");
    fbar.className = "dx-filter-bar";
    [
      { id: "all", label: `Tất cả (${allGallery.length})` },
      { id: "dx", label: `Ảnh D.x (${allGallery.filter((x) => x.collection === "dx").length})` },
      { id: "ang", label: `Ảng (${allGallery.filter((x) => x.collection === "ang").length})` },
    ].forEach((c) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `dx-filter-btn ${state.galleryCollection === c.id ? "is-active" : ""}`;
      b.textContent = c.label;
      b.addEventListener("click", () => {
        state.galleryCollection = c.id;
        renderSubpage("/gallery");
      });
      fbar.appendChild(b);
    });
    container.appendChild(fbar);

    if (state.galleryMode === "canvas") {
      const vp = document.createElement("div");
      vp.className = "dx-spatial-viewport";
      vp.tabIndex = 0;
      vp.setAttribute("aria-label", "Không gian ảnh 2D, kéo chuột hoặc dùng phím mũi tên để khám phá");
      vp.innerHTML = `<div class="dx-spatial-hud">DRAG TO EXPLORE · PHÍM MŨI TÊN · CLICK ĐỂ PHÓNG TO</div><div class="dx-spatial-stage"></div>`;
      const stage = vp.querySelector(".dx-spatial-stage");
      filtered.forEach((item, idx) => {
        const col = idx % 8;
        const row = Math.floor(idx / 8);
        const left = 60 + col * 280 + (row % 2) * 80;
        const top = 50 + row * 290 + (col % 3) * 35;
        const card = document.createElement("button");
        card.type = "button";
        card.className = "dx-spatial-card";
        card.style.left = `${left}px`;
        card.style.top = `${top}px`;
        card.innerHTML = `<img src="${escapeHtml(item.src)}" alt="${escapeHtml(
          item.title || ""
        )}" loading="lazy" />`;
        card.addEventListener("click", () => openPhotoLightbox(filtered, idx));
        stage.appendChild(card);
      });
      container.appendChild(vp);
      cleanupSpatial = initSpatialCanvas(vp, stage);
    } else {
      const grid = document.createElement("div");
      grid.className = "dx-work-grid";
      appendPhotoCards(grid, filtered);
      container.appendChild(grid);
    }
    return;
  }

  if (route === "/about") {
    const hdr = document.createElement("div");
    hdr.className = "dx-page-header";
    hdr.innerHTML = `
      <div>
        <div class="dx-section-kicker"><span class="dx-index">(ABOUT)</span><span class="dx-mono-muted">— ARTIST DOSSIER</span></div>
        <h2 class="dx-page-title">GIỚI <em class="dx-serif-accent">thiệu</em></h2>
      </div>
    `;
    container.appendChild(hdr);

    const spread = document.createElement("div");
    spread.innerHTML = `
      <p class="dx-about-statement">
        Không gian sáng tạo chính thức của <em class="dx-serif-accent">nghệ sĩ</em> Dũng D.x — kết hợp <em class="dx-serif-accent">âm nhạc</em>, thẩm mỹ tương phản đỏ đen và merchandise giới hạn từ 168 Studio.
      </p>
      <div class="dx-split-badge">
        <span class="dx-split-badge-red">EST. 2026 · 168 STUDIO</span>
        <span class="dx-split-badge-black">HO CHI MINH CITY, VIET NAM</span>
      </div>
      <div class="dx-stats-row">
        <div class="dx-stat-cell"><div class="dx-stat-val">2026</div><div class="dx-mono-muted">ESTABLISHED</div></div>
        <div class="dx-stat-cell"><div class="dx-stat-val">168</div><div class="dx-mono-muted">STUDIO</div></div>
        <div class="dx-stat-cell"><div class="dx-stat-val">07</div><div class="dx-mono-muted">CHANNELS</div></div>
        <div class="dx-stat-cell"><div class="dx-stat-val">53</div><div class="dx-mono-muted">ARCHIVE FRAMES</div></div>
      </div>
      <div class="dx-grid-2">
        ${(data.artist?.milestones || [])
          .map(
            (ms, idx) => `
          <div class="dx-panel">
            <div class="dx-card-meta"><span class="dx-index">(${String(idx + 1).padStart(
              2,
              "0"
            )})</span><span>${escapeHtml(ms.year)}</span></div>
            <h3 class="dx-card-heading" style="margin:10px 0 8px;">${escapeHtml(
              loc(ms.title, state.lang)
            )}</h3>
            <p class="dx-card-text">${escapeHtml(loc(ms.detail, state.lang))}</p>
          </div>`
          )
          .join("")}
      </div>
    `;
    container.appendChild(spread);
    container.appendChild(buildReactionsBar("about-artist"));
    return;
  }

  if (route === "/tour") {
    const hdr = document.createElement("div");
    hdr.className = "dx-page-header";
    hdr.innerHTML = `
      <div>
        <div class="dx-section-kicker"><span class="dx-index">(TOUR)</span><span class="dx-mono-muted">— LIVE SHOWS &amp; WAITLIST</span></div>
        <h2 class="dx-page-title">TOUR <em class="dx-serif-accent">dates</em></h2>
        <p class="dx-page-subtitle">${escapeHtml(loc(data.tour?.description, state.lang))}</p>
      </div>
    `;
    container.appendChild(hdr);

    const tgrid = document.createElement("div");
    tgrid.className = "dx-grid-2";
    tgrid.style.marginBottom = "24px";
    (data.tour?.events || []).forEach((ev, idx) => {
      const card = document.createElement("article");
      card.className = "dx-panel";
      card.innerHTML = `
        <div class="dx-card-meta">
          <span class="dx-index">(${String(idx + 1).padStart(2, "0")}) · ${escapeHtml(
        loc(ev.status, state.lang)
      )}</span>
          <span>${escapeHtml(ev.date)}</span>
        </div>
        <h3 class="dx-card-heading" style="margin:10px 0 6px;">${escapeHtml(
          loc(ev.title, state.lang)
        )}</h3>
        <p class="dx-card-text">${escapeHtml(ev.city)} · ${escapeHtml(ev.venue)}</p>
      `;
      tgrid.appendChild(card);
    });
    container.appendChild(tgrid);

    const wl = document.createElement("div");
    wl.className = "dx-panel";
    wl.style.maxWidth = "560px";
    wl.innerHTML = `<div class="dx-index" style="margin-bottom:8px;">PRIORITY ACCESS</div><h3 class="dx-card-heading" style="margin-bottom:14px;">${
      state.lang === "vi" ? "Đăng ký nhận mã vé sớm" : "Join Pre-sale Waitlist"
    }</h3>`;
    wl.appendChild(buildWaitlistForm("tour", state.lang === "vi" ? "Đăng ký nhận tin" : "Notify me"));
    container.appendChild(wl);
    container.appendChild(buildReactionsBar("tour-schedule"));
    return;
  }

  if (route === "/shop") {
    renderShopCatalog(container, ctx);
    return;
  }

  if (route.startsWith("/shop/")) {
    const productId = route.slice(6).split("/")[0];
    renderProductDetail(container, productId, ctx);
    return;
  }

  if (route === "/checkout") {
    renderCheckoutPage(container, ctx);
    return;
  }

  if (route === "/orders") {
    await renderOrdersPage(container, ctx);
    return;
  }

  if (route === "/admin") {
    await renderAdminPage(container, ctx);
    return;
  }

  if (route === "/my") {
    const hdr = document.createElement("div");
    hdr.className = "dx-page-header";
    hdr.innerHTML = `
      <div>
        <div class="dx-section-kicker"><span class="dx-index">(ACCOUNT)</span><span class="dx-mono-muted">— MY WORLD</span></div>
        <h2 class="dx-page-title">MY <em class="dx-serif-accent">account</em></h2>
      </div>
      <a href="/orders" class="dx-btn-red" data-route="/orders">TRA CỨU ĐƠN HÀNG →</a>
    `;
    hdr.querySelector("[data-route]")?.addEventListener("click", (e) => {
      e.preventDefault();
      navigate("/orders");
    });
    container.appendChild(hdr);

    const grid = document.createElement("div");
    grid.className = "dx-grid-2";

    const authCard = document.createElement("div");
    authCard.className = "dx-panel";
    if (!state.user) {
      authCard.innerHTML = `
        <div class="dx-index" style="margin-bottom:8px;">GOOGLE OAUTH</div>
        <h3 class="dx-card-heading" style="margin-bottom:10px;">Đăng nhập tài khoản</h3>
        <p class="dx-card-text" style="margin-bottom:16px;">Bạn vẫn có thể đặt hàng và tra cứu đơn mà không cần đăng nhập. Hoặc kết nối Google để lưu thông tin nhận hàng.</p>
        ${
          state.googleConfigured
            ? `<a href="/api/auth/google?returnTo=/my" class="dx-btn-primary" style="width:100%;">Tiếp tục với Google</a>`
            : `<div class="dx-status-msg">Google OAuth chưa cấu hình (<code>GOOGLE_CLIENT_ID</code>). Bạn vẫn sử dụng đầy đủ tính năng đặt hàng &amp; tra cứu đơn như bình thường.</div>`
        }
      `;
    } else {
      authCard.innerHTML = `
        <div class="dx-index" style="margin-bottom:8px;">ĐÃ ĐĂNG NHẬP</div>
        <h3 class="dx-card-heading">${escapeHtml(state.user.displayName)}</h3>
        <p class="dx-card-text" style="margin-bottom:14px;">${escapeHtml(state.user.email)}</p>
        <button type="button" id="dx-logout-btn" class="dx-outline-btn">Đăng xuất</button>
      `;
      authCard.querySelector("#dx-logout-btn").addEventListener("click", async () => {
        await api.postAuth({ action: "logout" });
        state.user = null;
        renderSubpage("/my");
      });
    }

    const savedCard = document.createElement("div");
    savedCard.className = "dx-panel";
    savedCard.innerHTML = `
      <div class="dx-index" style="margin-bottom:8px;">NỘI DUNG ĐÃ LƯU (${state.savedIds.length})</div>
      <p class="dx-card-text" style="margin-bottom:12px;">Các bài viết/hình ảnh bạn đã đánh dấu lưu tại Content Hub.</p>
      <a href="/contents" class="dx-outline-btn" data-route="/contents">MỞ CONTENT HUB</a>
    `;
    savedCard.querySelector("[data-route]").addEventListener("click", (e) => {
      e.preventDefault();
      navigate("/contents");
    });

    grid.appendChild(authCard);
    grid.appendChild(savedCard);
    container.appendChild(grid);
  }
}

/* ---------- ROUTING ---------- */
function normalizeRoute(path) {
  if (!path || path === "/") return "/";
  if (path.startsWith("/shop/") && path.length > 6) return path;
  const known = ["/contents", "/gallery", "/about", "/tour", "/shop", "/checkout", "/orders", "/my", "/admin"];
  return known.includes(path) ? path : "/";
}

function updateNavActive(route) {
  const base = route.startsWith("/shop/") ? "/shop" : route;
  document.querySelectorAll(".dx-nav-tab").forEach((el) => {
    el.classList.toggle("is-active", el.getAttribute("data-route") === base);
  });
  document.querySelectorAll(".dx-drawer-link").forEach((el) => {
    if (el.getAttribute("data-route") === base) el.setAttribute("data-active", "true");
    else el.removeAttribute("data-active");
  });
}

function syncHeaderScroll() {
  const header = document.getElementById("dx-header");
  const topBtn = document.getElementById("dx-top-btn");
  const scrolled = window.scrollY > 24 || state.route !== "/";
  header?.classList.toggle("is-scrolled", scrolled);
  topBtn?.classList.toggle("is-visible", window.scrollY > 360);
}

function navigate(route, push = true) {
  closeRedDrawer();
  closeCartDrawer();
  closeNotifPopover();

  const target = normalizeRoute(route);
  state.route = target;
  if (push && window.location.pathname !== target) {
    window.history.pushState({ route: target }, "", target);
  }

  updateNavActive(target);
  syncHeaderScroll();

  const homeView = document.getElementById("dx-home-view");
  const subView = document.getElementById("dx-subpage-view");

  if (target === "/") {
    if (homeView) {
      homeView.hidden = false;
      homeView.classList.remove("dx-page-enter");
      void homeView.offsetWidth;
      homeView.classList.add("dx-page-enter");
    }
    if (subView) subView.hidden = true;
    hydrateHome();
    window.scrollTo({ top: 0, behavior: "smooth" });
  } else {
    if (homeView) homeView.hidden = true;
    if (subView) {
      subView.hidden = false;
      subView.classList.remove("dx-page-enter");
      void subView.offsetWidth;
      subView.classList.add("dx-page-enter");
    }
    renderSubpage(target).then(() => initScrollReveals(subView));
    window.scrollTo({ top: 0, behavior: "auto" });
  }
}

const ctx = {
  get lang() {
    return state.lang;
  },
  get siteData() {
    return state.siteData;
  },
  state,
  navigate,
  cartAction,
  updateCartBadge,
  openCartDrawer,
  closeCartDrawer,
  buildWaitlistForm,
  renderCurrentSubpage: () => renderSubpage(state.route),
};

/* ---------- BOOTSTRAP ---------- */
function wireGlobalEvents() {
  document.querySelectorAll("[data-route]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      navigate(el.getAttribute("data-route"));
    });
  });

  document.querySelectorAll("footer [data-terms]").forEach((el) => {
    el.addEventListener("click", async (e) => {
      if (e.metaKey || e.ctrlKey) return;
      e.preventDefault();
      const slug = el.getAttribute("data-terms");
      openModal("LEGAL", async (body) => {
        body.innerHTML = '<p class="dx-card-text">Đang tải...</p>';
        try {
          const res = await api.getTerms(slug);
          document.getElementById("dx-modal-title").textContent = res.document.title;
          body.innerHTML = res.document.sections
            .map(
              (s) =>
                `<div class="dx-panel" style="padding:14px;margin-bottom:10px;"><strong style="color:var(--dx-accent);display:block;margin-bottom:4px;">${escapeHtml(
                  s.heading
                )}</strong><p class="dx-card-text">${escapeHtml(s.body)}</p></div>`
            )
            .join("");
        } catch {}
      });
    });
  });

  document.getElementById("dx-lang-toggle")?.addEventListener("click", () => {
    state.lang = state.lang === "vi" ? "en" : "vi";
    writeJsonStorage(LANG_KEY, state.lang);
    document.documentElement.lang = state.lang;
    document.getElementById("dx-lang-toggle").textContent = state.lang.toUpperCase();
    if (state.route === "/") hydrateHome();
    else renderSubpage(state.route);
    announce(`Language switched to ${state.lang}`);
  });

  document.getElementById("dx-menu-open-btn")?.addEventListener("click", openRedDrawer);
  document.getElementById("dx-drawer-close-btn")?.addEventListener("click", closeRedDrawer);
  document.getElementById("dx-drawer-backdrop")?.addEventListener("click", closeRedDrawer);

  document.getElementById("dx-cart-open-btn")?.addEventListener("click", openCartDrawer);
  document.getElementById("dx-cart-close-btn")?.addEventListener("click", closeCartDrawer);
  document.getElementById("dx-cart-backdrop")?.addEventListener("click", closeCartDrawer);

  document.getElementById("dx-notif-btn")?.addEventListener("click", toggleNotifPopover);
  document.getElementById("dx-account-btn")?.addEventListener("click", () => navigate("/my"));

  document.getElementById("dx-modal-close")?.addEventListener("click", closeModal);
  document.getElementById("dx-modal-backdrop")?.addEventListener("click", (e) => {
    if (e.target.id === "dx-modal-backdrop") closeModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeModal();
      closeRedDrawer();
      closeCartDrawer();
      closeNotifPopover();
    }
  });

  document.getElementById("dx-top-btn")?.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  // Cookie banner
  const cookieSheet = document.getElementById("dx-cookie-sheet");
  if (!readJsonStorage(CONSENT_KEY, null) && cookieSheet) {
    cookieSheet.hidden = false;
  }
  document.getElementById("dx-cookie-allow-btn")?.addEventListener("click", () => {
    writeJsonStorage(CONSENT_KEY, { necessary: true, analytics: true, updatedAt: new Date().toISOString() });
    if (cookieSheet) cookieSheet.hidden = true;
    fetch("/api/consent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ analytics: true, personalization: true }),
    }).catch(() => {});
  });
  document.getElementById("dx-cookie-settings-btn")?.addEventListener("click", () => {
    openModal("COOKIE SETTINGS", (body) => {
      body.innerHTML = `
        <p class="dx-card-text" style="margin-bottom:14px;">Cookie thiết yếu luôn được bật để giỏ hàng và phiên làm việc hoạt động ổn định.</p>
        <button type="button" id="ck-save" class="dx-btn-red">ĐỒNG Ý &amp; ĐÓNG</button>
      `;
      body.querySelector("#ck-save").addEventListener("click", () => {
        writeJsonStorage(CONSENT_KEY, { necessary: true, analytics: true, updatedAt: new Date().toISOString() });
        if (cookieSheet) cookieSheet.hidden = true;
        closeModal();
      });
    });
  });
  document.getElementById("dx-footer-cookie-btn")?.addEventListener("click", () => {
    document.getElementById("dx-cookie-settings-btn")?.click();
  });

  window.addEventListener("scroll", syncHeaderScroll, { passive: true });
  window.addEventListener("popstate", () => navigate(window.location.pathname, false));
}

document.addEventListener("DOMContentLoaded", async () => {
  state.lang = readJsonStorage(LANG_KEY, "vi");
  state.savedIds = readJsonStorage(SAVED_KEY, []);
  state.notifsRead = Boolean(readJsonStorage(NOTIF_READ_KEY, false));
  document.documentElement.lang = state.lang;
  const langBtn = document.getElementById("dx-lang-toggle");
  if (langBtn) langBtn.textContent = state.lang.toUpperCase();

  updateNotifDot();
  wireGlobalEvents();

  // Mount Hero WebGL shader, Lanyard Pass, Parallax & Scroll reveals
  const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reduced) {
    mountHeroShader(document.getElementById("dx-hero-shader"));
  }
  mountLanyardPass(
    document.getElementById("dx-lanyard-layer"),
    document.getElementById("dx-lanyard-canvas"),
    document.getElementById("dx-lanyard-card")
  );
  initHeroParallax();
  initScrollReveals(document);

  try {
    const [siteRes, authRes, cartRes, reactRes] = await Promise.allSettled([
      api.getSiteData(),
      api.getSession(),
      api.getCart(),
      api.getReactions(),
    ]);
    if (siteRes.status === "fulfilled") state.siteData = siteRes.value.data;
    if (authRes.status === "fulfilled") {
      state.user = authRes.value.authenticated ? authRes.value.user : null;
      state.googleConfigured = Boolean(authRes.value.googleConfigured);
    }
    if (cartRes.status === "fulfilled") {
      state.cart = cartRes.value.cart || state.cart;
      state.orders = cartRes.value.orders || [];
    }
    if (reactRes.status === "fulfilled") {
      state.reactions = reactRes.value.reactions || {};
    }
  } catch {}

  updateCartBadge();
  navigate(window.location.pathname, false);
});
