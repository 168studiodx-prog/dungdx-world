import "./styles/tokens.css";
import "./styles/main.css";
import { renderAdminPage } from "./features/admin.js";
import { api, escapeHtml, loc } from "./lib/api.js";
import { mountHeroShader } from "./motion/hero-shader.js";
import { mountLanyardPass } from "./motion/lanyard-pass.js";
import {
  initHeroParallax,
  initLanyardWorkGallery,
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
  notifsRead: false,
  contentFilter: "all",
  galleryCollection: "all",
  galleryMode: "grid",
  shopCategory: "all",
};

let cleanupSpatial = null;
let cleanupHomeGallery = null;
let cleanupSubGallery = null;

function isShopRoute(route) {
  return route === "/shop" || route.startsWith("/shop/") || route === "/checkout";
}

function syncLangUI() {
  document.documentElement.lang = state.lang;
  document.querySelectorAll("[data-set-lang]").forEach((btn) => {
    const active = btn.getAttribute("data-set-lang") === state.lang;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });
  const attrText = state.lang === "vi" ? "data-i18n-vi" : "data-i18n-en";
  document.querySelectorAll("[data-i18n-vi][data-i18n-en]").forEach((el) => {
    const val = el.getAttribute(attrText);
    if (val !== null) el.textContent = val;
  });
  const attrHtml = state.lang === "vi" ? "data-i18n-html-vi" : "data-i18n-html-en";
  document.querySelectorAll("[data-i18n-html-vi][data-i18n-html-en]").forEach((el) => {
    const val = el.getAttribute(attrHtml);
    if (val !== null) el.innerHTML = val;
  });
  const notifPop = document.getElementById("dx-notif-popover");
  if (notifPop && !notifPop.hidden) {
    closeNotifPopover();
    toggleNotifPopover();
  }
  const cartDrawer = document.getElementById("dx-cart-drawer");
  if (cartDrawer && !cartDrawer.hidden) {
    updateCartBadge();
  }
}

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
      <strong class="dx-mono" style="color:var(--dx-accent);">${
        state.lang === "vi" ? "THÔNG BÁO" : "NOTIFICATIONS"
      }</strong>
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
      ${
        state.notifsRead
          ? state.lang === "vi"
            ? "ĐÃ ĐỌC TẤT CẢ ✓"
            : "ALL READ ✓"
          : state.lang === "vi"
          ? "ĐÁNH DẤU ĐÃ ĐỌC"
          : "MARK ALL READ"
      }
    </button>
  `;
  pop.querySelector("#dx-notif-close").addEventListener("click", closeNotifPopover);
  pop.querySelector("#dx-notif-mark").addEventListener("click", () => {
    state.notifsRead = true;
    writeJsonStorage(NOTIF_READ_KEY, true);
    updateNotifDot();
    pop.querySelector("#dx-notif-mark").textContent =
      state.lang === "vi" ? "ĐÃ ĐỌC TẤT CẢ ✓" : "ALL READ ✓";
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
            <button type="button" class="dx-outline-btn" id="lb-prev">${
              state.lang === "vi" ? "← TRƯỚC" : "← PREV"
            }</button>
            <button type="button" class="dx-outline-btn" id="lb-next">${
              state.lang === "vi" ? "TIẾP →" : "NEXT →"
            }</button>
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
      <span class="dx-work-badge">${String(idx + 1).padStart(2, "0")}</span>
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

function openReleaseModal(item) {
  if (!item) return;
  const roleLabel = loc(item.role, state.lang) || (item.category === "release" ? "Released" : "Producer");
  const titleText = typeof item.title === "string" ? item.title : loc(item.title, state.lang);
  openModal(titleText, (mBody) => {
    mBody.innerHTML = `
      <div class="dx-release-modal-grid">
        <div class="dx-release-modal-art">
          <img src="${escapeHtml(item.image)}" alt="${escapeHtml(titleText)}" />
        </div>
        <div class="dx-release-modal-info">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="dx-badge-tag ${
              item.category === "release" ? "is-red" : "is-muted"
            }">${escapeHtml(roleLabel)}</span>
            <span class="dx-mono-muted">${escapeHtml(item.date || "")}</span>
          </div>
          <h3 class="dx-display" style="margin:0;font-size:clamp(1.6rem,3.4vw,2.4rem);line-height:1;">${escapeHtml(
            titleText
          )}</h3>
          <div class="dx-card-text" style="color:#fff;font-weight:500;">${escapeHtml(
            item.artists || ""
          )}</div>
          ${
            item.album
              ? `<div class="dx-mono-muted">${escapeHtml(item.album)}</div>`
              : ""
          }
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px;">
            ${
              item.appleMusicUrl
                ? `<a href="${escapeHtml(
                    item.appleMusicUrl
                  )}" target="_blank" rel="noopener noreferrer" class="dx-btn-red">APPLE MUSIC ↗</a>`
                : ""
            }
            ${
              item.spotifyUrl
                ? `<a href="${escapeHtml(
                    item.spotifyUrl
                  )}" target="_blank" rel="noopener noreferrer" class="dx-btn-primary">SPOTIFY ↗</a>`
                : ""
            }
            ${
              item.youtubeUrl
                ? `<a href="${escapeHtml(
                    item.youtubeUrl
                  )}" target="_blank" rel="noopener noreferrer" class="dx-outline-btn">YOUTUBE ↗</a>`
                : ""
            }
          </div>
        </div>
      </div>
    `;
    const rb = buildReactionsBar(item.id);
    rb.classList.add("is-inline");
    mBody.appendChild(rb);
  });
}

  // Viewfinder Release Showcase (Top 3 Featured/Latest Releases + Xem thêm)
  const vfEl = document.getElementById("dx-vf-release-layout");
  if (vfEl) {
    const isVi = state.lang === "vi";
    const releases = Array.isArray(data.contents) ? data.contents : [];
    const featured = releases.filter((r) => r.featured);
    const top3 = (featured.length >= 3 ? featured : releases).slice(0, 3);
    const moreItem = releases.find((r) => !top3.includes(r)) || releases[3] || releases[0];

    const rows = [
      ...top3.map((item, i) => ({
        idx: String(i + 1).padStart(2, "0"),
        title: typeof item.title === "string" ? item.title : loc(item.title, state.lang),
        sub: item.artists || "",
        rightMeta: item.year || (item.date ? item.date.slice(0, 4) : ""),
        img: item.image,
        badge: `${loc(item.role, state.lang)} · ${item.year || ""}`.trim(),
        item,
      })),
      {
        idx: "04",
        title: isVi ? "XEM THÊM" : "VIEW MORE",
        sub: `${releases.length} ${
          isVi ? "sản phẩm đã phát hành & sản xuất" : "releases & production credits"
        }`,
        rightMeta: "",
        route: "/contents",
        img: moreItem?.image || "/assets/images/portrait-dx.jpg",
        badge: `${releases.length} ${isVi ? "SẢN PHẨM" : "RELEASES"}`,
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
            (r, idx) => `
          <a href="${escapeHtml(r.route || r.item?.appleMusicUrl || "/contents")}" ${
              r.route ? `data-route="${escapeHtml(r.route)}"` : `data-release-idx="${idx}"`
            } class="dx-vf-item">
            <div class="dx-vf-item-main">
              <div class="dx-vf-item-title">${escapeHtml(r.title)}</div>
              ${r.sub ? `<div class="dx-vf-item-sub">${escapeHtml(r.sub)}</div>` : ""}
            </div>
            <div class="dx-vf-item-right">
              ${r.rightMeta ? `<span class="dx-mono-muted">${escapeHtml(r.rightMeta)}</span>` : ""}
              <span class="dx-vf-item-idx">(${r.idx})</span>
              <span>→</span>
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
              ${r.sub ? `<span class="dx-mono-muted">${escapeHtml(r.sub)}</span>` : ""}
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
    vfEl.querySelectorAll("[data-release-idx]").forEach((a) => {
      a.addEventListener("click", (e) => {
        e.preventDefault();
        const r = rows[Number(a.getAttribute("data-release-idx"))];
        if (r?.item) openReleaseModal(r.item);
      });
    });
    initViewfinderList(vfEl);
  }

  // Home Merch Spotlight
  renderHomeMerchSpotlight(document.getElementById("dx-home-merch"), ctx);

  // Lanyard-style (03) GALLERY parallax showcase
  if (cleanupHomeGallery) {
    cleanupHomeGallery();
    cleanupHomeGallery = null;
  }
  const allGallery = data.artist?.workGallery || [];
  const orderedGallery = [
    ...allGallery.filter((x) => x.collection === "ang"),
    ...allGallery.filter((x) => x.collection !== "ang"),
  ];
  const workStage = document.getElementById("dx-work-grid");
  if (workStage) {
    cleanupHomeGallery = initLanyardWorkGallery(workStage, orderedGallery, {
      headEl: document.querySelector("#work [data-lw-head]"),
      ambientSwap: true,
      maxVisible: 20,
      onCardClick: openPhotoLightbox,
    });
  }
}

