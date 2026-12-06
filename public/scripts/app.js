(function () {
  "use strict";

  var CONSENT_STORAGE_KEY = "dx_cookie_consent_v1";
  var LANG_STORAGE_KEY = "dx_lang_v1";
  var SAVED_STORAGE_KEY = "dx_saved_content_v1";
  var NOTIF_READ_KEY = "dx_notif_read_v1";

  var state = {
    lang: "vi",
    route: "/",
    contentFilter: "all",
    shopCategory: "all",
    siteData: null,
    user: null,
    googleConfigured: true,
    cart: { items: [], subtotalVnd: 0, totalQuantity: 0 },
    orders: [],
    savedIds: [],
    notifsRead: false,
    lastTriggerEl: null,
  };

  var I18N = {
    en: {
      home: "HOME",
      content: "CONTENT",
      tour: "TOUR",
      shop: "SHOP",
      aboutArtist: "About Artist",
      logIn: "Sign in with Google",
      latestRelease: "LATEST RELEASE",
      comingSoon: "Coming Soon",
      notifyMe: "Notify Me",
      cart: "Cart",
      checkout: "Checkout",
      addToCart: "Add to Cart",
      emptyCart: "Your shopping cart is empty.",
      all: "All",
      music: "Music",
      video: "Video",
      gallery: "Gallery",
      saveItem: "Save",
      savedItem: "Saved",
      viewDetails: "View",
      tourTitle: "TOUR & LIVE SHOWS",
      shopTitle: "OFFICIAL SHOP",
      contentTitle: "CONTENT & RELEASES",
      aboutTitle: "ABOUT Dũng D.x",
      myTitle: "MY ACCOUNT",
      notifications: "Notifications",
      markRead: "Mark all as read",
      signOut: "Sign Out",
      cookieTitle: "Cookie Settings",
      allowAll: "Allow all cookies",
      savePrefs: "Save preferences",
      exploreTitle: "EXPLORE Dũng D.x's WORLD",
    },
    vi: {
      home: "TRANG CHỦ",
      content: "NỘI DUNG",
      tour: "TOUR",
      shop: "CỬA HÀNG",
      aboutArtist: "Giới thiệu",
      logIn: "Đăng nhập Google",
      latestRelease: "PHÁT HÀNH MỚI NHẤT",
      comingSoon: "Sắp ra mắt",
      notifyMe: "Nhận thông báo",
      cart: "Giỏ hàng",
      checkout: "Đặt hàng",
      addToCart: "Thêm vào giỏ",
      emptyCart: "Giỏ hàng đang trống.",
      all: "Tất cả",
      music: "Âm nhạc",
      video: "Video",
      gallery: "Hình ảnh",
      saveItem: "Lưu",
      savedItem: "Đã lưu",
      viewDetails: "Xem chi tiết",
      tourTitle: "LỊCH DIỄN & TOUR",
      shopTitle: "CỬA HÀNG CHÍNH THỨC",
      contentTitle: "NỘI DUNG & PHÁT HÀNH",
      aboutTitle: "GIỚI THIỆU",
      myTitle: "TÀI KHOẢN CỦA TÔI",
      notifications: "Thông báo",
      markRead: "Đánh dấu đã đọc",
      signOut: "Đăng xuất",
      cookieTitle: "Cài đặt Cookie",
      allowAll: "Chấp nhận tất cả",
      savePrefs: "Lưu tùy chọn",
      exploreTitle: "KHÁM PHÁ THẾ GIỚI Dũng D.x",
    },
  };

  function t(key) {
    var dict = I18N[state.lang] || I18N.en;
    return dict[key] || I18N.en[key] || key;
  }

  function loc(val) {
    if (!val) return "";
    if (typeof val === "string") return val;
    return val[state.lang] || val.en || val.vi || "";
  }

  function formatVnd(amount) {
    return new Intl.NumberFormat("vi-VN").format(Number(amount) || 0) + " ₫";
  }

  function announce(msg) {
    var live = document.getElementById("a11y-live-region");
    if (!live) return;
    live.textContent = "";
    window.setTimeout(function () {
      live.textContent = msg;
    }, 30);
  }

  function unlockBodyScroll() {
    document.documentElement.style.overflowY = "";
    document.body.style.overflowY = "auto";
    document.body.style.overflowX = "hidden";
  }

  function readStorageJson(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeStorageJson(key, val) {
    try {
      window.localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {}
  }

  /* Cookie Consent */
  function getCookieBannerElements() {
    return {
      sheet: document.querySelector(".CookieCustomBottomSheet_bottomSheet__OI4OF"),
      dim: document.querySelector(".CookieCustomBottomSheet_dim__0i4Mx"),
    };
  }

  function hideCookieBanner() {
    var els = getCookieBannerElements();
    if (els.sheet) {
      els.sheet.classList.add("stm-cookie-hidden");
      els.sheet.setAttribute("aria-hidden", "true");
    }
    if (els.dim) {
      els.dim.classList.add("stm-cookie-hidden");
      els.dim.setAttribute("aria-hidden", "true");
    }
    unlockBodyScroll();
  }

  function showCookieBanner() {
    var els = getCookieBannerElements();
    if (els.sheet) {
      els.sheet.classList.remove("stm-cookie-hidden");
      els.sheet.removeAttribute("aria-hidden");
    }
    if (els.dim) {
      els.dim.classList.remove("stm-cookie-hidden");
      els.dim.removeAttribute("aria-hidden");
    }
  }

  function readLocalConsent() {
    var stored = readStorageJson(CONSENT_STORAGE_KEY, null);
    if (stored) return stored;
    var match = document.cookie.match(/(?:^|;\s*)stm_cookie_consent=([^;]+)/);
    if (match) {
      try {
        return JSON.parse(decodeURIComponent(match[1]));
      } catch (_) {}
    }
    return null;
  }

  async function saveConsent(prefs) {
    var payload = {
      necessary: true,
      analytics: Boolean(prefs && prefs.analytics),
      personalization: Boolean(prefs && prefs.personalization),
      updatedAt: new Date().toISOString(),
    };
    writeStorageJson(CONSENT_STORAGE_KEY, payload);
    document.cookie =
      "stm_cookie_consent=" +
      encodeURIComponent(JSON.stringify(payload)) +
      "; Path=/; Max-Age=31536000; SameSite=Lax";
    hideCookieBanner();
    announce("Cookie preferences saved.");
    try {
      await fetch("/api/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch (_) {}
  }

  async function syncConsentState() {
    if (readLocalConsent()) {
      hideCookieBanner();
      return;
    }
    unlockBodyScroll();
    try {
      var res = await fetch("/api/consent");
      if (res.ok) {
        var data = await res.json();
        if (data && data.consented && data.preferences) {
          writeStorageJson(CONSENT_STORAGE_KEY, data.preferences);
          hideCookieBanner();
          return;
        }
      }
    } catch (_) {}
    showCookieBanner();
  }

  /* Data Loaders */
  async function loadSiteData() {
    if (state.siteData) return state.siteData;
    var res = await fetch("/api/site-data");
    if (!res.ok) throw new Error("Failed to load site data");
    var json = await res.json();
    state.siteData = json.data;
    return state.siteData;
  }

  async function refreshSession() {
    try {
      var res = await fetch("/api/auth");
      if (!res.ok) return null;
      var data = await res.json();
      state.user = data.authenticated ? data.user : null;
      state.googleConfigured = Boolean(data.googleConfigured);
      updateHeaderAuthUI();
      if (state.route === "/my") {
        renderSubpage("/my");
      }
      return state.user;
    } catch (_) {
      return null;
    }
  }

  async function refreshCart() {
    try {
      var res = await fetch("/api/cart");
      if (!res.ok) return;
      var data = await res.json();
      if (data.cart) state.cart = data.cart;
      if (Array.isArray(data.orders)) state.orders = data.orders;
      updateCartBadge();
    } catch (_) {}
  }

  function updateCartBadge() {
    var shopCartBtn = document.getElementById("dx-shop-cart-btn");
    if (shopCartBtn) {
      shopCartBtn.textContent = "Go to " + t("cart") + " (" + (state.cart.totalQuantity || 0) + ") ›";
    }
  }

  function updateHeaderAuthUI() {
    document.querySelectorAll("button[data-stm-auth-btn]").forEach(function (btn) {
      if (state.user) {
        btn.hidden = true;
        btn.style.display = "none";
      } else {
        btn.hidden = false;
        btn.style.display = "";
        var textEl = btn.querySelector("._textContent_cdqo8_204") || btn;
        textEl.textContent = t("logIn");
      }
    });
    document.querySelectorAll("button[data-dx-about-btn]").forEach(function (btn) {
      var textEl = btn.querySelector("._textContent_cdqo8_204") || btn;
      textEl.textContent = t("aboutArtist");
    });

    var myLink = document.querySelector('a[data-testid="common-gnb-submenu-my"]');
    if (myLink) {
      myLink.setAttribute("aria-controls", "dx-account-popover");
      var wrap = myLink.querySelector("._wrapper_173e8_1");
      if (wrap) {
        var existingAvatar = wrap.querySelector(".dx-header-avatar");
        var svgIcon = wrap.querySelector("svg");
        if (state.user && state.user.avatar) {
          if (svgIcon) svgIcon.style.display = "none";
          if (!existingAvatar) {
            existingAvatar = document.createElement("img");
            existingAvatar.className = "dx-header-avatar";
            wrap.appendChild(existingAvatar);
          }
          existingAvatar.src = state.user.avatar;
          existingAvatar.alt = state.user.displayName || "Tài khoản";
        } else {
          if (existingAvatar) existingAvatar.remove();
          if (svgIcon) svgIcon.style.display = "";
        }
      }
    }

    var pop = document.getElementById("dx-account-popover");
    if (pop && !pop.hidden) {
      renderAccountPopover();
    }
  }

  function updateNotificationBadge() {
    var notifLink = document.querySelector('a[data-highlight-sub-type="NOTIFICATION"]');
    if (!notifLink) return;
    var wrap = notifLink.querySelector("._wrapper_173e8_1");
    if (!wrap) return;
    wrap.style.position = "relative";
    var dot = wrap.querySelector(".dx-notif-dot");
    if (!state.notifsRead) {
      if (!dot) {
        dot = document.createElement("span");
        dot.className = "dx-notif-dot";
        dot.setAttribute("aria-hidden", "true");
        wrap.appendChild(dot);
      }
    } else if (dot) {
      dot.remove();
    }
  }

  /* Accessible Modal Dialog */
  function getModalEls() {
    return {
      backdrop: document.getElementById("stm-modal-backdrop"),
      dialog: document.getElementById("stm-modal-dialog"),
      title: document.getElementById("stm-modal-title"),
      body: document.getElementById("stm-modal-body"),
      closeBtn: document.getElementById("stm-modal-close"),
    };
  }

  function getFocusable(root) {
    return Array.prototype.slice.call(
      root.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    );
  }

  function closeModal() {
    var m = getModalEls();
    if (!m.backdrop || m.backdrop.hidden) return;
    m.backdrop.hidden = true;
    m.body.innerHTML = "";
    unlockBodyScroll();
    if (state.lastTriggerEl && typeof state.lastTriggerEl.focus === "function") {
      state.lastTriggerEl.focus();
    }
    state.lastTriggerEl = null;
  }

  function openModal(titleText, renderFn, triggerEl) {
    var m = getModalEls();
    if (!m.backdrop) return;
    state.lastTriggerEl = triggerEl || document.activeElement;
    m.title.textContent = titleText;
    m.body.innerHTML = "";
    renderFn(m.body);
    m.backdrop.hidden = false;
    document.body.style.overflowY = "hidden";
    window.setTimeout(function () {
      var focusables = getFocusable(m.dialog);
      if (focusables.length > 0) focusables[0].focus();
      else m.closeBtn.focus();
    }, 10);
  }

  function closeAccountPopover() {
    var pop = document.getElementById("dx-account-popover");
    if (!pop || pop.hidden) return;
    pop.hidden = true;
    var myLink = document.querySelector('a[data-testid="common-gnb-submenu-my"]');
    if (myLink) myLink.setAttribute("aria-expanded", "false");
  }

  async function performLogout() {
    try {
      await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
    } catch (_) {}
    state.user = null;
    closeAccountPopover();
    updateHeaderAuthUI();
    if (state.route === "/my") renderSubpage("/my");
    announce("Đã đăng xuất.");
  }

  function buildProfileForm(prefix) {
    var form = document.createElement("form");
    form.innerHTML =
      '<div class="stm-field"><label for="' +
      prefix +
      '-name">Họ và tên</label><input id="' +
      prefix +
      '-name" class="stm-input" required minlength="2" placeholder="Nguyễn Văn A"></div>' +
      '<div class="stm-field"><label for="' +
      prefix +
      '-phone">Số điện thoại</label><input id="' +
      prefix +
      '-phone" class="stm-input" type="tel" placeholder="0901234567"></div>' +
      '<div class="stm-field"><label for="' +
      prefix +
      '-address">Địa chỉ đặt hàng</label><input id="' +
      prefix +
      '-address" class="stm-input" placeholder="Số nhà, đường, quận/huyện, tỉnh/TP"></div>' +
      '<button type="submit" class="stm-btn-primary" style="width:100%;">Lưu thông tin</button>' +
      '<div id="' +
      prefix +
      '-prof-status" role="status" aria-live="polite"></div>';

    var nameIn = form.querySelector("#" + prefix + "-name");
    var phoneIn = form.querySelector("#" + prefix + "-phone");
    var addrIn = form.querySelector("#" + prefix + "-address");
    var statusEl = form.querySelector("#" + prefix + "-prof-status");

    if (state.user) {
      nameIn.value = state.user.displayName || "";
      phoneIn.value = state.user.phone || "";
      addrIn.value = state.user.address || "";
    }

    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      statusEl.className = "stm-status-msg";
      statusEl.textContent = "Đang lưu…";
      try {
        var res = await fetch("/api/auth", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "updateProfile",
            displayName: nameIn.value,
            phone: phoneIn.value,
            address: addrIn.value,
          }),
        });
        var data = await res.json();
        if (!res.ok) {
          statusEl.className = "stm-status-msg is-error";
          statusEl.textContent = data.error || "Không thể lưu thông tin.";
          return;
        }
        state.user = data.user;
        updateHeaderAuthUI();
        if (state.route === "/my" && prefix !== "my") {
          renderSubpage("/my");
        }
        statusEl.textContent = "Đã lưu thông tin đặt hàng!";
        announce("Đã lưu thông tin tài khoản.");
      } catch (_) {
        statusEl.className = "stm-status-msg is-error";
        statusEl.textContent = "Lỗi mạng. Vui lòng thử lại.";
      }
    });

    return form;
  }

  function renderAccountPopover() {
    var pop = document.getElementById("dx-account-popover");
    if (!pop) return;
    pop.innerHTML = "";

    var head = document.createElement("div");
    head.className = "dx-popover-head";

    var titleWrap = document.createElement("div");
    if (state.user) {
      titleWrap.className = "dx-profile-head";
      titleWrap.style.marginBottom = "0";
      if (state.user.avatar) {
        var av = document.createElement("img");
        av.className = "dx-avatar";
        av.style.width = "40px";
        av.style.height = "40px";
        av.src = state.user.avatar;
        av.alt = state.user.displayName || "Avatar";
        titleWrap.appendChild(av);
      }
      var meta = document.createElement("div");
      var nm = document.createElement("div");
      nm.style.fontWeight = "700";
      nm.style.fontSize = "14px";
      nm.style.color = "#ffffff";
      nm.textContent = state.user.displayName;
      var em = document.createElement("div");
      em.style.fontSize = "12px";
      em.style.color = "#9ca3af";
      em.textContent = state.user.email;
      meta.appendChild(nm);
      meta.appendChild(em);
      titleWrap.appendChild(meta);
    } else {
      var lbl = document.createElement("div");
      lbl.style.fontWeight = "700";
      lbl.style.fontSize = "15px";
      lbl.style.color = "#ffffff";
      lbl.textContent = "Tài khoản";
      titleWrap.appendChild(lbl);
    }

    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "stm-modal-close";
    closeBtn.style.width = "30px";
    closeBtn.style.height = "30px";
    closeBtn.setAttribute("aria-label", "Đóng menu tài khoản");
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", closeAccountPopover);

    head.appendChild(titleWrap);
    head.appendChild(closeBtn);
    pop.appendChild(head);

    if (!state.user) {
      var info = document.createElement("p");
      info.className = "dx-card-text";
      info.style.marginBottom = "14px";
      info.textContent = "Đăng nhập nhanh bằng tài khoản Google để thiết lập thông tin đặt hàng.";
      pop.appendChild(info);

      var gBtn = document.createElement("a");
      gBtn.href = "/api/auth/google?returnTo=" + encodeURIComponent(window.location.pathname || "/");
      gBtn.className = "dx-google-btn";
      gBtn.innerHTML =
        '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">' +
        '<path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"/>' +
        '<path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"/>' +
        '<path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"/>' +
        '<path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"/>' +
        "</svg><span>Tiếp tục với Google</span>";
      pop.appendChild(gBtn);
      return;
    }

    pop.appendChild(buildProfileForm("pop"));

    var actions = document.createElement("div");
    actions.className = "dx-popover-actions";

    var myBtn = document.createElement("button");
    myBtn.type = "button";
    myBtn.className = "stm-btn-secondary";
    myBtn.style.flex = "1";
    myBtn.textContent = "Đơn hàng & Đã lưu";
    myBtn.addEventListener("click", function () {
      closeAccountPopover();
      navigate("/my");
    });

    var logoutBtn = document.createElement("button");
    logoutBtn.type = "button";
    logoutBtn.className = "stm-btn-secondary";
    logoutBtn.textContent = t("signOut");
    logoutBtn.addEventListener("click", performLogout);

    actions.appendChild(myBtn);
    actions.appendChild(logoutBtn);
    pop.appendChild(actions);
  }

  function closeNotifPopover() {
    var pop = document.getElementById("dx-notif-popover");
    if (!pop || pop.hidden) return;
    pop.hidden = true;
    var notifLink = document.querySelector('a[data-testid="common-gnb-submenu-notification"]');
    if (notifLink) notifLink.setAttribute("aria-expanded", "false");
  }

  function closePopovers() {
    closeAccountPopover();
    closeNotifPopover();
  }

  function toggleAccountPopover(triggerEl) {
    closeNotifPopover();
    var pop = document.getElementById("dx-account-popover");
    if (!pop) return;
    if (!pop.hidden) {
      closeAccountPopover();
      return;
    }
    renderAccountPopover();
    pop.hidden = false;
    if (triggerEl) triggerEl.setAttribute("aria-expanded", "true");
    window.setTimeout(function () {
      var first = pop.querySelector("input, a, button");
      if (first) first.focus();
    }, 10);
  }

  async function renderNotifPopover() {
    var pop = document.getElementById("dx-notif-popover");
    if (!pop) return;
    pop.innerHTML = "";

    var head = document.createElement("div");
    head.className = "dx-popover-head";

    var title = document.createElement("div");
    title.style.fontWeight = "700";
    title.style.fontSize = "15px";
    title.style.color = "#ffffff";
    title.textContent = t("notifications");

    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "stm-modal-close";
    closeBtn.style.width = "30px";
    closeBtn.style.height = "30px";
    closeBtn.setAttribute("aria-label", "Đóng thông báo");
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", closeNotifPopover);

    head.appendChild(title);
    head.appendChild(closeBtn);
    pop.appendChild(head);

    var listWrap = document.createElement("div");
    listWrap.innerHTML = '<p class="dx-card-text">Đang tải thông báo…</p>';
    pop.appendChild(listWrap);

    try {
      var data = await loadSiteData();
      listWrap.innerHTML = "";
      (data.notifications || []).forEach(function (item) {
        var card = document.createElement("div");
        card.className = "stm-card";
        card.innerHTML =
          '<div class="stm-card-title">' +
          loc(item.title) +
          '</div><p style="margin:0 0 4px;font-size:13px;color:#d1d5db;">' +
          loc(item.body) +
          '</p><span style="font-size:11px;color:#9ca3af;">' +
          loc(item.category) +
          " · " +
          item.date +
          "</span>";
        listWrap.appendChild(card);
      });

      var actions = document.createElement("div");
      actions.className = "dx-popover-actions";
      var markBtn = document.createElement("button");
      markBtn.type = "button";
      markBtn.className = "stm-btn-secondary";
      markBtn.style.width = "100%";
      markBtn.textContent = state.notifsRead ? "Đã đọc tất cả" : t("markRead");
      markBtn.addEventListener("click", function () {
        state.notifsRead = true;
        writeStorageJson(NOTIF_READ_KEY, true);
        updateNotificationBadge();
        markBtn.textContent = "Đã đọc tất cả";
        announce("Đã đánh dấu tất cả thông báo là đã đọc.");
      });
      actions.appendChild(markBtn);
      pop.appendChild(actions);
    } catch (_) {
      listWrap.innerHTML = '<p class="dx-card-text">Không thể tải thông báo.</p>';
    }
  }

  function toggleNotifPopover(triggerEl) {
    closeAccountPopover();
    var pop = document.getElementById("dx-notif-popover");
    if (!pop) return;
    if (!pop.hidden) {
      closeNotifPopover();
      return;
    }
    pop.hidden = false;
    if (triggerEl) triggerEl.setAttribute("aria-expanded", "true");
    renderNotifPopover().then(function () {
      var first = pop.querySelector("button");
      if (first) first.focus();
    });
  }

  function setupModalListeners() {
    var m = getModalEls();
    document.addEventListener("click", function (e) {
      var accPop = document.getElementById("dx-account-popover");
      var myLink = document.querySelector('a[data-testid="common-gnb-submenu-my"]');
      if (accPop && !accPop.hidden && !accPop.contains(e.target) && (!myLink || !myLink.contains(e.target))) {
        closeAccountPopover();
      }
      var notifPop = document.getElementById("dx-notif-popover");
      var notifLink = document.querySelector('a[data-testid="common-gnb-submenu-notification"]');
      if (notifPop && !notifPop.hidden && !notifPop.contains(e.target) && (!notifLink || !notifLink.contains(e.target))) {
        closeNotifPopover();
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        var accPop = document.getElementById("dx-account-popover");
        if (accPop && !accPop.hidden) {
          closeAccountPopover();
          var myLink = document.querySelector('a[data-testid="common-gnb-submenu-my"]');
          if (myLink) myLink.focus();
        }
        var notifPop = document.getElementById("dx-notif-popover");
        if (notifPop && !notifPop.hidden) {
          closeNotifPopover();
          var notifLink = document.querySelector('a[data-testid="common-gnb-submenu-notification"]');
          if (notifLink) notifLink.focus();
        }
      }
    });
    if (!m.backdrop) return;
    m.closeBtn.addEventListener("click", closeModal);
    m.backdrop.addEventListener("click", function (e) {
      if (e.target === m.backdrop) closeModal();
    });
    document.addEventListener("keydown", function (e) {
      if (m.backdrop.hidden) return;
      if (e.key === "Escape") {
        e.preventDefault();
        closeModal();
        return;
      }
      if (e.key === "Tab") {
        var focusables = getFocusable(m.dialog);
        if (focusables.length === 0) return;
        var first = focusables[0];
        var last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    });
  }

  function openCookieSettingsModal(triggerEl) {
    var current = readLocalConsent() || { analytics: true, personalization: true };
    openModal(
      t("cookieTitle"),
      function (container) {
        var intro = document.createElement("p");
        intro.textContent =
          state.lang === "vi"
            ? "Quản lý tùy chọn quyền riêng tư cho Dũng D.x's World. Cookie thiết yếu luôn hoạt động để trang chạy ổn định."
            : "Manage your privacy preferences for Dũng D.x's World. Strictly necessary cookies remain active so the site works reliably.";
        container.appendChild(intro);

        function makeToggle(id, title, desc, checked, disabled) {
          var row = document.createElement("div");
          row.className = "stm-toggle-row";
          var textWrap = document.createElement("div");
          var lbl = document.createElement("label");
          lbl.setAttribute("for", id);
          lbl.style.fontWeight = "700";
          lbl.style.color = "#ffffff";
          lbl.style.display = "block";
          lbl.textContent = title;
          var sub = document.createElement("span");
          sub.style.fontSize = "12px";
          sub.style.color = "#b5b8bd";
          sub.textContent = desc;
          textWrap.appendChild(lbl);
          textWrap.appendChild(sub);

          var input = document.createElement("input");
          input.type = "checkbox";
          input.id = id;
          input.checked = checked;
          input.disabled = Boolean(disabled);
          row.appendChild(textWrap);
          row.appendChild(input);
          return { row: row, input: input };
        }

        var necessary = makeToggle(
          "cookie-necessary",
          state.lang === "vi" ? "Cookie thiết yếu" : "Strictly Necessary",
          state.lang === "vi"
            ? "Bắt buộc cho điều hướng, đăng nhập, giỏ hàng và lưu đồng ý."
            : "Required for navigation, sessions, cart, and saving consent.",
          true,
          true
        );
        var analytics = makeToggle(
          "cookie-analytics",
          state.lang === "vi" ? "Phân tích & Hiệu năng" : "Analytics & Performance",
          state.lang === "vi"
            ? "Đo lường độ ổn định và hiệu suất phát nội dung."
            : "Measures site reliability and media playback performance.",
          Boolean(current.analytics),
          false
        );
        var personalization = makeToggle(
          "cookie-personalization",
          state.lang === "vi" ? "Cá nhân hóa" : "Personalization",
          state.lang === "vi"
            ? "Ghi nhớ ngôn ngữ hiển thị và tùy chọn phát lại."
            : "Remembers display language and playback preferences.",
          Boolean(current.personalization),
          false
        );

        container.appendChild(necessary.row);
        container.appendChild(analytics.row);
        container.appendChild(personalization.row);

        var row = document.createElement("div");
        row.className = "stm-btn-row";

        var saveBtn = document.createElement("button");
        saveBtn.type = "button";
        saveBtn.className = "stm-btn-secondary";
        saveBtn.textContent = t("savePrefs");
        saveBtn.addEventListener("click", async function () {
          await saveConsent({
            analytics: analytics.input.checked,
            personalization: personalization.input.checked,
          });
          closeModal();
        });

        var allowAllBtn = document.createElement("button");
        allowAllBtn.type = "button";
        allowAllBtn.className = "stm-btn-primary";
        allowAllBtn.textContent = t("allowAll");
        allowAllBtn.addEventListener("click", async function () {
          await saveConsent({ analytics: true, personalization: true });
          closeModal();
        });

        row.appendChild(saveBtn);
        row.appendChild(allowAllBtn);
        container.appendChild(row);
      },
      triggerEl
    );
  }

  async function openTermsModal(slug, triggerEl) {
    openModal(
      "Loading…",
      function (container) {
        container.innerHTML = "<p>Fetching document…</p>";
      },
      triggerEl
    );
    try {
      var res = await fetch("/api/terms?slug=" + encodeURIComponent(slug));
      var json = await res.json();
      var doc = json.document;
      var m = getModalEls();
      m.title.textContent = doc.title;
      m.body.innerHTML = "";
      var meta = document.createElement("p");
      meta.style.color = "#b5b8bd";
      meta.style.fontSize = "12px";
      meta.textContent = "Effective date: " + doc.updatedAt;
      m.body.appendChild(meta);
      doc.sections.forEach(function (sec) {
        var card = document.createElement("div");
        card.className = "stm-card";
        var h = document.createElement("div");
        h.className = "stm-card-title";
        h.textContent = sec.heading;
        var p = document.createElement("p");
        p.style.margin = "0";
        p.textContent = sec.body;
        card.appendChild(h);
        card.appendChild(p);
        m.body.appendChild(card);
      });
    } catch (_) {}
  }

  function buildWaitlistForm(topic, buttonText) {
    var form = document.createElement("form");
    var field = document.createElement("div");
    field.className = "stm-field";
    var label = document.createElement("label");
    label.setAttribute("for", "waitlist-email-" + topic);
    label.textContent =
      state.lang === "vi" ? "Email nhận thông báo (" + topic + ")" : "Email address (" + topic + " updates)";
    var input = document.createElement("input");
    input.id = "waitlist-email-" + topic;
    input.type = "email";
    input.required = true;
    input.autocomplete = "email";
    input.placeholder = "you@example.com";
    input.className = "stm-input";
    if (state.user && state.user.email) input.value = state.user.email;
    field.appendChild(label);
    field.appendChild(input);
    form.appendChild(field);

    var submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "stm-btn-primary";
    submit.textContent = buttonText;
    form.appendChild(submit);

    var status = document.createElement("div");
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    form.appendChild(status);

    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      status.className = "stm-status-msg";
      status.textContent = state.lang === "vi" ? "Đang gửi…" : "Submitting…";
      try {
        var res = await fetch("/api/waitlist", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: input.value, topic: topic }),
        });
        var data = await res.json();
        if (!res.ok) {
          status.className = "stm-status-msg is-error";
          status.textContent = data.error || "Error";
          return;
        }
        status.textContent =
          (state.lang === "vi" ? "Đăng ký thành công! Mã xác nhận: " : data.message + " Ref: ") +
          data.confirmationId;
        input.value = "";
        announce(status.textContent);
      } catch (_) {
        status.className = "stm-status-msg is-error";
        status.textContent = "Network error.";
      }
    });
    return form;
  }

  function openSocialsModal(label, triggerEl) {
    openModal(
      label || "Dũng D.x Channels",
      function (container) {
        var p = document.createElement("p");
        p.textContent =
          state.lang === "vi"
            ? "Liên kết kênh chính thức đang được cập nhật trong config/artist.js. Đăng ký nhận thông báo khi phát hành!"
            : "Official channel URL can be configured in config/artist.js. Join the alert list below for launch updates.";
        container.appendChild(p);
        container.appendChild(buildWaitlistForm("general", t("notifyMe")));
      },
      triggerEl
    );
  }


  function openCartModal(triggerEl) {
    openModal(
      t("cart") + " (" + (state.cart.totalQuantity || 0) + ")",
      function (container) {
        function renderCartBody() {
          container.innerHTML = "";
          var items = state.cart.items || [];
          if (items.length === 0) {
            var p = document.createElement("p");
            p.textContent = t("emptyCart");
            container.appendChild(p);
            var goShop = document.createElement("button");
            goShop.type = "button";
            goShop.className = "stm-btn-primary";
            goShop.textContent = t("shopTitle");
            goShop.addEventListener("click", function () {
              closeModal();
              navigate("/shop");
            });
            container.appendChild(goShop);
            return;
          }

          items.forEach(function (item) {
            var card = document.createElement("div");
            card.className = "stm-card";
            card.style.display = "flex";
            card.style.justifyContent = "space-between";
            card.style.alignItems = "center";
            card.style.gap = "12px";

            var info = document.createElement("div");
            info.innerHTML =
              '<div class="stm-card-title">' +
              loc(item.name) +
              '</div><div style="font-size:12px;color:#9ca3af;">Size: ' +
              item.size +
              " · " +
              formatVnd(item.lineTotalVnd) +
              "</div>";

            var ctrl = document.createElement("div");
            ctrl.className = "dx-qty-ctrl";

            var minus = document.createElement("button");
            minus.type = "button";
            minus.className = "dx-qty-btn";
            minus.setAttribute("aria-label", "Decrease quantity");
            minus.textContent = "−";
            minus.addEventListener("click", async function () {
              await cartAction({
                action: "update",
                productId: item.productId,
                size: item.size,
                quantity: item.quantity - 1,
              });
              renderCartBody();
            });

            var qty = document.createElement("span");
            qty.textContent = String(item.quantity);

            var plus = document.createElement("button");
            plus.type = "button";
            plus.className = "dx-qty-btn";
            plus.setAttribute("aria-label", "Increase quantity");
            plus.textContent = "+";
            plus.addEventListener("click", async function () {
              await cartAction({
                action: "update",
                productId: item.productId,
                size: item.size,
                quantity: item.quantity + 1,
              });
              renderCartBody();
            });

            ctrl.appendChild(minus);
            ctrl.appendChild(qty);
            ctrl.appendChild(plus);
            card.appendChild(info);
            card.appendChild(ctrl);
            container.appendChild(card);
          });

          var totalRow = document.createElement("div");
          totalRow.style.display = "flex";
          totalRow.style.justifyContent = "space-between";
          totalRow.style.fontWeight = "800";
          totalRow.style.fontSize = "16px";
          totalRow.style.color = "#ffffff";
          totalRow.style.margin = "14px 0";
          totalRow.innerHTML =
            "<span>" +
            (state.lang === "vi" ? "Tổng cộng" : "Subtotal") +
            "</span><span>" +
            formatVnd(state.cart.subtotalVnd) +
            "</span>";
          container.appendChild(totalRow);

          var form = document.createElement("form");
          form.innerHTML =
            '<div class="stm-field"><label for="co-name">' +
            (state.lang === "vi" ? "Họ và tên" : "Full Name") +
            '</label><input id="co-name" class="stm-input" required value="' +
            (state.user ? state.user.displayName : "") +
            '"></div>' +
            '<div class="stm-field"><label for="co-email">Email</label><input id="co-email" type="email" class="stm-input" required value="' +
            (state.user ? state.user.email : "") +
            '"></div>' +
            '<div class="stm-field"><label for="co-phone">' +
            (state.lang === "vi" ? "Số điện thoại" : "Phone") +
            '</label><input id="co-phone" class="stm-input" required value="' +
            (state.user && state.user.phone ? state.user.phone : "") +
            '"></div>' +
            '<div class="stm-field"><label for="co-address">' +
            (state.lang === "vi" ? "Địa chỉ nhận hàng" : "Shipping Address") +
            '</label><input id="co-address" class="stm-input" required placeholder="Ho Chi Minh City, Viet Nam" value="' +
            (state.user && state.user.address ? state.user.address : "") +
            '"></div>' +
            '<button type="submit" class="stm-btn-primary">' +
            t("checkout") +
            '</button><div id="co-status" role="status" aria-live="polite"></div>';

          form.addEventListener("submit", async function (e) {
            e.preventDefault();
            var status = document.getElementById("co-status");
            status.className = "stm-status-msg";
            status.textContent = state.lang === "vi" ? "Đang xử lý đơn hàng…" : "Processing order…";
            try {
              var res = await fetch("/api/cart", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: "checkout",
                  customerName: document.getElementById("co-name").value,
                  email: document.getElementById("co-email").value,
                  phone: document.getElementById("co-phone").value,
                  address: document.getElementById("co-address").value,
                }),
              });
              var data = await res.json();
              if (!res.ok) {
                status.className = "stm-status-msg is-error";
                status.textContent = data.error || "Checkout failed.";
                return;
              }
              state.cart = data.cart;
              state.orders = data.orders || [];
              updateCartBadge();
              container.innerHTML =
                '<div class="stm-card"><div class="stm-card-title">' +
                (state.lang === "vi" ? "Đặt hàng thành công!" : "Order Confirmed!") +
                "</div><p>ID: <strong>" +
                data.order.orderId +
                "</strong> · " +
                formatVnd(data.order.subtotalVnd) +
                "</p></div>";
              announce("Order confirmed " + data.order.orderId);
            } catch (_) {
              status.className = "stm-status-msg is-error";
              status.textContent = "Network error.";
            }
          });
          container.appendChild(form);
        }
        renderCartBody();
      },
      triggerEl
    );
  }

  async function cartAction(payload) {
    var res = await fetch("/api/cart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      var data = await res.json();
      if (data.cart) state.cart = data.cart;
      if (Array.isArray(data.orders)) state.orders = data.orders;
      updateCartBadge();
    }
  }

  /* Subpages Rendering */
  function toggleSavedContent(id) {
    var idx = state.savedIds.indexOf(id);
    if (idx === -1) state.savedIds.push(id);
    else state.savedIds.splice(idx, 1);
    writeStorageJson(SAVED_STORAGE_KEY, state.savedIds);
  }

  function renderContentDetailModal(item, triggerEl) {
    openModal(
      loc(item.title),
      function (container) {
        var meta = document.createElement("div");
        meta.style.display = "flex";
        meta.style.flexWrap = "wrap";
        meta.style.alignItems = "center";
        meta.style.justifyContent = "space-between";
        meta.style.gap = "8px";
        meta.style.marginBottom = "16px";
        meta.innerHTML =
          '<span class="dx-index">#' +
          item.category.toUpperCase() +
          '</span><span class="dx-mono-muted">' +
          item.duration +
          " · " +
          item.date +
          "</span>";
        container.appendChild(meta);

        if (item.embedUrl) {
          var iframe = document.createElement("iframe");
          iframe.src = item.embedUrl;
          iframe.title = loc(item.title);
          iframe.style.width = "100%";
          iframe.style.minHeight = "260px";
          iframe.style.border = "1px solid rgba(255,255,255,0.08)";
          iframe.style.marginBottom = "16px";
          container.appendChild(iframe);
        } else {
          var img = document.createElement("img");
          img.src = item.image;
          img.alt = loc(item.title);
          img.style.width = "100%";
          img.style.border = "1px solid rgba(255,255,255,0.08)";
          img.style.marginBottom = "16px";
          container.appendChild(img);
        }

        var p = document.createElement("p");
        p.textContent = loc(item.summary);
        container.appendChild(p);

        var reactRow = document.createElement("div");
        reactRow.className = "dx-card-actions";
        reactRow.style.marginTop = "16px";

        var likeChip = document.createElement("button");
        likeChip.type = "button";
        likeChip.className = "dx-reaction-chip";
        likeChip.textContent = "♥ LIKE";
        likeChip.addEventListener("click", function () {
          likeChip.classList.toggle("is-active");
        });

        var isSaved = state.savedIds.indexOf(item.id) !== -1;
        var saveChip = document.createElement("button");
        saveChip.type = "button";
        saveChip.className = "dx-reaction-chip" + (isSaved ? " is-active" : "");
        saveChip.textContent = isSaved ? "★ " + t("savedItem") : "☆ " + t("saveItem");
        saveChip.addEventListener("click", function () {
          toggleSavedContent(item.id);
          var nowSaved = state.savedIds.indexOf(item.id) !== -1;
          saveChip.classList.toggle("is-active", nowSaved);
          saveChip.textContent = nowSaved ? "★ " + t("savedItem") : "☆ " + t("saveItem");
        });

        reactRow.appendChild(likeChip);
        reactRow.appendChild(saveChip);
        container.appendChild(reactRow);
      },
      triggerEl
    );
  }

  async function renderSubpage(route) {
    var container = document.getElementById("dx-subpage-view");
    if (!container) return;
    var data = await loadSiteData();
    container.innerHTML = "";

    if (route === "/contents") {
      var hdr = document.createElement("div");
      hdr.className = "dx-page-header";
      hdr.innerHTML =
        '<div><div class="dx-section-kicker"><span class="dx-index">(02)</span><span class="dx-mono-muted">— CONTENT ARCHIVE</span></div><h2 class="dx-page-title">' +
        'CONTENT <em class="dx-serif-accent">hub</em>' +
        '</h2><p class="dx-page-subtitle">' +
        (state.lang === "vi"
          ? "Âm nhạc, MV, hậu trường và bộ ảnh chính thức từ Dũng D.x."
          : "Music releases, visuals, studio sessions, and editorial photography from Dũng D.x.") +
        "</p></div>";
      container.appendChild(hdr);

      var filterBar = document.createElement("div");
      filterBar.className = "dx-filter-bar";
      ["all", "music", "video", "gallery"].forEach(function (cat) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "dx-filter-btn" + (state.contentFilter === cat ? " is-active" : "");
        b.textContent = t(cat);
        b.addEventListener("click", function () {
          state.contentFilter = cat;
          renderSubpage("/contents");
        });
        filterBar.appendChild(b);
      });
      container.appendChild(filterBar);

      var grid = document.createElement("div");
      grid.className = "dx-grid-3";
      data.contents
        .filter(function (c) {
          return state.contentFilter === "all" || c.category === state.contentFilter;
        })
        .forEach(function (item, idx) {
          var card = document.createElement("article");
          card.className = "dx-media-card";
          card.setAttribute("data-reveal", "");
          var isSaved = state.savedIds.indexOf(item.id) !== -1;
          var num = String(idx + 1).padStart(2, "0");

          card.innerHTML =
            '<div class="dx-thumb-wrap"><img class="dx-card-thumb" src="' +
            item.image +
            '" alt="' +
            loc(item.title) +
            '"></div><div class="dx-card-body"><div class="dx-card-meta"><span class="dx-card-idx">(' +
            num +
            ") · " +
            t(item.category) +
            "</span><span>" +
            item.date +
            '</span></div><h3 class="dx-card-heading">' +
            loc(item.title) +
            '</h3><p class="dx-card-text">' +
            loc(item.summary) +
            "</p></div>";

          var actions = document.createElement("div");
          actions.className = "dx-card-actions";

          var viewBtn = document.createElement("button");
          viewBtn.type = "button";
          viewBtn.className = "stm-btn-primary";
          viewBtn.textContent = t("viewDetails");
          viewBtn.addEventListener("click", function () {
            renderContentDetailModal(item, viewBtn);
          });

          var saveBtn = document.createElement("button");
          saveBtn.type = "button";
          saveBtn.className = "dx-reaction-chip" + (isSaved ? " is-active" : "");
          saveBtn.setAttribute("aria-pressed", isSaved ? "true" : "false");
          saveBtn.textContent = isSaved ? "★ " + t("savedItem") : "☆ " + t("saveItem");
          saveBtn.addEventListener("click", function () {
            toggleSavedContent(item.id);
            renderSubpage("/contents");
          });

          actions.appendChild(viewBtn);
          actions.appendChild(saveBtn);
          card.querySelector(".dx-card-body").appendChild(actions);
          grid.appendChild(card);
        });
      container.appendChild(grid);
      return;
    }

    if (route === "/tour") {
      var thdr = document.createElement("div");
      thdr.className = "dx-page-header";
      thdr.innerHTML =
        '<div><div class="dx-section-kicker"><span class="dx-index">(04)</span><span class="dx-mono-muted">— LIVE SCHEDULE</span></div><h2 class="dx-page-title">' +
        'TOUR <em class="dx-serif-accent">dates</em>' +
        '</h2><p class="dx-page-subtitle">' +
        loc(data.tour.description) +
        "</p></div>";
      container.appendChild(thdr);

      var tgrid = document.createElement("div");
      tgrid.className = "dx-grid-2";
      data.tour.events.forEach(function (ev, idx) {
        var card = document.createElement("article");
        card.className = "dx-tour-card";
        card.setAttribute("data-reveal", "");
        var num = String(idx + 1).padStart(2, "0");
        card.innerHTML =
          '<div class="dx-card-body"><div class="dx-card-meta"><span class="dx-card-idx">(' +
          num +
          ') · ' +
          loc(ev.status) +
          "</span><span>" +
          ev.date +
          '</span></div><h3 class="dx-card-heading">' +
          loc(ev.title) +
          '</h3><p class="dx-card-text">' +
          ev.city +
          " · " +
          ev.venue +
          "</p></div>";
        tgrid.appendChild(card);
      });
      container.appendChild(tgrid);

      var waitPanel = document.createElement("div");
      waitPanel.className = "dx-panel";
      waitPanel.style.marginTop = "24px";
      var wh = document.createElement("h3");
      wh.className = "dx-card-heading";
      wh.style.marginBottom = "12px";
      wh.textContent = state.lang === "vi" ? "Đăng ký danh sách chờ Pre-sale" : "Join Pre-sale Priority Waitlist";
      waitPanel.appendChild(wh);
      waitPanel.appendChild(buildWaitlistForm("tour", t("notifyMe")));
      container.appendChild(waitPanel);
      return;
    }

    if (route === "/shop") {
      var stage = document.createElement("div");
      stage.className = "dx-shop-stage";

      var inner = document.createElement("div");
      inner.className = "dx-shop-inner";

      var topBlock = document.createElement("div");

      var shopHdr = document.createElement("div");
      shopHdr.className = "dx-page-header";
      shopHdr.innerHTML =
        '<div><div class="dx-section-kicker"><span class="dx-index">(05)</span><span class="dx-mono-muted">— 168 STUDIO</span></div><h2 class="dx-page-title">OFFICIAL <em class="dx-serif-accent">merch</em></h2></div>';

      var openCartBtn = document.createElement("button");
      openCartBtn.id = "dx-shop-cart-btn";
      openCartBtn.type = "button";
      openCartBtn.className = "dx-go-cart-btn";
      openCartBtn.textContent = "Go to " + t("cart") + " (" + (state.cart.totalQuantity || 0) + ") ›";
      openCartBtn.addEventListener("click", function () {
        openCartModal(openCartBtn);
      });
      shopHdr.appendChild(openCartBtn);
      topBlock.appendChild(shopHdr);

      var tabsBar = document.createElement("div");
      tabsBar.className = "dx-shop-tabs";
      tabsBar.setAttribute("role", "tablist");
      tabsBar.setAttribute("aria-label", "Danh mục sản phẩm");

      var cats = data.shop.categories || [{ id: "all", label: { en: "All", vi: "Tất cả" } }];
      cats.forEach(function (cat) {
        var tab = document.createElement("button");
        tab.type = "button";
        tab.role = "tab";
        var active = state.shopCategory === cat.id;
        tab.className = "dx-shop-tab" + (active ? " is-active" : "");
        tab.setAttribute("aria-selected", active ? "true" : "false");
        tab.textContent = loc(cat.label);
        tab.addEventListener("click", function () {
          state.shopCategory = cat.id;
          renderSubpage("/shop");
        });
        tabsBar.appendChild(tab);
      });
      topBlock.appendChild(tabsBar);

      var filtered = (data.shop.items || []).filter(function (item) {
        return state.shopCategory === "all" || item.categoryId === state.shopCategory;
      });

      if (filtered.length === 0) {
        var empty = document.createElement("div");
        empty.className = "dx-shop-empty";
        empty.innerHTML = '<div class="dx-card-heading" style="margin-bottom:0;">Sắp ra mắt</div>';
        topBlock.appendChild(empty);
      } else {
        var sgrid = document.createElement("div");
        sgrid.className = "dx-merch-grid";
        filtered.forEach(function (item, idx) {
          var soldOut = item.inStock === false;
          var card = document.createElement("article");
          card.className = "dx-merch-card" + (soldOut ? " is-sold-out" : "");
          card.setAttribute("data-reveal", "");

          var thumbBtn = document.createElement("button");
          thumbBtn.type = "button";
          thumbBtn.className = "dx-merch-thumb-btn";
          thumbBtn.setAttribute("aria-label", "Xem chi tiết " + loc(item.name));
          thumbBtn.innerHTML =
            '<img class="dx-merch-thumb" src="' +
            item.image +
            '" alt="' +
            loc(item.name) +
            '">' +
            (soldOut ? '<span class="dx-soldout-stamp">SOLD OUT</span>' : "");

          var metaRow = document.createElement("div");
          metaRow.className = "dx-merch-meta-row";
          metaRow.innerHTML =
            '<span class="dx-merch-idx">(' +
            String(idx + 1).padStart(2, "0") +
            ')</span><span class="dx-merch-price">' +
            "đ" +
            new Intl.NumberFormat("en-US").format(item.priceVnd) +
            "</span>";

          var nameEl = document.createElement("h3");
          nameEl.className = "dx-merch-name";
          nameEl.textContent = loc(item.name);

          var badgesEl = document.createElement("div");
          badgesEl.className = "dx-merch-badges";
          badgesEl.innerHTML =
            '<span class="dx-merch-badge">' +
            loc(item.badge) +
            '</span><span class="dx-merch-badge is-muted">' +
            loc(item.category) +
            "</span>";

          var ctrlRow = document.createElement("div");
          ctrlRow.className = "dx-merch-controls";

          var sel = document.createElement("select");
          sel.className = "dx-select";
          sel.setAttribute("aria-label", "Chọn kích thước cho " + loc(item.name));
          item.sizes.forEach(function (sz) {
            var opt = document.createElement("option");
            opt.value = sz;
            opt.textContent = sz;
            sel.appendChild(opt);
          });

          var addBtn = document.createElement("button");
          addBtn.type = "button";
          addBtn.className = "stm-btn-primary";
          addBtn.style.flex = "1";
          addBtn.style.padding = "9px 12px";
          addBtn.textContent = soldOut ? "SOLD OUT" : t("addToCart");
          addBtn.disabled = soldOut;
          if (!soldOut) {
            addBtn.addEventListener("click", async function () {
              addBtn.disabled = true;
              await cartAction({ action: "add", productId: item.id, size: sel.value, quantity: 1 });
              addBtn.disabled = false;
              openCartBtn.textContent = "Go to " + t("cart") + " (" + (state.cart.totalQuantity || 0) + ") ›";
              announce("Đã thêm " + loc(item.name) + " vào giỏ hàng");
            });
          }

          thumbBtn.addEventListener("click", function () {
            openModal(
              loc(item.name),
              function (mBody) {
                var imgs = Array.isArray(item.images) && item.images.length ? item.images : [item.image];
                var mainImg = document.createElement("img");
                mainImg.src = imgs[0];
                mainImg.alt = loc(item.name);
                mainImg.style.width = "100%";
                mainImg.style.border = "1px solid rgba(255,255,255,0.08)";
                mainImg.style.marginBottom = "12px";
                if (soldOut) mainImg.style.filter = "grayscale(100%)";
                mBody.appendChild(mainImg);

                var thumbStrip = document.createElement("div");
                thumbStrip.className = "dx-detail-thumbs";
                imgs.forEach(function (srcUrl, tIdx) {
                  var tb = document.createElement("button");
                  tb.type = "button";
                  tb.className = "dx-detail-thumb-btn" + (tIdx === 0 ? " is-active" : "");
                  tb.setAttribute("aria-label", "Ảnh sản phẩm " + (tIdx + 1));
                  tb.innerHTML = '<img src="' + srcUrl + '" alt="">';
                  tb.addEventListener("click", function () {
                    mainImg.src = srcUrl;
                    thumbStrip.querySelectorAll(".dx-detail-thumb-btn").forEach(function (el) {
                      el.classList.remove("is-active");
                    });
                    tb.classList.add("is-active");
                  });
                  thumbStrip.appendChild(tb);
                });
                mBody.appendChild(thumbStrip);

                var pr = document.createElement("div");
                pr.className = "dx-merch-price is-large";
                pr.style.marginBottom = "10px";
                pr.textContent = "đ" + new Intl.NumberFormat("en-US").format(item.priceVnd);
                mBody.appendChild(pr);

                var desc = document.createElement("p");
                desc.textContent = loc(item.description);
                mBody.appendChild(desc);

                var row = document.createElement("div");
                row.className = "dx-merch-controls";
                row.style.flexDirection = "column";
                row.style.alignItems = "stretch";
                var modalSel = sel.cloneNode(true);
                modalSel.value = sel.value;
                var modalAdd = document.createElement("button");
                modalAdd.type = "button";
                modalAdd.className = "stm-btn-primary";
                modalAdd.style.width = "100%";
                modalAdd.textContent = soldOut ? "SOLD OUT" : t("addToCart");
                modalAdd.disabled = soldOut;
                if (!soldOut) {
                  modalAdd.addEventListener("click", async function () {
                    modalAdd.disabled = true;
                    await cartAction({ action: "add", productId: item.id, size: modalSel.value, quantity: 1 });
                    modalAdd.disabled = false;
                    openCartBtn.textContent = "Go to " + t("cart") + " (" + (state.cart.totalQuantity || 0) + ") ›";
                    closeModal();
                    openCartModal(openCartBtn);
                  });
                }
                row.appendChild(modalSel);
                row.appendChild(modalAdd);
                mBody.appendChild(row);
              },
              thumbBtn
            );
          });

          ctrlRow.appendChild(sel);
          ctrlRow.appendChild(addBtn);

          card.appendChild(thumbBtn);
          card.appendChild(metaRow);
          card.appendChild(nameEl);
          card.appendChild(badgesEl);
          card.appendChild(ctrlRow);
          sgrid.appendChild(card);
        });
        topBlock.appendChild(sgrid);
      }

      inner.appendChild(topBlock);
      stage.appendChild(inner);
      container.appendChild(stage);

      var redMarquee = document.createElement("div");
      redMarquee.className = "dx-marquee-band is-red";
      redMarquee.setAttribute("aria-hidden", "true");
      redMarquee.innerHTML =
        '<div class="dx-marquee-track">' +
        '<span>168 STUDIO MERCHANDISE</span><span class="dx-marquee-sep">✦</span>' +
        '<span>LIMITED DROP — D.X NOIR SILK BANDANA</span><span class="dx-marquee-sep">✦</span>' +
        '<span>168 STUDIO MERCHANDISE</span><span class="dx-marquee-sep">✦</span>' +
        '<span>LIMITED DROP — D.X NOIR SILK BANDANA</span><span class="dx-marquee-sep">✦</span>' +
        "</div>";
      container.appendChild(redMarquee);
      return;
    }

    if (route === "/about") {
      var ahdr = document.createElement("div");
      ahdr.className = "dx-page-header";
      ahdr.innerHTML =
        '<div><div class="dx-section-kicker"><span class="dx-index">(03)</span><span class="dx-mono-muted">— ARTIST DOSSIER</span></div><h2 class="dx-page-title">' +
        'GIỚI <em class="dx-serif-accent">thiệu</em>' +
        "</h2></div>";
      container.appendChild(ahdr);

      var stmt = document.createElement("p");
      stmt.className = "dx-about-statement";
      stmt.innerHTML =
        'Không gian sáng tạo chính thức của <em class="dx-serif-accent">nghệ sĩ</em> Dũng D.x — nơi kết nối <em class="dx-serif-accent">âm nhạc</em>, hình ảnh, lịch diễn và merchandise phiên bản giới hạn.';
      container.appendChild(stmt);

      var stats = document.createElement("div");
      stats.className = "dx-stats-row";
      stats.innerHTML =
        '<div class="dx-stat-cell"><div class="dx-stat-val">2026</div><div class="dx-mono-muted">ESTABLISHED</div></div>' +
        '<div class="dx-stat-cell"><div class="dx-stat-val">168</div><div class="dx-mono-muted">STUDIO</div></div>' +
        '<div class="dx-stat-cell"><div class="dx-stat-val">07</div><div class="dx-mono-muted">CHANNELS</div></div>' +
        '<div class="dx-stat-cell"><div class="dx-stat-val">01</div><div class="dx-mono-muted">FIRST DROP</div></div>';
      container.appendChild(stats);

      var agrid = document.createElement("div");
      agrid.className = "dx-grid-2";
      data.artist.milestones.forEach(function (ms, idx) {
        var panel = document.createElement("div");
        panel.className = "dx-panel";
        panel.setAttribute("data-reveal", "");
        panel.innerHTML =
          '<div class="dx-card-meta"><span class="dx-index">(' +
          String(idx + 1).padStart(2, "0") +
          ')</span><span>' +
          ms.year +
          '</span></div><h3 class="dx-card-heading" style="margin-top:12px;">' +
          loc(ms.title) +
          '</h3><p class="dx-card-text" style="margin-top:8px;">' +
          loc(ms.detail) +
          "</p>";
        agrid.appendChild(panel);
      });
      container.appendChild(agrid);
      return;
    }

    if (route === "/gallery") {
      var allGallery = (data.artist && Array.isArray(data.artist.workGallery)) ? data.artist.workGallery : [];
      var dxPhotos = allGallery.filter(function (x) { return x.collection === "dx"; });

      var ghdr = document.createElement("div");
      ghdr.className = "dx-page-header";
      ghdr.innerHTML =
        '<div><div class="dx-section-kicker"><span class="dx-index">(02)</span><span class="dx-mono-muted">— ẢNH DŨNG D.X ARCHIVE</span></div><h2 class="dx-page-title">' +
        'GALLERY <em class="dx-serif-accent">dũng d.x</em>' +
        '</h2><p class="dx-page-subtitle">' +
        (state.lang === "vi"
          ? "Bộ sưu tập ảnh chính thức của Dũng D.x (" + dxPhotos.length + " frames)."
          : "Official photography archive of Dũng D.x (" + dxPhotos.length + " frames).") +
        "</p></div>";
      container.appendChild(ghdr);

      var gBar = document.createElement("div");
      gBar.className = "dx-work-toolbar";
      gBar.innerHTML =
        '<span class="dx-mono">' + String(dxPhotos.length).padStart(2, "0") + ' FRAMES · ẢNH D.X</span>';
      var backWorkBtn = document.createElement("button");
      backWorkBtn.type = "button";
      backWorkBtn.className = "dx-outline-btn";
      backWorkBtn.textContent = "← XEM WORK (ẢNG)";
      backWorkBtn.addEventListener("click", function () {
        navigate("/");
        window.setTimeout(function () {
          var workEl = document.getElementById("work");
          if (workEl) workEl.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 80);
      });
      gBar.appendChild(backWorkBtn);
      container.appendChild(gBar);

      var gGrid = document.createElement("div");
      gGrid.className = "dx-work-grid";
      gGrid.setAttribute("data-reveal", "");
      appendPhotoGridCards(gGrid, dxPhotos);
      container.appendChild(gGrid);
      return;
    }

    if (route === "/my") {
      var mhdr = document.createElement("div");
      mhdr.className = "dx-page-header";
      mhdr.innerHTML =
        '<div><div class="dx-section-kicker"><span class="dx-index">(MY)</span><span class="dx-mono-muted">— GOOGLE OAUTH</span></div><h2 class="dx-page-title">' +
        'MY <em class="dx-serif-accent">account</em>' +
        '</h2><p class="dx-page-subtitle">' +
        (state.user
          ? state.user.email
          : "Đăng nhập nhanh chỉ bằng tài khoản Google của bạn.") +
        "</p></div>";
      container.appendChild(mhdr);

      if (!state.user) {
        var panel = document.createElement("div");
        panel.className = "dx-panel";
        panel.style.maxWidth = "460px";

        var intro = document.createElement("p");
        intro.className = "dx-card-text";
        intro.style.marginBottom = "18px";
        intro.textContent =
          "Kết nối an toàn qua Google OAuth 2.0 để đồng bộ đơn hàng và các nội dung đã lưu.";
        panel.appendChild(intro);

        var googleBtn = document.createElement("a");
        googleBtn.href = "/api/auth/google?returnTo=/my";
        googleBtn.className = "dx-google-btn";
        googleBtn.setAttribute("aria-label", "Tiếp tục với Google");
        googleBtn.innerHTML =
          '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">' +
          '<path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"/>' +
          '<path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"/>' +
          '<path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"/>' +
          '<path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"/>' +
          "</svg><span>Tiếp tục với Google</span>";
        panel.appendChild(googleBtn);

        var params = new URLSearchParams(window.location.search);
        var oauthErr = params.get("oauth_error");
        if (oauthErr || !state.googleConfigured) {
          var notice = document.createElement("div");
          notice.className = "stm-status-msg" + (oauthErr ? " is-error" : "");
          notice.setAttribute("role", "status");
          if (oauthErr === "missing_config" || !state.googleConfigured) {
            notice.innerHTML =
              "<strong>Chưa cấu hình Google OAuth trên máy chủ:</strong> Thêm biến môi trường <code>GOOGLE_CLIENT_ID</code> và <code>GOOGLE_CLIENT_SECRET</code> (Redirect URI: <code>" +
              window.location.origin +
              "/api/auth/callback</code>).";
          } else {
            notice.textContent = "Đăng nhập Google không thành công (" + oauthErr + "). Vui lòng thử lại.";
          }
          panel.appendChild(notice);
        }

        container.appendChild(panel);
      } else {
        var profGrid = document.createElement("div");
        profGrid.className = "dx-grid-2";

        var profPanel = document.createElement("div");
        profPanel.className = "dx-panel";

        var head = document.createElement("div");
        head.className = "dx-profile-head";
        if (state.user.avatar) {
          var img = document.createElement("img");
          img.className = "dx-avatar";
          img.src = state.user.avatar;
          img.alt = state.user.displayName;
          head.appendChild(img);
        }
        var infoWrap = document.createElement("div");
        infoWrap.innerHTML =
          '<div class="dx-card-heading">' +
          state.user.displayName +
          '</div><p class="dx-card-text" style="margin:2px 0 4px;">' +
          state.user.email +
          '</p><span class="dx-tag">Google OAuth</span>';
        head.appendChild(infoWrap);
        profPanel.appendChild(head);
        profPanel.appendChild(buildProfileForm("my"));

        var outBtn = document.createElement("button");
        outBtn.type = "button";
        outBtn.className = "stm-btn-secondary";
        outBtn.style.marginTop = "14px";
        outBtn.textContent = t("signOut");
        outBtn.addEventListener("click", performLogout);
        profPanel.appendChild(outBtn);

        var ordPanel = document.createElement("div");
        ordPanel.className = "dx-panel";
        ordPanel.innerHTML =
          '<h3 class="dx-card-heading" style="margin-bottom:12px;">Đơn hàng &amp; Mục đã lưu</h3>';
        if (state.orders.length === 0) {
          ordPanel.innerHTML += '<p class="dx-card-text">Chưa có đơn hàng nào.</p>';
        } else {
          state.orders.forEach(function (o) {
            ordPanel.innerHTML +=
              '<div class="stm-card"><div class="stm-card-title">' +
              o.orderId +
              " · " +
              formatVnd(o.subtotalVnd) +
              '</div><div style="font-size:12px;color:#9ca3af;">' +
              o.status +
              "</div></div>";
          });
        }
        ordPanel.innerHTML +=
          '<p class="dx-card-text" style="margin-top:12px;">Mục đã lưu: ' + state.savedIds.length + "</p>";

        profGrid.appendChild(profPanel);
        profGrid.appendChild(ordPanel);
        container.appendChild(profGrid);
      }
    }
  }

  function updateNavActiveState(route) {
    var map = { "/": "HOME", "/gallery": "GALLERY", "/contents": "CONTENT", "/about": "ABOUT", "/tour": "TOUR", "/shop": "SHOP" };
    var activeLabel = map[route] || "";
    document.querySelectorAll("nav a[data-highlight-type='MAIN']").forEach(function (link) {
      var lblEl = link.querySelector("label") || link.querySelector("svg[aria-label]");
      var lbl = lblEl ? (lblEl.textContent || lblEl.getAttribute("aria-label") || "").trim().toUpperCase() : "";
      if (lbl === activeLabel) {
        link.setAttribute("data-active", "true");
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("data-active");
        link.removeAttribute("aria-current");
      }
    });
  }

  function syncHeaderScrollState() {
    var header = document.getElementById("dx-header");
    if (!header) return;
    if (window.scrollY > 24 || state.route !== "/") {
      header.classList.add("is-scrolled");
    } else {
      header.classList.remove("is-scrolled");
    }
  }

  var drawerCloseTimer = 0;
  function openMobileMenu() {
    var overlay = document.getElementById("dx-mobile-menu");
    var backdrop = document.getElementById("dx-mobile-drawer-backdrop");
    var btn = document.getElementById("dx-mobile-menu-btn");
    if (!overlay) return;
    if (drawerCloseTimer) {
      window.clearTimeout(drawerCloseTimer);
      drawerCloseTimer = 0;
    }
    if (backdrop) {
      backdrop.hidden = false;
      backdrop.classList.remove("is-open");
    }
    overlay.hidden = false;
    overlay.classList.remove("is-open");
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        if (backdrop) backdrop.classList.add("is-open");
        overlay.classList.add("is-open");
      });
    });
    if (btn) btn.setAttribute("aria-expanded", "true");
    document.body.style.overflowY = "hidden";
    var links = overlay.querySelectorAll(".dx-mobile-nav-link");
    links.forEach(function (el, idx) {
      el.style.opacity = "0";
      el.style.transform = "translate3d(24px, 0, 0)";
      window.setTimeout(function () {
        el.style.opacity = "1";
        el.style.transform = "";
      }, 90 + idx * 55);
    });
    var closeBtn = document.getElementById("dx-mobile-close-btn");
    if (closeBtn) closeBtn.focus();
  }

  function closeMobileMenu() {
    var overlay = document.getElementById("dx-mobile-menu");
    var backdrop = document.getElementById("dx-mobile-drawer-backdrop");
    var btn = document.getElementById("dx-mobile-menu-btn");
    if (!overlay || overlay.hidden) return;
    if (backdrop) backdrop.classList.remove("is-open");
    overlay.classList.remove("is-open");
    if (btn) btn.setAttribute("aria-expanded", "false");
    unlockBodyScroll();
    var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      if (backdrop) backdrop.hidden = true;
      overlay.hidden = true;
      return;
    }
    if (drawerCloseTimer) window.clearTimeout(drawerCloseTimer);
    drawerCloseTimer = window.setTimeout(function () {
      drawerCloseTimer = 0;
      if (backdrop) backdrop.hidden = true;
      overlay.hidden = true;
    }, 480);
  }

  function triggerPageTransition(el) {
    if (!el) return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.classList.remove("dx-page-enter");
    void el.offsetWidth;
    el.classList.add("dx-page-enter");
  }

  function navigate(route, push) {
    closePopovers();
    closeMobileMenu();
    var normalized = ["/", "/gallery", "/contents", "/tour", "/shop", "/about", "/my"].indexOf(route) !== -1 ? route : "/";
    state.route = normalized;
    if (push !== false && window.location.pathname !== normalized) {
      window.history.pushState({ route: normalized }, "", normalized);
    }

    var homeView = document.getElementById("dx-home-view");
    var subView = document.getElementById("dx-subpage-view");
    updateNavActiveState(normalized);
    syncHeaderScrollState();

    if (normalized === "/") {
      if (homeView) {
        homeView.hidden = false;
        triggerPageTransition(homeView);
      }
      if (subView) {
        subView.hidden = true;
        subView.classList.remove("is-fullbleed");
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      if (homeView) homeView.hidden = true;
      if (subView) {
        subView.hidden = false;
        subView.classList.toggle("is-fullbleed", normalized === "/shop");
        triggerPageTransition(subView);
      }
      Promise.resolve(renderSubpage(normalized)).then(function () {
        setupScrollReveals(subView);
      });
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }

  async function hydrateHomeSections() {
    var data = await loadSiteData();

    var posterEl = document.getElementById("dx-hero-poster");
    if (posterEl && data.artist && data.artist.heroPosterUrl) {
      posterEl.src = data.artist.heroPosterUrl;
    }

    var videoEl = document.getElementById("dx-hero-video");
    var reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (videoEl && data.artist && data.artist.heroVideoUrl && !reducedMotion) {
      if (data.artist.heroPosterUrl) videoEl.poster = data.artist.heroPosterUrl;
      videoEl.muted = true;
      videoEl.playsInline = true;
      var activateVideo = function () {
        videoEl.classList.add("is-ready");
        var p = videoEl.play();
        if (p && typeof p.catch === "function") p.catch(function () {});
      };
      if (videoEl.getAttribute("src") !== data.artist.heroVideoUrl) {
        videoEl.src = data.artist.heroVideoUrl;
        videoEl.addEventListener("canplay", activateVideo, { once: true });
        videoEl.addEventListener("playing", function () {
          videoEl.classList.add("is-ready");
        }, { once: true });
        videoEl.load();
        if (videoEl.readyState >= 2) activateVideo();
      }
    } else if (videoEl) {
      videoEl.pause();
      videoEl.classList.remove("is-ready");
    }

    if (data.artist && Array.isArray(data.artist.socials)) {
      var map = {};
      data.artist.socials.forEach(function (s) {
        map[s.id] = s;
      });
      document.querySelectorAll("a[data-social]").forEach(function (a) {
        var id = a.getAttribute("data-social");
        var item = map[id];
        if (item && item.url) {
          a.setAttribute("href", item.url);
          a.setAttribute("target", "_blank");
          a.setAttribute("rel", "noopener noreferrer");
        } else {
          a.setAttribute("href", "#socials");
          a.addEventListener("click", function (e) {
            e.preventDefault();
            openSocialsModal((item && item.label) || "Dũng D.x Socials", a);
          });
        }
      });
    }

    var workGallery = (data.artist && Array.isArray(data.artist.workGallery)) ? data.artist.workGallery : [];
    renderWorkGallery(workGallery, state.workFilter || "all");

    var rel = data.artist && data.artist.featuredRelease;
    var stage = document.getElementById("dx-release-stage");
    if (rel && stage) {
      var primaryEmbed = rel.youtubeEmbedUrl || rel.spotifyEmbedUrl || rel.appleMusicEmbedUrl;
      if (primaryEmbed) {
        stage.innerHTML =
          '<iframe title="' +
          (rel.title || "Featured Release") +
          '" src="' +
          primaryEmbed +
          '" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" style="width:100%;min-height:360px;border:0;"></iframe>' +
          '<div class="dx-release-stage-meta"><span class="dx-index">' +
          loc(rel.status) +
          '</span><span class="dx-mono">' +
          (rel.subtitle || '<span class="dx-keep-case">Dũng D.x</span>') +
          "</span></div>";
      } else {
        stage.innerHTML =
          '<img src="/assets/images/portrait-dx.jpg" alt="Dũng D.x Featured Release" />' +
          '<div class="dx-release-stage-meta"><span class="dx-index">' +
          (loc(rel.status) || "COMING SOON") +
          '</span><span class="dx-mono">' +
          (rel.subtitle || '<span class="dx-keep-case">Dũng D.x</span> — OFFICIAL MUSIC & VISUALS') +
          "</span></div>";
      }
    }

    var grid = document.getElementById("dx-release-grid");
    if (rel && grid) {
      var socialMap = {};
      (data.artist.socials || []).forEach(function (s) {
        socialMap[s.id] = s.url;
      });
      var slots = [
        { idx: "01", id: "youtube", platform: "YouTube", url: rel.youtubeEmbedUrl, profileUrl: socialMap.youtube, desc: "MV chính thức, Official Audio & Studio Sessions" },
        { idx: "02", id: "spotify", platform: "Spotify", url: rel.spotifyEmbedUrl, profileUrl: socialMap.spotify, desc: "Nghe các đĩa đơn & sản phẩm của Dũng D.x" },
        { idx: "03", id: "applemusic", platform: "Apple Music", url: rel.appleMusicEmbedUrl, profileUrl: socialMap.applemusic, desc: "Thưởng thức âm nhạc chất lượng cao" },
      ];
      grid.innerHTML = "";
      slots.forEach(function (slot) {
        var card = document.createElement("div");
        card.className = "dx-release-card";
        if (slot.url) {
          card.classList.add("dx-release-embed");
          card.innerHTML =
            '<div class="dx-release-card-top"><span class="dx-release-platform">' +
            slot.platform +
            '</span><span class="dx-release-idx">(' +
            slot.idx +
            ')</span></div><iframe title="Dũng D.x on ' +
            slot.platform +
            '" src="' +
            slot.url +
            '" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"></iframe>';
        } else {
          var top = document.createElement("div");
          top.className = "dx-release-card-top";
          top.innerHTML =
            '<span class="dx-release-platform">' +
            slot.platform +
            '</span><span class="dx-release-idx">(' +
            slot.idx +
            ")</span>";
          var h = document.createElement("h3");
          h.className = "dx-release-title";
          h.textContent = "Dũng D.x — " + slot.platform;
          var d = document.createElement("p");
          d.className = "dx-release-desc";
          d.textContent = slot.desc;
          card.appendChild(top);
          card.appendChild(h);
          card.appendChild(d);
          if (slot.profileUrl) {
            var a = document.createElement("a");
            a.href = slot.profileUrl;
            a.target = "_blank";
            a.rel = "noopener noreferrer";
            a.className = "dx-outline-btn";
            a.style.alignSelf = "flex-start";
            a.textContent = "Nghe trên " + slot.platform + " ↗";
            card.appendChild(a);
          } else {
            var btn = document.createElement("button");
            btn.type = "button";
            btn.className = "dx-outline-btn";
            btn.style.alignSelf = "flex-start";
            btn.textContent = t("notifyMe");
            btn.addEventListener("click", function () {
              openSocialsModal("Dũng D.x — " + slot.platform, btn);
            });
            card.appendChild(btn);
          }
        }
        grid.appendChild(card);
      });
    }
  }

  function openWorkLightbox(items, startIdx, triggerEl) {
    if (!Array.isArray(items) || items.length === 0) return;
    var cur = Math.max(0, Math.min(startIdx, items.length - 1));
    var item = items[cur];
    openModal((item.folder || "ARCHIVE") + " · FRAME " + String(cur + 1).padStart(2, "0"), function (body) {
      var wrap = document.createElement("div");
      wrap.className = "dx-lightbox-wrap";

      var img = document.createElement("img");
      img.className = "dx-lightbox-img";
      img.src = item.src;
      img.alt = item.title || "Dũng D.x Work Frame";

      var bar = document.createElement("div");
      bar.className = "dx-lightbox-bar";
      var caption = document.createElement("span");
      caption.className = "dx-mono-muted";
      caption.textContent = (item.folder || "ARCHIVE") + " — " + (item.title || item.id);

      var nav = document.createElement("div");
      nav.style.display = "inline-flex";
      nav.style.gap = "8px";

      var prevBtn = document.createElement("button");
      prevBtn.type = "button";
      prevBtn.className = "dx-outline-btn";
      prevBtn.textContent = "← PREV";
      prevBtn.addEventListener("click", function () {
        openWorkLightbox(items, (cur - 1 + items.length) % items.length, prevBtn);
      });

      var nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "dx-outline-btn";
      nextBtn.textContent = "NEXT →";
      nextBtn.addEventListener("click", function () {
        openWorkLightbox(items, (cur + 1) % items.length, nextBtn);
      });

      nav.appendChild(prevBtn);
      nav.appendChild(nextBtn);
      bar.appendChild(caption);
      bar.appendChild(nav);
      wrap.appendChild(img);
      wrap.appendChild(bar);
      body.appendChild(wrap);
    }, triggerEl);
  }

  function appendPhotoGridCards(gridEl, items) {
    if (!gridEl) return;
    gridEl.innerHTML = "";
    items.forEach(function (item, idx) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dx-work-card";
      btn.setAttribute("data-reveal", "");
      if (item.width && item.height && item.width > item.height * 1.18) {
        btn.classList.add("is-wide");
      }
      btn.setAttribute("aria-label", "Xem ảnh " + (item.title || idx + 1));

      var thumb = document.createElement("div");
      thumb.className = "dx-work-thumb";
      var img = document.createElement("img");
      img.src = item.src;
      img.alt = item.title || "Dũng D.x Portrait";
      img.loading = "lazy";
      img.decoding = "async";
      thumb.appendChild(img);

      var meta = document.createElement("div");
      meta.className = "dx-work-meta";
      var labelSpan = document.createElement("span");
      labelSpan.textContent = item.folder || "ARCHIVE";
      var idxSpan = document.createElement("span");
      idxSpan.className = "dx-work-meta-idx";
      idxSpan.textContent = "#" + String(idx + 1).padStart(2, "0");
      meta.appendChild(labelSpan);
      meta.appendChild(idxSpan);

      btn.appendChild(thumb);
      btn.appendChild(meta);
      btn.addEventListener("click", function () {
        openWorkLightbox(items, idx, btn);
      });
      gridEl.appendChild(btn);
    });
    setupScrollReveals(gridEl);
  }

  function renderWorkGallery(gallery) {
    var items = Array.isArray(gallery) ? gallery : [];
    var angItems = items.filter(function (x) { return x.collection === "ang"; });
    var dxItems = items.filter(function (x) { return x.collection === "dx"; });

    var thumbs = document.querySelectorAll("[data-work-thumb]");
    thumbs.forEach(function (slot, i) {
      var sample = i === 0
        ? angItems[0] || items[0]
        : dxItems[0] || items[1] || items[0];
      if (sample && !slot.querySelector("img")) {
        var im = document.createElement("img");
        im.src = sample.src;
        im.alt = sample.title || "Dũng D.x";
        slot.appendChild(im);
      }
    });

    var countEl = document.getElementById("dx-work-count");
    if (countEl) {
      countEl.textContent = String(angItems.length).padStart(2, "0") + " FRAMES · ẢNG ARCHIVE";
    }

    var galleryCta = document.getElementById("dx-work-gallery-cta");
    if (galleryCta) {
      galleryCta.textContent = "GALLERY DŨNG D.X (" + dxItems.length + ") >";
    }

    var grid = document.getElementById("dx-work-grid");
    appendPhotoGridCards(grid, angItems);
  }

  function applyLanguage() {
    document.documentElement.lang = state.lang;
    updateHeaderAuthUI();
    updateCartBadge();
    if (state.route !== "/") renderSubpage(state.route);
    else hydrateHomeSections();
  }

  function setupHeroAtmosphere() {
    var shaderCanvas = document.getElementById("dx-hero-shader");
    var mqReduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
    var unmountShader = null;
    var active = false;

    function syncShader() {
      var reduced = mqReduce && mqReduce.matches;
      if (!reduced && !active && shaderCanvas) {
        active = true;
        import("/scripts/hero-shader.js")
          .then(function (mod) {
            if (!active || (mqReduce && mqReduce.matches)) return;
            return mod.mountHeroShader(shaderCanvas);
          })
          .then(function (fn) {
            if (typeof fn === "function") {
              if (!active) fn();
              else unmountShader = fn;
            }
          })
          .catch(function () {
            active = false;
          });
      } else if (reduced && active) {
        active = false;
        if (typeof unmountShader === "function") {
          unmountShader();
          unmountShader = null;
        }
      }
    }

    syncShader();
    if (mqReduce) mqReduce.addEventListener("change", syncShader);

    // Subtle editorial kinetic parallax on hero portrait & display text
    var hero = document.querySelector(".dx-hero");
    var parallaxEls = Array.prototype.slice.call(document.querySelectorAll("[data-parallax-speed]"));
    if (!hero || parallaxEls.length === 0) return;

    var targetMx = 0;
    var targetMy = 0;
    var curMx = 0;
    var curMy = 0;
    var rafId = 0;

    function tickParallax() {
      if (mqReduce && mqReduce.matches) {
        parallaxEls.forEach(function (el) {
          el.style.transform = "";
        });
        rafId = 0;
        return;
      }
      curMx += (targetMx - curMx) * 0.08;
      curMy += (targetMy - curMy) * 0.08;
      var sy = Math.min(window.scrollY || 0, 500);
      parallaxEls.forEach(function (el) {
        var speed = Number(el.getAttribute("data-parallax-speed")) || 0;
        var tx = curMx * speed * 260;
        var ty = curMy * speed * 220 + sy * speed * 0.85;
        el.style.transform = "translate3d(" + tx.toFixed(2) + "px, " + ty.toFixed(2) + "px, 0)";
      });
      rafId = window.requestAnimationFrame(tickParallax);
    }

    hero.addEventListener("pointermove", function (e) {
      if (mqReduce && mqReduce.matches) return;
      var rect = hero.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      targetMx = (e.clientX - rect.left) / rect.width - 0.5;
      targetMy = (e.clientY - rect.top) / rect.height - 0.5;
    });

    hero.addEventListener("pointerleave", function () {
      targetMx = 0;
      targetMy = 0;
    });

    if (!(mqReduce && mqReduce.matches)) {
      rafId = window.requestAnimationFrame(tickParallax);
    }
    if (mqReduce) {
      mqReduce.addEventListener("change", function () {
        if (!mqReduce.matches && !rafId) {
          rafId = window.requestAnimationFrame(tickParallax);
        }
      });
    }
  }

  function setupScrollReveals(root) {
    var scope = root || document;
    var targets = Array.prototype.slice.call(scope.querySelectorAll("[data-reveal]"));
    if (targets.length === 0) return;

    var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || typeof window.IntersectionObserver !== "function") {
      targets.forEach(function (el) {
        el.classList.add("is-revealed");
      });
      return;
    }

    var obs = new window.IntersectionObserver(
      function (entries) {
        var batchIdx = 0;
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          var el = entry.target;
          el.style.transitionDelay = Math.min(batchIdx * 80, 480) + "ms";
          el.classList.add("is-revealed");
          batchIdx++;
          obs.unobserve(el);
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -24px 0px" }
    );

    targets.forEach(function (el) {
      if (el.classList.contains("is-revealed")) return;
      obs.observe(el);
    });
  }

  function wireInteractions() {
    setupModalListeners();
    setupHeroAtmosphere();
    setupScrollReveals(document);

    document.querySelectorAll("button").forEach(function (btn) {
      var txt = (btn.textContent || "").trim();
      if (txt === "Allow all cookies") {
        btn.type = "button";
        btn.addEventListener("click", function () {
          saveConsent({ analytics: true, personalization: true });
        });
      } else if (txt === "Cookie settings") {
        btn.type = "button";
        btn.addEventListener("click", function () {
          openCookieSettingsModal(btn);
        });
      } else if (txt === "About Artist" || txt === "Giới thiệu") {
        btn.type = "button";
        btn.setAttribute("data-dx-about-btn", "true");
        btn.addEventListener("click", function () {
          navigate("/about");
        });
      } else if (txt === "Log In") {
        btn.type = "button";
        btn.setAttribute("data-stm-auth-btn", "true");
        btn.addEventListener("click", function () {
          if (state.user) {
            navigate("/my");
          } else {
            window.location.href = "/api/auth/google?returnTo=/my";
          }
        });
      } else if (btn.closest(".TopButton_container__1kK7N")) {
        btn.type = "button";
        btn.setAttribute("aria-label", "Scroll to top");
        btn.addEventListener("click", function () {
          window.scrollTo({ top: 0, behavior: "smooth" });
        });
      }
    });

    var cookiePolicyLink = document.querySelector(".CookieBottomSheet_link__uYruO");
    if (cookiePolicyLink) {
      cookiePolicyLink.setAttribute("href", "/terms/cookie");
      cookiePolicyLink.addEventListener("click", function (e) {
        e.preventDefault();
        openTermsModal("cookie", cookiePolicyLink);
      });
    }

    document.querySelectorAll('nav a[data-highlight-type], nav a[data-testid="common-gnb-submenu-my"]').forEach(function (link) {
      var labelEl = link.querySelector("label") || link.querySelector("svg[aria-label]");
      var label = labelEl
        ? (labelEl.textContent || labelEl.getAttribute("aria-label") || "").trim().toUpperCase()
        : "";

      if (label === "WORK") {
        link.setAttribute("href", "/#work");
        link.addEventListener("click", function (e) {
          e.preventDefault();
          navigate("/");
          window.setTimeout(function () {
            var workEl = document.getElementById("work");
            if (workEl) workEl.scrollIntoView({ behavior: "smooth", block: "start" });
          }, 80);
        });
      } else if (label === "GALLERY") {
        link.setAttribute("href", "/gallery");
        link.addEventListener("click", function (e) {
          e.preventDefault();
          navigate("/gallery");
        });
      } else if (label === "HOME") {
        link.setAttribute("href", "/");
        link.addEventListener("click", function (e) {
          e.preventDefault();
          navigate("/");
        });
      } else if (label === "CONTENT") {
        link.setAttribute("href", "/contents");
        link.addEventListener("click", function (e) {
          e.preventDefault();
          navigate("/contents");
        });
      } else if (label === "ABOUT") {
        link.setAttribute("href", "/about");
        link.addEventListener("click", function (e) {
          e.preventDefault();
          navigate("/about");
        });
      } else if (label === "TOUR") {
        link.setAttribute("href", "/tour");
        link.addEventListener("click", function (e) {
          e.preventDefault();
          navigate("/tour");
        });
      } else if (label === "SHOP") {
        link.setAttribute("href", "/shop");
        link.addEventListener("click", function (e) {
          e.preventDefault();
          navigate("/shop");
        });
      } else if (label === "NOTIFICATION") {
        link.setAttribute("href", "#notifications");
        link.setAttribute("aria-label", "Thông báo");
        link.setAttribute("aria-expanded", "false");
        link.setAttribute("aria-controls", "dx-notif-popover");
        link.addEventListener("click", function (e) {
          e.preventDefault();
          toggleNotifPopover(link);
        });
      } else if (label === "MY" || link.getAttribute("data-testid") === "common-gnb-submenu-my") {
        link.setAttribute("href", "#account");
        link.setAttribute("aria-label", "Tài khoản Google");
        link.setAttribute("aria-expanded", "false");
        link.setAttribute("aria-controls", "dx-account-popover");
        link.addEventListener("click", function (e) {
          e.preventDefault();
          toggleAccountPopover(link);
        });
      }
    });

    var logoWrapper = document.querySelector("._logo_1qfvl_1");
    if (logoWrapper) {
      logoWrapper.setAttribute("role", "button");
      logoWrapper.setAttribute("tabindex", "0");
      logoWrapper.setAttribute("aria-label", "Dũng D.x Home");
      logoWrapper.addEventListener("click", function () {
        navigate("/");
      });
      logoWrapper.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          navigate("/");
        }
      });
    }

    document.querySelectorAll('footer a[href^="/terms/"]').forEach(function (a) {
      a.addEventListener("click", function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        openTermsModal(a.getAttribute("href").replace("/terms/", ""), a);
      });
    });

    var footerBottom = document.querySelector(".dx-footer-bottom") || document.querySelector("footer");
    if (footerBottom && !document.getElementById("stm-footer-cookie-btn")) {
      var manageBtn = document.createElement("button");
      manageBtn.id = "stm-footer-cookie-btn";
      manageBtn.type = "button";
      manageBtn.className = "stm-footer-cookie-btn";
      manageBtn.textContent = "Manage Cookie Preferences";
      manageBtn.addEventListener("click", function () {
        openCookieSettingsModal(manageBtn);
      });
      footerBottom.appendChild(manageBtn);
    }

    var shopCta = document.getElementById("dx-header-shop-cta");
    if (shopCta) {
      shopCta.addEventListener("click", function (e) {
        e.preventDefault();
        navigate("/shop");
      });
    }

    var mobileMenuBtn = document.getElementById("dx-mobile-menu-btn");
    var mobileCloseBtn = document.getElementById("dx-mobile-close-btn");
    var mobileBackdrop = document.getElementById("dx-mobile-drawer-backdrop");
    var mobileShopBtn = document.getElementById("dx-mobile-shop-btn");
    if (mobileMenuBtn) mobileMenuBtn.addEventListener("click", openMobileMenu);
    if (mobileCloseBtn) mobileCloseBtn.addEventListener("click", closeMobileMenu);
    if (mobileBackdrop) mobileBackdrop.addEventListener("click", closeMobileMenu);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeMobileMenu();
    });
    if (mobileShopBtn) {
      mobileShopBtn.addEventListener("click", function () {
        navigate("/shop");
      });
    }

    var releaseViewAll = document.getElementById("dx-release-viewall");
    if (releaseViewAll) {
      releaseViewAll.addEventListener("click", function (e) {
        e.preventDefault();
        navigate("/contents");
      });
    }

    var workGalleryCta = document.getElementById("dx-work-gallery-cta");
    if (workGalleryCta) {
      workGalleryCta.addEventListener("click", function (e) {
        e.preventDefault();
        navigate("/gallery");
      });
    }

    document.querySelectorAll("footer a[data-footer-route]").forEach(function (a) {
      a.addEventListener("click", function (e) {
        e.preventDefault();
        navigate(a.getAttribute("data-footer-route"));
      });
    });

    window.addEventListener("scroll", syncHeaderScrollState, { passive: true });
    syncHeaderScrollState();

    window.addEventListener("popstate", function () {
      navigate(window.location.pathname, false);
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    state.lang = readStorageJson(LANG_STORAGE_KEY, "vi");
    state.savedIds = readStorageJson(SAVED_STORAGE_KEY, []);
    state.notifsRead = Boolean(readStorageJson(NOTIF_READ_KEY, false));

    wireInteractions();
    syncConsentState();
    updateNotificationBadge();
    refreshSession();
    refreshCart();
    applyLanguage();
    navigate(window.location.pathname, false);
  });
})();