/* ---------- SUBPAGE ROUTING & RENDERING ---------- */
async function renderSubpage(route) {
  const container = document.getElementById("dx-subpage-view");
  if (!container) return;
  if (cleanupSpatial) {
    cleanupSpatial();
    cleanupSpatial = null;
  }
  if (cleanupSubGallery) {
    cleanupSubGallery();
    cleanupSubGallery = null;
  }

  if (!state.siteData) {
    state.siteData = (await api.getSiteData()).data;
  }
  const data = state.siteData;
  container.innerHTML = "";

  if (route === "/contents") {
    const isVi = state.lang === "vi";
    const allReleases = Array.isArray(data.contents) ? data.contents : [];
    if (!["all", "release", "production"].includes(state.contentFilter)) {
      state.contentFilter = "all";
    }
    const releaseCount = allReleases.filter((c) => c.category === "release").length;
    const prodCount = allReleases.filter((c) => c.category === "production").length;
    const socials = data.artist?.socials || [];
    const socialMap = Object.fromEntries(socials.map((s) => [s.id, s.url]));

    const hdr = document.createElement("div");
    hdr.className = "dx-page-header";
    hdr.innerHTML = `
      <div>
        <div class="dx-section-kicker">
          <span class="dx-index">${isVi ? "(ÂM NHẠC)" : "(DISCOGRAPHY)"}</span>
          <span class="dx-mono-muted">— ${allReleases.length} ${
      isVi ? "SẢN PHẨM" : "RELEASES"
    }</span>
        </div>
        <h2 class="dx-page-title" style="margin-top:6px;">${
          isVi
            ? 'ÂM NHẠC <em class="dx-serif-accent">&amp; sản phẩm</em>'
            : 'MUSIC <em class="dx-serif-accent">&amp; releases</em>'
        }</h2>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        ${
          socialMap.spotify
            ? `<a href="${escapeHtml(
                socialMap.spotify
              )}" target="_blank" rel="noopener noreferrer" class="dx-outline-btn">SPOTIFY ↗</a>`
            : ""
        }
        ${
          socialMap.applemusic
            ? `<a href="${escapeHtml(
                socialMap.applemusic
              )}" target="_blank" rel="noopener noreferrer" class="dx-outline-btn">APPLE MUSIC ↗</a>`
            : ""
        }
        ${
          socialMap.youtube
            ? `<a href="${escapeHtml(
                socialMap.youtube
              )}" target="_blank" rel="noopener noreferrer" class="dx-outline-btn">YOUTUBE ↗</a>`
            : ""
        }
      </div>
    `;
    container.appendChild(hdr);

    const filterBar = document.createElement("div");
    filterBar.className = "dx-filter-bar";
    [
      { id: "all", label: `${isVi ? "Tất cả" : "All"} (${allReleases.length})` },
      { id: "release", label: `${isVi ? "Đã phát hành" : "Released"} (${releaseCount})` },
      {
        id: "production",
        label: `${isVi ? "Tham gia sản xuất" : "Production Credits"} (${prodCount})`,
      },
    ].forEach((cat) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `dx-filter-btn ${state.contentFilter === cat.id ? "is-active" : ""}`;
      b.textContent = cat.label;
      b.addEventListener("click", () => {
        state.contentFilter = cat.id;
        renderSubpage("/contents");
      });
      filterBar.appendChild(b);
    });
    container.appendChild(filterBar);

    const filtered = allReleases.filter(
      (c) => state.contentFilter === "all" || c.category === state.contentFilter
    );

    if (filtered.length === 0) {
      const empty = document.createElement("div");
      empty.className = "dx-panel";
      empty.innerHTML = `<p class="dx-card-text">${
        isVi ? "Chưa có sản phẩm trong mục này." : "No releases in this filter."
      }</p>`;
      container.appendChild(empty);
      return;
    }

    const heroItem = filtered[0];
    const heroTitle =
      typeof heroItem.title === "string" ? heroItem.title : loc(heroItem.title, state.lang);
    const heroRole = loc(heroItem.role, state.lang);
    const heroCard = document.createElement("section");
    heroCard.className = "dx-release-hero";
    heroCard.innerHTML = `
      <button type="button" class="dx-release-hero-art" aria-label="${escapeHtml(heroTitle)}">
        <img src="${escapeHtml(heroItem.image)}" alt="${escapeHtml(heroTitle)}" />
      </button>
      <div class="dx-release-hero-body">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="dx-badge-tag is-red">${isVi ? "MỚI NHẤT" : "LATEST"}</span>
          <span class="dx-badge-tag is-muted">${escapeHtml(heroRole)}</span>
          <span class="dx-mono-muted">${escapeHtml(heroItem.date || "")}</span>
        </div>
        <h3 class="dx-display" style="margin:0;font-size:clamp(2rem,4.5vw,3.5rem);line-height:0.96;">${escapeHtml(
          heroTitle
        )}</h3>
        <div style="font-size:16px;font-weight:500;color:#fff;">${escapeHtml(
          heroItem.artists || ""
        )}</div>
        ${
          heroItem.album
            ? `<div class="dx-mono-muted">${escapeHtml(heroItem.album)}</div>`
            : ""
        }
        <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:6px;">
          ${
            heroItem.appleMusicUrl
              ? `<a href="${escapeHtml(
                  heroItem.appleMusicUrl
                )}" target="_blank" rel="noopener noreferrer" class="dx-btn-red">APPLE MUSIC ↗</a>`
              : ""
          }
          ${
            heroItem.spotifyUrl
              ? `<a href="${escapeHtml(
                  heroItem.spotifyUrl
                )}" target="_blank" rel="noopener noreferrer" class="dx-btn-primary">SPOTIFY ↗</a>`
              : ""
          }
          ${
            heroItem.youtubeUrl
              ? `<a href="${escapeHtml(
                  heroItem.youtubeUrl
                )}" target="_blank" rel="noopener noreferrer" class="dx-outline-btn">YOUTUBE ↗</a>`
              : ""
          }
        </div>
      </div>
    `;
    heroCard.querySelector(".dx-release-hero-art").addEventListener("click", () => {
      openReleaseModal(heroItem);
    });
    const heroReact = buildReactionsBar(heroItem.id);
    heroReact.classList.add("is-inline");
    heroCard.querySelector(".dx-release-hero-body").appendChild(heroReact);
    container.appendChild(heroCard);

    if (filtered.length > 1) {
      const grid = document.createElement("div");
      grid.className = "dx-release-grid";
      filtered.slice(1).forEach((item, idx) => {
        const titleText =
          typeof item.title === "string" ? item.title : loc(item.title, state.lang);
        const roleLabel = loc(item.role, state.lang);
        const card = document.createElement("article");
        card.className = "dx-release-card";
        card.innerHTML = `
          <button type="button" class="dx-release-cover" aria-label="${escapeHtml(titleText)}">
            <img src="${escapeHtml(item.image)}" alt="${escapeHtml(
          titleText
        )}" loading="lazy" decoding="async" />
            <span class="dx-release-idx">(${String(idx + 2).padStart(2, "0")})</span>
            <span class="dx-badge-tag ${
              item.category === "release" ? "is-red" : "is-muted"
            } dx-release-role">${escapeHtml(roleLabel)}</span>
          </button>
          <div class="dx-release-body">
            <div class="dx-mono-muted">${escapeHtml(item.date || "")}</div>
            <h3 class="dx-release-title"><button type="button" class="dx-release-title-btn">${escapeHtml(
              titleText
            )}</button></h3>
            <div class="dx-release-artists">${escapeHtml(item.artists || "")}</div>
            ${item.album ? `<div class="dx-release-album">${escapeHtml(item.album)}</div>` : ""}
            <div class="dx-release-links">
              ${
                item.appleMusicUrl
                  ? `<a href="${escapeHtml(
                      item.appleMusicUrl
                    )}" target="_blank" rel="noopener noreferrer">Apple Music ↗</a>`
                  : ""
              }
              ${
                item.spotifyUrl
                  ? `<a href="${escapeHtml(
                      item.spotifyUrl
                    )}" target="_blank" rel="noopener noreferrer">Spotify ↗</a>`
                  : ""
              }
              ${
                item.youtubeUrl
                  ? `<a href="${escapeHtml(
                      item.youtubeUrl
                    )}" target="_blank" rel="noopener noreferrer">YouTube ↗</a>`
                  : ""
              }
            </div>
          </div>
        `;
        card.querySelector(".dx-release-cover").addEventListener("click", () => {
          openReleaseModal(item);
        });
        card.querySelector(".dx-release-title-btn").addEventListener("click", () => {
          openReleaseModal(item);
        });
        grid.appendChild(card);
      });
      container.appendChild(grid);
    }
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
        <div class="dx-section-kicker"><span class="dx-index">${
          state.lang === "vi" ? "(THƯ VIỆN ẢNH)" : "(GALLERY)"
        }</span><span class="dx-mono-muted">— ${allGallery.length} ${
      state.lang === "vi" ? "ẢNH" : "FRAMES"
    }</span></div>
        <h2 class="dx-page-title">${
          state.lang === "vi"
            ? 'THƯ VIỆN <em class="dx-serif-accent">dũng d.x</em>'
            : 'GALLERY <em class="dx-serif-accent">dũng d.x</em>'
        }</h2>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="dx-filter-btn ${state.galleryMode === "grid" ? "is-active" : ""}" data-mode="grid">${
      state.lang === "vi" ? "CUỘN PARALLAX" : "SCROLL PARALLAX"
    }</button>
        <button type="button" class="dx-filter-btn ${state.galleryMode === "canvas" ? "is-active" : ""}" data-mode="canvas">${
      state.lang === "vi" ? "KHÔNG GIAN 2D" : "2D CANVAS"
    }</button>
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
      {
        id: "all",
        label: `${state.lang === "vi" ? "Tất cả" : "All"} (${allGallery.length})`,
      },
      {
        id: "dx",
        label: `${state.lang === "vi" ? "Ảnh D.x" : "D.x Photos"} (${
          allGallery.filter((x) => x.collection === "dx").length
        })`,
      },
      {
        id: "ang",
        label: `${state.lang === "vi" ? "Ảng" : "Ang"} (${
          allGallery.filter((x) => x.collection === "ang").length
        })`,
      },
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
      vp.setAttribute(
        "aria-label",
        state.lang === "vi"
          ? "Không gian ảnh 2D, kéo chuột hoặc dùng phím mũi tên để khám phá"
          : "2D photo space, drag or use arrow keys to explore"
      );
      vp.innerHTML = `<div class="dx-spatial-hud">${
        state.lang === "vi"
          ? "KÉO ĐỂ KHÁM PHÁ · PHÍM MŨI TÊN · CLICK ĐỂ PHÓNG TO"
          : "DRAG TO EXPLORE · ARROW KEYS · CLICK TO ZOOM"
      }</div><div class="dx-spatial-stage"></div>`;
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
      const subWrap = document.createElement("div");
      subWrap.className = "dx-lw-sub-wrap";
      subWrap.innerHTML = `<div class="dx-lw-stage"></div>`;
      container.appendChild(subWrap);
      cleanupSubGallery = initLanyardWorkGallery(
        subWrap.querySelector(".dx-lw-stage"),
        filtered,
        {
          headEl: null,
          ambientSwap: false,
          maxVisible: filtered.length,
          onCardClick: openPhotoLightbox,
        }
      );
    }
    return;
  }

  if (route === "/about") {
    const hdr = document.createElement("div");
    hdr.className = "dx-page-header";
    hdr.innerHTML = `
      <div>
        <span class="dx-index">${state.lang === "vi" ? "(GIỚI THIỆU)" : "(ABOUT)"}</span>
        <h2 class="dx-page-title" style="margin-top:6px;">DŨNG <em class="dx-serif-accent">d.x</em></h2>
      </div>
    `;
    container.appendChild(hdr);

    const socials = data.artist?.socials || [];
    const spread = document.createElement("div");
    spread.className = "dx-about-spread";
    spread.innerHTML = `
      <div class="dx-about-photo">
        <img src="/assets/images/portrait-dx.jpg" alt="Dũng D.x" />
      </div>
      <div class="dx-panel" style="justify-content:space-between;gap:24px;">
        <div>
          <div class="dx-split-badge" style="margin-bottom:24px;">
            <span class="dx-split-badge-red">168 STUDIO</span>
            <span class="dx-split-badge-black">HO CHI MINH CITY</span>
          </div>
          <table class="dx-spec-table" style="margin-top:0;">
            <tbody>
              <tr><th>${state.lang === "vi" ? "NGHỆ SĨ" : "ARTIST"}</th><td>Dũng D.x</td></tr>
              <tr><th>STUDIO</th><td>168 Studio</td></tr>
              <tr><th>${state.lang === "vi" ? "LIÊN HỆ" : "CONTACT"}</th><td>${escapeHtml(
      data.legal?.contactEmail || "168studiodx@gmail.com"
    )}</td></tr>
            </tbody>
          </table>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          ${socials
            .map(
              (s) =>
                `<a href="${escapeHtml(
                  s.url
                )}" target="_blank" rel="noopener noreferrer" class="dx-filter-btn" style="text-decoration:none;">${escapeHtml(
                  s.id.toUpperCase()
                )} ↗</a>`
            )
            .join("")}
        </div>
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
        <span class="dx-index">${state.lang === "vi" ? "(LỊCH DIỄN)" : "(TOUR)"}</span>
        <h2 class="dx-page-title" style="margin-top:6px;">${
          state.lang === "vi"
            ? 'LỊCH <em class="dx-serif-accent">diễn</em>'
            : 'TOUR <em class="dx-serif-accent">dates</em>'
        }</h2>
      </div>
    `;
    container.appendChild(hdr);

    const events = data.tour?.events || [];
    if (events.length > 0) {
      const tgrid = document.createElement("div");
      tgrid.className = "dx-grid-2";
      tgrid.style.marginBottom = "24px";
      events.forEach((ev, idx) => {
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
    } else {
      const stage = document.createElement("div");
      stage.className = "dx-tour-empty-stage";
      stage.innerHTML = `
        <span class="dx-index">${state.lang === "vi" ? "(TRẠNG THÁI)" : "(STATUS)"}</span>
        <div class="dx-display" style="font-size:clamp(2.2rem,6vw,4.5rem);line-height:0.95;">${escapeHtml(
          loc(data.tour?.headline, state.lang) ||
            (state.lang === "vi" ? "CHƯA CÓ LỊCH DIỄN" : "NO TOUR DATES YET")
        )}</div>
      `;
      stage.appendChild(buildWaitlistForm("tour", state.lang === "vi" ? "Nhận thông báo" : "Notify me"));
      container.appendChild(stage);
    }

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
        <div class="dx-section-kicker"><span class="dx-index">${
          state.lang === "vi" ? "(TÀI KHOẢN)" : "(ACCOUNT)"
        }</span><span class="dx-mono-muted">— MY WORLD</span></div>
        <h2 class="dx-page-title">${
          state.lang === "vi"
            ? 'TÀI KHOẢN <em class="dx-serif-accent">của tôi</em>'
            : 'MY <em class="dx-serif-accent">account</em>'
        }</h2>
      </div>
      <a href="/orders" class="dx-btn-red" data-route="/orders">${
        state.lang === "vi" ? "ĐƠN HÀNG CỦA TÔI →" : "MY ORDERS →"
      }</a>
    `;
    hdr.querySelector("[data-route]")?.addEventListener("click", (e) => {
      e.preventDefault();
      navigate("/orders");
    });
    container.appendChild(hdr);

    if (!state.user) {
      const authCard = document.createElement("div");
      authCard.className = "dx-panel";
      authCard.style.maxWidth = "480px";
      authCard.innerHTML = `
        <div class="dx-index" style="margin-bottom:8px;">${
          state.lang === "vi" ? "TÀI KHOẢN" : "ACCOUNT"
        }</div>
        <h3 class="dx-card-heading" style="margin-bottom:8px;">${
          state.lang === "vi" ? "Đăng nhập Google" : "Google Sign-In"
        }</h3>
        <p class="dx-card-text" style="margin-bottom:14px;">${
          state.lang === "vi"
            ? "Đăng nhập Google để cài đặt họ tên, số điện thoại, địa chỉ và xem đơn hàng."
            : "Sign in with Google to save your name, phone, address, and view orders."
        }</p>
        ${
          state.googleConfigured
            ? `<a href="/api/auth/google?returnTo=/my" class="dx-btn-primary" style="width:100%;">${
                state.lang === "vi" ? "Tiếp tục với Google" : "Continue with Google"
              }</a>`
            : `<div class="dx-status-msg">${
                state.lang === "vi"
                  ? "Google OAuth chưa cấu hình."
                  : "Google OAuth is not configured."
              }</div>`
        }
      `;
      container.appendChild(authCard);
    } else {
      const isVi = state.lang === "vi";
      const grid = document.createElement("div");
      grid.className = "dx-grid-2";

      const authCard = document.createElement("div");
      authCard.className = "dx-panel";
      authCard.innerHTML = `
        <div class="dx-index" style="margin-bottom:10px;">${
          isVi ? "ĐÃ ĐĂNG NHẬP" : "SIGNED IN"
        }</div>
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:16px;">
          ${
            state.user.avatar
              ? `<img src="${escapeHtml(
                  state.user.avatar
                )}" alt="" style="width:44px;height:44px;border-radius:9999px;object-fit:cover;border:1px solid var(--dx-accent);" />`
              : ""
          }
          <div>
            <h3 class="dx-card-heading" id="my-card-name">${escapeHtml(
              state.user.displayName
            )}</h3>
            <p class="dx-card-text" style="margin:0;">${escapeHtml(state.user.email)}</p>
          </div>
        </div>
        <button type="button" id="dx-logout-btn" class="dx-outline-btn" style="align-self:flex-start;">${
          isVi ? "Đăng xuất" : "Sign out"
        }</button>
      `;
      authCard.querySelector("#dx-logout-btn").addEventListener("click", async () => {
        await api.postAuth({ action: "logout" });
        state.user = null;
        renderSubpage("/my");
      });

      const profileForm = document.createElement("form");
      profileForm.className = "dx-panel";
      profileForm.innerHTML = `
        <div class="dx-index" style="margin-bottom:14px;">${
          isVi ? "THÔNG TIN CƠ BẢN" : "BASIC INFORMATION"
        }</div>
        <div class="dx-field">
          <label for="my-name">${isVi ? "Họ và tên *" : "Full name *"}</label>
          <input id="my-name" class="dx-input" required minlength="2" maxlength="100" placeholder="${
            isVi ? "Nguyễn Văn A" : "Full name"
          }" value="${escapeHtml(state.user.displayName || "")}" />
        </div>
        <div class="dx-grid-2" style="gap:14px;">
          <div class="dx-field">
            <label for="my-phone">${isVi ? "Số điện thoại" : "Phone number"}</label>
            <input id="my-phone" class="dx-input" type="tel" maxlength="20" placeholder="0901234567" value="${escapeHtml(
              state.user.phone || ""
            )}" />
          </div>
          <div class="dx-field">
            <label for="my-province">${isVi ? "Tỉnh / Thành phố" : "Province / City"}</label>
            <input id="my-province" class="dx-input" maxlength="100" placeholder="${
              isVi ? "TP. Hồ Chí Minh" : "Ho Chi Minh City"
            }" value="${escapeHtml(state.user.province || "")}" />
          </div>
        </div>
        <div class="dx-field">
          <label for="my-address">${isVi ? "Địa chỉ" : "Address"}</label>
          <input id="my-address" class="dx-input" maxlength="300" placeholder="${
            isVi ? "Số nhà, đường, phường/xã" : "Street, ward, district"
          }" value="${escapeHtml(state.user.address || "")}" />
        </div>
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:4px;">
          <button type="submit" id="my-profile-save" class="dx-btn-red">${
            isVi ? "LƯU THÔNG TIN" : "SAVE PROFILE"
          }</button>
          <div id="my-profile-status" role="status" aria-live="polite"></div>
        </div>
      `;

      profileForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const saveBtn = profileForm.querySelector("#my-profile-save");
        const statusEl = profileForm.querySelector("#my-profile-status");
        const displayName = profileForm.querySelector("#my-name").value.trim();
        const phone = profileForm.querySelector("#my-phone").value.trim();
        const province = profileForm.querySelector("#my-province").value.trim();
        const address = profileForm.querySelector("#my-address").value.trim();

        saveBtn.disabled = true;
        statusEl.className = "dx-mono-muted";
        statusEl.textContent = isVi ? "Đang lưu..." : "Saving...";

        try {
          const res = await api.postAuth({
            action: "updateProfile",
            displayName,
            phone,
            province,
            address,
          });
          state.user = res.user;
          try {
            localStorage.setItem(
              "dx_checkout_profile_v1",
              JSON.stringify({
                name: res.user.displayName,
                phone: res.user.phone,
                email: res.user.email,
                province: res.user.province,
                address: res.user.address,
              })
            );
          } catch {}
          const cardName = authCard.querySelector("#my-card-name");
          if (cardName) cardName.textContent = res.user.displayName;
          statusEl.className = "dx-status-msg";
          statusEl.textContent = isVi ? "Đã lưu thông tin." : "Profile saved.";
        } catch (err) {
          statusEl.className = "dx-status-msg is-error";
          statusEl.textContent =
            err.message || (isVi ? "Không thể lưu thông tin." : "Could not save profile.");
        } finally {
          saveBtn.disabled = false;
        }
      });

      grid.appendChild(authCard);
      grid.appendChild(profileForm);
      container.appendChild(grid);
    }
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

  const cartBtn = document.getElementById("dx-cart-open-btn");
  if (cartBtn) cartBtn.hidden = !isShopRoute(target);

  const homeView = document.getElementById("dx-home-view");
  const subView = document.getElementById("dx-subpage-view");

  if (target === "/") {
    if (cleanupSubGallery) {
      cleanupSubGallery();
      cleanupSubGallery = null;
    }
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
    if (cleanupHomeGallery) {
      cleanupHomeGallery();
      cleanupHomeGallery = null;
    }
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
      openModal(state.lang === "vi" ? "PHÁP LÝ" : "LEGAL", async (body) => {
        body.innerHTML = `<p class="dx-card-text">${
          state.lang === "vi" ? "Đang tải..." : "Loading..."
        }</p>`;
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

  document.querySelectorAll("[data-set-lang]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextLang = btn.getAttribute("data-set-lang") === "en" ? "en" : "vi";
      if (state.lang === nextLang) return;
      state.lang = nextLang;
      writeJsonStorage(LANG_KEY, state.lang);
      syncLangUI();
      if (state.route === "/") hydrateHome();
      else renderSubpage(state.route);
      announce(state.lang === "vi" ? "Đã chuyển sang Tiếng Việt" : "Switched to English");
    });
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
    openModal(state.lang === "vi" ? "CÀI ĐẶT COOKIE" : "COOKIE SETTINGS", (body) => {
      body.innerHTML = `
        <p class="dx-card-text" style="margin-bottom:14px;">${
          state.lang === "vi"
            ? "Cookie thiết yếu luôn được bật để giỏ hàng và phiên làm việc hoạt động ổn định."
            : "Essential cookies stay enabled so your cart and login session work reliably."
        }</p>
        <button type="button" id="ck-save" class="dx-btn-red">${
          state.lang === "vi" ? "ĐỒNG Ý &amp; ĐÓNG" : "ALLOW &amp; CLOSE"
        }</button>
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
  const savedLang = readJsonStorage(LANG_KEY, "vi");
  state.lang = savedLang === "en" ? "en" : "vi";
  state.notifsRead = Boolean(readJsonStorage(NOTIF_READ_KEY, false));
  syncLangUI();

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
