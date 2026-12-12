import { api, escapeHtml, formatVnd, loc, sanitizeUrl } from "../lib/api.js";

const STATUS_LABELS = {
  pending: { vi: "Chờ xác nhận", en: "Pending" },
  confirmed: { vi: "Đã xác nhận", en: "Confirmed" },
  paid: { vi: "Đã thanh toán", en: "Paid" },
  shipping: { vi: "Đang giao hàng", en: "Shipping" },
  completed: { vi: "Hoàn tất", en: "Completed" },
  cancelled: { vi: "Đã hủy", en: "Cancelled" },
};

const PAY_STATUS_LABELS = {
  unpaid: { vi: "Chưa thanh toán", en: "Unpaid" },
  cod_pending: { vi: "Thanh toán khi nhận hàng (COD)", en: "COD Pending" },
  awaiting_verification: { vi: "Chờ Studio đối soát CK", en: "Awaiting Verification" },
  paid: { vi: "Đã thanh toán", en: "Paid" },
  refunded: { vi: "Đã hoàn tiền", en: "Refunded" },
};

export function statusLabel(status, lang = "vi") {
  return loc(STATUS_LABELS[status], lang) || status;
}

export function paymentStatusLabel(status, lang = "vi") {
  return loc(PAY_STATUS_LABELS[status], lang) || status;
}

function formatItemVariant(item, lang = "vi") {
  const colorText = item?.colorLabel
    ? loc(item.colorLabel, lang)
    : item?.color || "";
  return [colorText, item?.size || ""].filter(Boolean).join(" · ");
}

function renderColorPillsHtml(colors, lang = "vi", selectedId = "") {
  if (!Array.isArray(colors) || colors.length === 0) return "";
  const activeId = selectedId || colors[0].id;
  return colors
    .map(
      (c) => `
      <button type="button" class="dx-color-pill ${
        c.id === activeId ? "is-active" : ""
      }" data-color="${escapeHtml(c.id)}" aria-pressed="${
        c.id === activeId ? "true" : "false"
      }">
        <span class="dx-color-swatch" style="background:${escapeHtml(c.hex || "#fff")};"></span>
        <span>${escapeHtml(loc(c.label, lang) || c.id)}</span>
      </button>`
    )
    .join("");
}

function buildOrderStatusTimeline(order, lang) {
  if (order.status === "cancelled") {
    return `<div class="dx-status-msg is-error">${
      lang === "vi" ? "Đơn hàng đã bị hủy." : "This order was cancelled."
    }</div>`;
  }
  const steps = [
    { key: "pending", label: lang === "vi" ? "1. Tiếp nhận" : "1. Received" },
    { key: "confirmed", label: lang === "vi" ? "2. Xác nhận" : "2. Confirmed" },
    { key: "paid", label: lang === "vi" ? "3. Thanh toán" : "3. Paid" },
    { key: "shipping", label: lang === "vi" ? "4. Đang giao" : "4. Shipping" },
    { key: "completed", label: lang === "vi" ? "5. Hoàn tất" : "5. Completed" },
  ];
  const rankMap = { pending: 0, confirmed: 1, paid: 2, shipping: 3, completed: 4 };
  const currentRank = rankMap[order.status] ?? 0;

  return `<div class="dx-timeline">${steps
    .map((st, idx) => {
      const done = idx <= currentRank;
      return `<div class="dx-timeline-step ${done ? "is-done" : ""}">${escapeHtml(st.label)}</div>`;
    })
    .join("")}</div>`;
}

export function renderVietQrSection(order, vietQr, lang, onUpdated) {
  if (!vietQr || order.paymentMethod !== "bank_transfer") return "";
  if (!vietQr.bankConfigured) {
    const warn = document.createElement("div");
    warn.className = "dx-status-msg is-error";
    warn.textContent =
      lang === "vi"
        ? "Thông tin chuyển khoản VietQR chưa được cấu hình. Vui lòng liên hệ 168 Studio để được hướng dẫn thanh toán, hoặc chọn COD."
        : "VietQR bank details are not configured yet. Please contact 168 Studio for payment instructions, or choose COD.";
    return warn;
  }
  const wrap = document.createElement("div");
  wrap.className = "dx-vietqr-box";
  wrap.innerHTML = `
    <div>
      <img class="dx-vietqr-img" src="${escapeHtml(sanitizeUrl(vietQr.qrUrl, ""))}" alt="VietQR ${escapeHtml(order.orderId)}" />
    </div>
    <div>
      <div class="dx-index" style="margin-bottom:6px;">${
        lang === "vi" ? "VIETQR · CHUYỂN KHOẢN NHANH" : "VIETQR · BANK TRANSFER"
      }</div>
      <div class="dx-card-text" style="margin-bottom:8px;">
        <div><strong>${lang === "vi" ? "Ngân hàng" : "Bank"}:</strong> ${escapeHtml(vietQr.bankName)} (${escapeHtml(vietQr.bankId)})</div>
        <div><strong>${lang === "vi" ? "Số tài khoản" : "Account No."}:</strong> <span id="dx-qr-acc">${escapeHtml(vietQr.accountNo)}</span></div>
        <div><strong>${lang === "vi" ? "Chủ tài khoản" : "Account Name"}:</strong> ${escapeHtml(vietQr.accountName)}</div>
        <div><strong>${lang === "vi" ? "Số tiền" : "Amount"}:</strong> <span style="color:var(--dx-accent);font-weight:700;">${escapeHtml(formatVnd(vietQr.amountVnd))}</span></div>
        <div><strong>${lang === "vi" ? "Nội dung CK" : "Transfer Memo"}:</strong> <code style="color:#fff;">${escapeHtml(vietQr.transferMemo)}</code></div>
      </div>
      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:10px;">
        <button type="button" class="dx-outline-btn" data-copy="${escapeHtml(vietQr.accountNo)}">${
          lang === "vi" ? "Copy STK" : "Copy Acc No."
        }</button>
        <button type="button" class="dx-outline-btn" data-copy="${escapeHtml(vietQr.transferMemo)}">${
          lang === "vi" ? "Copy Nội dung CK" : "Copy Memo"
        }</button>
        ${
          order.paymentStatus === "unpaid"
            ? `<button type="button" class="dx-btn-red" id="dx-confirm-transfer-btn">${
                lang === "vi" ? "Tôi đã chuyển khoản" : "I have transferred"
              }</button>`
            : `<span class="dx-badge-tag is-muted" style="font-size:11px;padding:6px 10px;">${escapeHtml(
                order.paymentStatus === "awaiting_verification"
                  ? lang === "vi"
                    ? "Đang đối soát CK"
                    : "Verifying transfer"
                  : paymentStatusLabel(order.paymentStatus, lang)
              )}</span>`
        }
      </div>
      <div id="dx-qr-feedback"></div>
    </div>
  `;

  wrap.querySelectorAll("[data-copy]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const val = btn.getAttribute("data-copy");
      try {
        await navigator.clipboard.writeText(val);
        const old = btn.textContent;
        btn.textContent = lang === "vi" ? "Đã copy ✓" : "Copied ✓";
        setTimeout(() => (btn.textContent = old), 1500);
      } catch {}
    });
  });

  const confirmBtn = wrap.querySelector("#dx-confirm-transfer-btn");
  if (confirmBtn) {
    confirmBtn.addEventListener("click", async () => {
      confirmBtn.disabled = true;
      const fb = wrap.querySelector("#dx-qr-feedback");
      try {
        const res = await api.confirmTransfer(order.orderId, order.phone || order.email);
        if (fb) {
          fb.className = "dx-status-msg";
          fb.textContent =
            lang === "vi"
              ? "Đã ghi nhận thông báo chuyển khoản. 168 Studio sẽ xác nhận đơn sớm nhất."
              : "Transfer notice recorded. 168 Studio will confirm shortly.";
        }
        if (typeof onUpdated === "function") onUpdated(res.order, res.vietQr);
      } catch (err) {
        confirmBtn.disabled = false;
        if (fb) {
          fb.className = "dx-status-msg is-error";
          fb.textContent = err.message;
        }
      }
    });
  }

  return wrap;
}

function createMinimalProductCard(item, ctx) {
  const name = loc(item.name, ctx.lang);
  const href = `/shop/${item.id}`;
  const card = document.createElement("a");
  card.href = href;
  card.className = "dx-merch-card";
  card.setAttribute("data-route", href);
  card.setAttribute("aria-label", name);
  card.innerHTML = `
    <span class="dx-merch-thumb-wrap">
      <img class="dx-merch-thumb" src="${escapeHtml(item.image)}" alt="${escapeHtml(name)}" loading="lazy" decoding="async" />
    </span>
    <div class="dx-merch-card-meta">
      <h3 class="dx-merch-name dx-keep-case">${escapeHtml(name)}</h3>
      <div class="dx-merch-price">${escapeHtml(formatVnd(item.priceVnd))}</div>
    </div>
  `;
  card.addEventListener("click", (e) => {
    e.preventDefault();
    ctx.navigate(href);
  });
  return card;
}

export function renderHomeMerchSpotlight(container, ctx) {
  if (!container) return;
  const items = ctx.siteData?.shop?.items || [];
  if (items.length === 0) {
    container.innerHTML = "";
    return;
  }

  container.innerHTML = "";
  const grid = document.createElement("div");
  grid.className = "dx-merch-grid";
  items.forEach((item) => {
    grid.appendChild(createMinimalProductCard(item, ctx));
  });
  container.appendChild(grid);
}

export function renderShopCatalog(container, ctx) {
  const shop = ctx.siteData?.shop || {};
  const categories = shop.categories || [{ id: "all", label: { vi: "Tất cả", en: "All" } }];
  const items = shop.items || [];
  const activeCat = ctx.state.shopCategory || "all";
  const filtered = items.filter((i) => activeCat === "all" || i.categoryId === activeCat);

  const hdr = document.createElement("div");
  hdr.className = "dx-page-header";
  hdr.innerHTML = `
    <div>
      <span class="dx-index">${ctx.lang === "vi" ? "(THỜI TRANG)" : "(FASHION)"}</span>
      <h2 class="dx-page-title" style="margin-top:6px;">${
        ctx.lang === "vi" ? "THỜI TRANG" : "FASHION"
      }</h2>
    </div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;">
      <a href="/orders" class="dx-outline-btn" data-route="/orders">${
        ctx.lang === "vi" ? "ĐƠN HÀNG" : "ORDERS"
      }</a>
      <button type="button" class="dx-btn-red" id="dx-shop-open-cart">${
        ctx.lang === "vi" ? "GIỎ HÀNG" : "CART"
      } (${ctx.state.cart.totalQuantity || 0})</button>
    </div>
  `;
  container.appendChild(hdr);

  hdr.querySelector("[data-route]")?.addEventListener("click", (e) => {
    e.preventDefault();
    ctx.navigate("/orders");
  });
  hdr.querySelector("#dx-shop-open-cart")?.addEventListener("click", () => ctx.openCartDrawer());

  const tabs = document.createElement("div");
  tabs.className = "dx-shop-tabs";
  tabs.setAttribute("role", "tablist");
  categories.forEach((cat) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.role = "tab";
    const active = activeCat === cat.id;
    btn.className = `dx-shop-tab ${active ? "is-active" : ""}`;
    btn.setAttribute("aria-selected", active ? "true" : "false");
    btn.textContent = loc(cat.label, ctx.lang);
    btn.addEventListener("click", () => {
      ctx.state.shopCategory = cat.id;
      ctx.renderCurrentSubpage();
    });
    tabs.appendChild(btn);
  });
  container.appendChild(tabs);

  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "dx-panel";
    empty.style.maxWidth = "420px";
    empty.innerHTML = `
      <h3 class="dx-display" style="margin:0;font-size:28px;letter-spacing:0.02em;">${
        ctx.lang === "vi" ? "SẮP RA MẮT" : "COMING SOON"
      }</h3>
    `;
    container.appendChild(empty);
    return;
  }

  const grid = document.createElement("div");
  grid.className = "dx-merch-grid";
  filtered.forEach((item) => {
    grid.appendChild(createMinimalProductCard(item, ctx));
  });

  container.appendChild(grid);
}

export function renderProductDetail(container, productId, ctx) {
  const item = (ctx.siteData?.shop?.items || []).find((p) => p.id === productId);
  if (!item) {
    container.innerHTML = `
      <div class="dx-panel">
        <h2 class="dx-page-title">404</h2>
        <p class="dx-card-text" style="margin-bottom:16px;">${
          ctx.lang === "vi" ? "Không tìm thấy sản phẩm." : "Product not found."
        }</p>
        <a href="/shop" class="dx-btn-primary" data-route="/shop">${
          ctx.lang === "vi" ? "Quay lại Thời trang" : "Back to Fashion"
        }</a>
      </div>
    `;
    container.querySelector("[data-route]")?.addEventListener("click", (e) => {
      e.preventDefault();
      ctx.navigate("/shop");
    });
    return;
  }

  const images = Array.isArray(item.images) && item.images.length ? item.images : [item.image];
  const sizes = Array.isArray(item.sizes) && item.sizes.length ? item.sizes : ["70x70cm"];
  const colors = Array.isArray(item.colors) ? item.colors : [];
  let selectedSize = sizes[0];
  let selectedColor = colors[0] || null;
  let quantity = 1;
  const comingSoon = item.comingSoon === true;
  const soldOut = item.inStock === false || comingSoon;
  const stockCount =
    typeof item.stock === "number" && Number.isFinite(item.stock) ? item.stock : null;

  const topBar = document.createElement("div");
  topBar.style.cssText =
    "display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:24px;";

  const backBtn = document.createElement("a");
  backBtn.href = "/shop";
  backBtn.className = "dx-outline-btn";
  backBtn.textContent = ctx.lang === "vi" ? "← QUAY LẠI THỜI TRANG" : "← BACK TO FASHION";
  backBtn.addEventListener("click", (e) => {
    e.preventDefault();
    ctx.navigate("/shop");
  });

  const cartBtn = document.createElement("button");
  cartBtn.type = "button";
  cartBtn.id = "dx-shop-open-cart";
  cartBtn.className = "dx-btn-red";
  cartBtn.textContent = `${ctx.lang === "vi" ? "GIỎ HÀNG" : "CART"} (${
    ctx.state.cart.totalQuantity || 0
  })`;
  cartBtn.addEventListener("click", () => ctx.openCartDrawer());

  topBar.appendChild(backBtn);
  topBar.appendChild(cartBtn);
  container.appendChild(topBar);

  const isVi = ctx.lang === "vi";
  const categoryText = loc(item.category, ctx.lang);

  const layout = document.createElement("div");
  layout.className = "dx-pdp-layout";
  layout.innerHTML = `
    <div class="dx-pdp-gallery">
      <img id="dx-pdp-main" class="dx-pdp-main-img" src="${escapeHtml(images[0])}" alt="${escapeHtml(loc(item.name, ctx.lang))}" />
      <div class="dx-pdp-thumbs">
        ${images
          .map(
            (src, idx) =>
              `<button type="button" class="dx-pdp-thumb ${idx === 0 ? "is-active" : ""}" data-src="${escapeHtml(
                src
              )}" aria-label="Ảnh ${idx + 1}"><img src="${escapeHtml(src)}" alt="" /></button>`
          )
          .join("")}
      </div>
    </div>

    <div class="dx-panel dx-pdp-info-card">
      <div class="dx-pdp-head">
        <div class="dx-pdp-meta-row">
          <span class="dx-index">${escapeHtml(
            [categoryText, selectedSize].filter(Boolean).join(" · ")
          )}</span>
        </div>

        <h2 class="dx-page-title dx-keep-case dx-pdp-title">${escapeHtml(loc(item.name, ctx.lang))}</h2>
        <div class="dx-pdp-price">${escapeHtml(formatVnd(item.priceVnd))}</div>
        ${
          item.badge
            ? `<span class="dx-badge-tag is-red" style="margin-top:8px;">${escapeHtml(loc(item.badge, ctx.lang))}</span>`
            : ""
        }
        ${
          item.description
            ? `<p class="dx-card-text" style="margin-top:10px;">${escapeHtml(loc(item.description, ctx.lang))}</p>`
            : ""
        }
        <div class="dx-mono-muted" style="margin-top:8px;">
          ${
            comingSoon
              ? isVi
                ? "Sắp ra mắt — chưa mở bán"
                : "Coming soon — not on sale yet"
              : soldOut
              ? isVi
                ? "Hết hàng"
                : "Sold out"
              : stockCount !== null && stockCount <= 10
              ? isVi
                ? `Còn hàng · chỉ còn ${stockCount} sản phẩm`
                : `In stock · only ${stockCount} left`
              : isVi
              ? "Còn hàng"
              : "In stock"
          }
        </div>
      </div>

      <div class="dx-pdp-controls">
        ${
          colors.length > 0
            ? `<div class="dx-pdp-opt-block">
                <div class="dx-pdp-opt-label">${isVi ? "MÀU SẮC" : "COLOR"}</div>
                <div class="dx-color-pills" id="dx-pdp-colors">
                  ${renderColorPillsHtml(colors, ctx.lang, selectedColor?.id || "")}
                </div>
              </div>`
            : ""
        }

        ${
          sizes.length > 1
            ? `<div class="dx-pdp-opt-block">
                <div class="dx-pdp-opt-label">${isVi ? "KÍCH THƯỚC" : "SIZE"}</div>
                <div class="dx-size-pills" id="dx-pdp-sizes">
                  ${sizes
                    .map(
                      (sz, i) =>
                        `<button type="button" class="dx-size-pill ${i === 0 ? "is-active" : ""}" data-size="${escapeHtml(
                          sz
                        )}">${escapeHtml(sz)}</button>`
                    )
                    .join("")}
                </div>
              </div>`
            : ""
        }

        <div class="dx-pdp-opt-block">
          <div class="dx-pdp-opt-label">${isVi ? "SỐ LƯỢNG" : "QUANTITY"}</div>
          <div class="dx-qty-ctrl">
            <button type="button" class="dx-qty-btn" id="dx-pdp-minus" aria-label="Giảm số lượng">−</button>
            <span class="dx-qty-val" id="dx-pdp-qty">1</span>
            <button type="button" class="dx-qty-btn" id="dx-pdp-plus" aria-label="Tăng số lượng">+</button>
          </div>
        </div>
      </div>

      <div class="dx-pdp-actions">
        <button type="button" class="dx-btn-red" id="dx-pdp-buy-now" ${soldOut ? "disabled" : ""}>
          ${
            comingSoon
              ? isVi
                ? "SẮP RA MẮT"
                : "COMING SOON"
              : soldOut
              ? isVi
                ? "HẾT HÀNG"
                : "SOLD OUT"
              : isVi
              ? "MUA NGAY →"
              : "BUY NOW →"
          }
        </button>
        <button type="button" class="dx-outline-btn" id="dx-pdp-add" ${soldOut ? "disabled" : ""}>
          ${isVi ? "THÊM VÀO GIỎ" : "ADD TO CART"}
        </button>
      </div>
      <div id="dx-pdp-feedback"></div>

      ${
        Array.isArray(item.specs) && item.specs.length > 0
          ? `<div class="dx-pdp-specs">
              <div class="dx-index" style="margin-bottom:8px;">${
                isVi ? "THÔNG SỐ SẢN PHẨM" : "SPECIFICATIONS"
              }</div>
              <table class="dx-spec-table">
                <tbody>
                  ${item.specs
                    .map(
                      (sp) =>
                        `<tr><th>${escapeHtml(loc(sp.label, ctx.lang))}</th><td>${escapeHtml(
                          loc(sp.value, ctx.lang)
                        )}</td></tr>`
                    )
                    .join("")}
                </tbody>
              </table>
            </div>`
          : ""
      }

      <div class="dx-pdp-specs">
        <div class="dx-index" style="margin-bottom:8px;">${
          isVi ? "GIAO HÀNG · THANH TOÁN · ĐỔI TRẢ" : "SHIPPING · PAYMENT · RETURNS"
        }</div>
        <div class="dx-card-text" style="display:flex;flex-direction:column;gap:6px;">
          ${
            item.shippingPolicy
              ? `<div>${escapeHtml(loc(item.shippingPolicy, ctx.lang))}</div>`
              : ""
          }
          <div>${
            isVi
              ? "Thanh toán: chuyển khoản VietQR hoặc COD (thanh toán khi nhận hàng)."
              : "Payment: VietQR bank transfer or COD (cash on delivery)."
          }</div>
          <div>${
            isVi
              ? "Đổi trả: liên hệ 168 Studio qua email 168studiodx@gmail.com kèm mã đơn hàng để được hỗ trợ."
              : "Returns: contact 168 Studio at 168studiodx@gmail.com with your order code."
          }</div>
          ${
            Array.isArray(item.care) && item.care.length > 0
              ? `<div>${item.care.map((c) => escapeHtml(loc(c, ctx.lang))).join(" ")}</div>`
              : ""
          }
        </div>
      </div>
    </div>
  `;
  container.appendChild(layout);

  // Event bindings
  const mainImg = layout.querySelector("#dx-pdp-main");
  layout.querySelectorAll(".dx-pdp-thumb").forEach((tb) => {
    tb.addEventListener("click", () => {
      mainImg.src = tb.getAttribute("data-src");
      layout.querySelectorAll(".dx-pdp-thumb").forEach((el) => el.classList.remove("is-active"));
      tb.classList.add("is-active");
    });
  });

  layout.querySelectorAll("#dx-pdp-colors .dx-color-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      const id = pill.getAttribute("data-color") || "";
      selectedColor = colors.find((c) => c.id === id) || selectedColor;
      layout.querySelectorAll("#dx-pdp-colors .dx-color-pill").forEach((p) => {
        const active = p === pill;
        p.classList.toggle("is-active", active);
        p.setAttribute("aria-pressed", active ? "true" : "false");
      });
    });
  });

  layout.querySelectorAll("#dx-pdp-sizes .dx-size-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      selectedSize = pill.getAttribute("data-size");
      layout
        .querySelectorAll("#dx-pdp-sizes .dx-size-pill")
        .forEach((p) => p.classList.remove("is-active"));
      pill.classList.add("is-active");
    });
  });

  const qtyEl = layout.querySelector("#dx-pdp-qty");
  layout.querySelector("#dx-pdp-minus").addEventListener("click", () => {
    quantity = Math.max(1, quantity - 1);
    qtyEl.textContent = String(quantity);
  });
  layout.querySelector("#dx-pdp-plus").addEventListener("click", () => {
    const cap = stockCount !== null ? Math.max(1, Math.min(10, stockCount)) : 10;
    quantity = Math.min(cap, quantity + 1);
    qtyEl.textContent = String(quantity);
  });

  async function handleAdd(goCheckout) {
    const fb = layout.querySelector("#dx-pdp-feedback");
    try {
      await ctx.cartAction({
        action: "add",
        productId: item.id,
        size: selectedSize,
        color: selectedColor?.id || "",
        quantity,
      });
    } catch (err) {
      if (fb) {
        fb.className = "dx-status-msg is-error";
        fb.textContent =
          err.message || (isVi ? "Không thể thêm vào giỏ." : "Could not add to cart.");
      }
      return;
    }
    if (goCheckout) {
      ctx.navigate("/checkout");
    } else {
      ctx.openCartDrawer();
    }
  }

  layout.querySelector("#dx-pdp-add")?.addEventListener("click", () => handleAdd(false));
  layout.querySelector("#dx-pdp-buy-now")?.addEventListener("click", () => {
    const unitPrice = Number(item.priceVnd || 0);
    const buyNowCart = {
      items: [
        {
          productId: item.id,
          name: item.name,
          priceVnd: unitPrice,
          image: selectedColor?.images?.[0] || item.images?.[0] || "",
          size: selectedSize,
          color: selectedColor?.id || "",
          colorLabel: selectedColor?.label || null,
          quantity,
          lineTotalVnd: unitPrice * quantity,
        },
      ],
      subtotalVnd: unitPrice * quantity,
      totalQuantity: quantity,
      appliedPromo: null,
    };
    ctx.state.buyNow = buyNowCart;
    try {
      sessionStorage.setItem("dx_buy_now_v1", JSON.stringify(buyNowCart));
    } catch {}
    ctx.navigate("/checkout");
  });
}

export function renderCartDrawerContents(bodyEl, footEl, ctx) {
  if (!bodyEl || !footEl) return;
  const cart = ctx.state.cart || { items: [], subtotalVnd: 0, totalQuantity: 0 };
  const items = cart.items || [];
  const threshold = ctx.siteData?.shop?.shipping?.freeThresholdVnd || 1000000;
  const progress = Math.min(100, Math.round((cart.subtotalVnd / threshold) * 100));
  const remaining = Math.max(0, threshold - cart.subtotalVnd);

  bodyEl.innerHTML = "";
  footEl.innerHTML = "";

  // Free shipping progress bar
  const shipNote = document.createElement("div");
  shipNote.innerHTML = `
    <div class="dx-mono-muted" style="margin-bottom:6px;">
      ${
        remaining === 0 && items.length > 0
          ? ctx.lang === "vi"
            ? "✓ Đủ điều kiện MIỄN PHÍ giao tiêu chuẩn"
            : "✓ Qualified for FREE standard shipping"
          : ctx.lang === "vi"
          ? `Mua thêm ${formatVnd(remaining)} để được miễn phí giao hàng tiêu chuẩn`
          : `Add ${formatVnd(remaining)} more for free standard shipping`
      }
    </div>
    <div class="dx-progress-track"><div class="dx-progress-fill" style="width:${progress}%"></div></div>
  `;
  bodyEl.appendChild(shipNote);

  if (items.length === 0) {
    const empty = document.createElement("div");
    empty.style.padding = "32px 0";
    empty.innerHTML = `
      <p class="dx-card-text" style="margin-bottom:16px;">${
        ctx.lang === "vi" ? "Giỏ hàng của bạn đang trống." : "Your cart is currently empty."
      }</p>
      <button type="button" class="dx-btn-primary" id="dx-cart-go-shop">${
        ctx.lang === "vi" ? "KHÁM PHÁ MERCH" : "EXPLORE MERCH"
      }</button>
    `;
    empty.querySelector("#dx-cart-go-shop").addEventListener("click", () => {
      ctx.closeCartDrawer();
      ctx.navigate("/shop");
    });
    bodyEl.appendChild(empty);
    return;
  }

  items.forEach((item) => {
    const row = document.createElement("div");
    row.className = "dx-panel";
    row.style.padding = "14px";
    row.style.display = "grid";
    row.style.gridTemplateColumns = "68px minmax(0, 1fr)";
    row.style.gap = "12px";
    row.innerHTML = `
      <img src="${escapeHtml(item.image)}" alt="${escapeHtml(loc(item.name, ctx.lang))}" style="width:68px;height:82px;object-fit:cover;border:1px solid var(--dx-border);border-radius:10px;" />
      <div style="display:flex;flex-direction:column;gap:6px;">
        <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start;">
          <strong style="font-size:13px;color:#fff;">${escapeHtml(loc(item.name, ctx.lang))}</strong>
          <button type="button" class="dx-modal-close" style="width:24px;height:24px;font-size:13px;" aria-label="Xóa sản phẩm">×</button>
        </div>
        <div class="dx-mono-muted">${escapeHtml(
          formatItemVariant(item, ctx.lang)
        )} · ${escapeHtml(formatVnd(item.unitPriceVnd))}</div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;">
          <div class="dx-qty-ctrl">
            <button type="button" class="dx-qty-btn" data-act="dec">−</button>
            <span class="dx-qty-val">${item.quantity}</span>
            <button type="button" class="dx-qty-btn" data-act="inc">+</button>
          </div>
          <span class="dx-mono" style="color:var(--dx-accent);font-weight:700;">${escapeHtml(formatVnd(item.lineTotalVnd))}</span>
        </div>
      </div>
    `;

    row.querySelector(".dx-modal-close").addEventListener("click", () =>
      ctx.cartAction({
        action: "remove",
        productId: item.productId,
        size: item.size,
        color: item.color || "",
      })
    );
    row.querySelector('[data-act="dec"]').addEventListener("click", () =>
      ctx.cartAction({
        action: "update",
        productId: item.productId,
        size: item.size,
        color: item.color || "",
        quantity: item.quantity - 1,
      })
    );
    row.querySelector('[data-act="inc"]').addEventListener("click", () =>
      ctx.cartAction({
        action: "update",
        productId: item.productId,
        size: item.size,
        color: item.color || "",
        quantity: item.quantity + 1,
      })
    );
    bodyEl.appendChild(row);
  });

  footEl.innerHTML = `
    <div style="display:flex;gap:8px;">
      <input id="dx-cart-promo-in" class="dx-input" style="padding:8px 10px;font-size:12px;" placeholder="${
        ctx.lang === "vi" ? "Nhập mã giảm giá..." : "Enter promo code..."
      }" value="${escapeHtml(
        cart.appliedPromo?.code || ""
      )}" />
      <button type="button" id="dx-cart-promo-btn" class="dx-outline-btn" style="white-space:nowrap;">${
        ctx.lang === "vi" ? "Áp dụng" : "Apply"
      }</button>
    </div>
    <div id="dx-cart-promo-msg" class="dx-mono-muted">${
      cart.appliedPromo
        ? `${ctx.lang === "vi" ? "Đã áp dụng:" : "Applied:"} ${escapeHtml(cart.appliedPromo.code)}`
        : ""
    }</div>
    <div style="display:flex;justify-content:space-between;font-size:14px;">
      <span>${ctx.lang === "vi" ? "Tạm tính" : "Subtotal"}</span>
      <strong>${escapeHtml(formatVnd(cart.subtotalVnd))}</strong>
    </div>
    ${
      cart.discountVnd > 0
        ? `<div style="display:flex;justify-content:space-between;font-size:13px;color:var(--dx-accent);"><span>${
            ctx.lang === "vi" ? "Giảm giá" : "Discount"
          }</span><span>-${escapeHtml(
            formatVnd(cart.discountVnd)
          )}</span></div>`
        : ""
    }
    <button type="button" id="dx-cart-checkout-btn" class="dx-btn-red" style="width:100%;">
      ${ctx.lang === "vi" ? "TIẾN HÀNH ĐẶT HÀNG →" : "PROCEED TO CHECKOUT →"}
    </button>
  `;

  footEl.querySelector("#dx-cart-promo-btn").addEventListener("click", async () => {
    const code = footEl.querySelector("#dx-cart-promo-in").value.trim();
    const msg = footEl.querySelector("#dx-cart-promo-msg");
    try {
      await ctx.cartAction({ action: "applyPromo", promoCode: code });
    } catch (err) {
      if (msg) {
        msg.style.color = "var(--dx-accent)";
        msg.textContent = err.message;
      }
    }
  });

  footEl.querySelector("#dx-cart-checkout-btn").addEventListener("click", () => {
    ctx.state.buyNow = null;
    try {
      sessionStorage.removeItem("dx_buy_now_v1");
    } catch {}
    ctx.closeCartDrawer();
    ctx.navigate("/checkout");
  });
}

export function renderCheckoutPage(container, ctx) {
  const isBuyNow = Boolean(
    ctx.state.buyNow && Array.isArray(ctx.state.buyNow.items) && ctx.state.buyNow.items.length > 0
  );
  const cart = isBuyNow ? ctx.state.buyNow : ctx.state.cart || { items: [], subtotalVnd: 0 };
  const isVi = ctx.lang === "vi";
  if (!cart.items || cart.items.length === 0) {
    container.innerHTML = `
      <div class="dx-page-header">
        <div>
          <div class="dx-section-kicker"><span class="dx-index">(CHECKOUT)</span></div>
          <h2 class="dx-page-title">${isVi ? "THANH TOÁN" : "CHECKOUT"}</h2>
        </div>
      </div>
      <div class="dx-panel" style="max-width:520px;">
        <p class="dx-card-text" style="margin-bottom:16px;">${
          isVi ? "Giỏ hàng của bạn đang trống." : "Your cart is empty."
        }</p>
        <a href="/shop" class="dx-btn-red" data-route="/shop">${
          isVi ? "QUAY LẠI THỜI TRANG" : "BACK TO FASHION"
        }</a>
      </div>
    `;
    container.querySelector("[data-route]")?.addEventListener("click", (e) => {
      e.preventDefault();
      ctx.navigate("/shop");
    });
    return;
  }

  const shippingMethod = "standard";
  let paymentMethod = "bank_transfer";
  const user = ctx.state.user || null;

  // M2: totals always come from the server quote, never local promo math
  // (promo definitions are no longer shipped to the client, H1).
  const itemsPayload = cart.items.map((i) => ({
    productId: i.productId,
    size: i.size,
    color: i.color || "",
    quantity: i.quantity,
  }));
  let quote = {
    items: cart.items,
    subtotalVnd: cart.subtotalVnd || 0,
    discountVnd: cart.discountVnd || 0,
    shippingFeeVnd: cart.shippingFeeVnd ?? null,
    totalVnd: cart.totalVnd ?? null,
    appliedPromo: cart.appliedPromo || null,
    warnings: cart.warnings || [],
  };
  let promoError = "";
  let promoCode = cart.appliedPromo?.code || "";

  const savedProfile = (() => {
    try {
      return JSON.parse(localStorage.getItem("dx_checkout_profile_v1") || "{}");
    } catch {
      return {};
    }
  })();

  const hdr = document.createElement("div");
  hdr.className = "dx-page-header";
  hdr.innerHTML = `
    <div>
      <div class="dx-section-kicker"><span class="dx-index">${
        isVi ? "(ĐẶT HÀNG)" : "(CHECKOUT)"
      }</span><span class="dx-mono-muted">— 168 STUDIO</span></div>
      <h2 class="dx-page-title">${isVi ? "ĐẶT HÀNG" : "CHECKOUT"}</h2>
    </div>
    <a href="/shop" class="dx-outline-btn" data-route="/shop">${
      isVi ? "← THỜI TRANG" : "← FASHION"
    }</a>
  `;
  hdr.querySelector("[data-route]")?.addEventListener("click", (e) => {
    e.preventDefault();
    ctx.navigate("/shop");
  });
  container.appendChild(hdr);

  const grid = document.createElement("div");
  grid.className = "dx-checkout-grid";

  // ----- Order summary aside with server quote -----
  const aside = document.createElement("aside");
  aside.className = "dx-panel dx-co-summary";
  aside.innerHTML = `
    <div class="dx-index" style="margin-bottom:14px;">${
      isVi ? "TÓM TẮT ĐƠN HÀNG" : "ORDER SUMMARY"
    }${isBuyNow ? ` · ${isVi ? "MUA NGAY" : "BUY NOW"}` : ""}</div>
    <div style="display:flex;flex-direction:column;gap:12px;margin-bottom:16px;">
      ${cart.items
        .map(
          (i) => `
        <div class="dx-co-summary-item">
          <img class="dx-co-summary-thumb" src="${escapeHtml(i.image)}" alt="${escapeHtml(
            loc(i.name, ctx.lang)
          )}" />
          <div style="flex:1;min-width:0;">
            <strong style="color:#fff;display:block;">${escapeHtml(loc(i.name, ctx.lang))}</strong>
            <div class="dx-mono-muted">${escapeHtml(formatItemVariant(i, ctx.lang))} × ${
            i.quantity
          }</div>
          </div>
          <span class="dx-mono">${escapeHtml(formatVnd(i.lineTotalVnd))}</span>
        </div>`
        )
        .join("")}
    </div>

    <div style="display:flex;gap:8px;margin-bottom:6px;">
      <input id="dx-co-promo" class="dx-input" style="padding:8px 10px;font-size:12px;" placeholder="${
        isVi ? "Nhập mã ưu đãi..." : "Enter promo code..."
      }" value="${escapeHtml(promoCode)}" />
      <button type="button" id="dx-co-promo-apply" class="dx-outline-btn">${
        isVi ? "Áp dụng" : "Apply"
      }</button>
    </div>
    <div id="dx-co-promo-msg" class="dx-mono-muted" style="margin-bottom:10px;"></div>

    <div id="dx-co-totals" style="display:flex;flex-direction:column;gap:8px;font-size:14px;"></div>
  `;

  const totalsEl = aside.querySelector("#dx-co-totals");
  const promoMsgEl = aside.querySelector("#dx-co-promo-msg");
  const promoInput = aside.querySelector("#dx-co-promo");

  function warningText(w) {
    if (w.type === "quantity_clamped") {
      return isVi
        ? `Số lượng đã điều chỉnh theo tồn kho: ${w.requested} → ${w.applied}.`
        : `Quantity adjusted to available stock: ${w.requested} → ${w.applied}.`;
    }
    if (w.type === "coming_soon") {
      return isVi ? "Một sản phẩm sắp ra mắt đã bị loại khỏi đơn." : "A coming-soon item was removed.";
    }
    return isVi
      ? "Một sản phẩm đã hết hàng và bị loại khỏi đơn."
      : "An out-of-stock item was removed from the order.";
  }

  function renderTotals() {
    const shipFee = quote.shippingFeeVnd;
    const total = quote.totalVnd;
    totalsEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;"><span>${
        isVi ? "Tạm tính" : "Subtotal"
      }</span><span>${escapeHtml(formatVnd(quote.subtotalVnd))}</span></div>
      ${
        quote.discountVnd > 0
          ? `<div style="display:flex;justify-content:space-between;color:var(--dx-accent);"><span>${
              isVi ? "Giảm giá" : "Discount"
            } (${escapeHtml(quote.appliedPromo?.code || promoCode)})</span><span>-${escapeHtml(
              formatVnd(quote.discountVnd)
            )}</span></div>`
          : ""
      }
      <div style="display:flex;justify-content:space-between;"><span>${
        isVi ? "Phí vận chuyển" : "Shipping"
      }</span><span>${
        shipFee === null
          ? "…"
          : shipFee === 0
          ? isVi
            ? "Miễn phí"
            : "Free"
          : escapeHtml(formatVnd(shipFee))
      }</span></div>
      <div style="display:flex;justify-content:space-between;padding-top:10px;border-top:1px solid var(--dx-border-strong);font-size:18px;font-weight:700;color:#fff;">
        <span>${isVi ? "Tổng thanh toán" : "Total"}</span>
        <span style="color:var(--dx-accent);">${
          total === null ? "…" : escapeHtml(formatVnd(total))
        }</span>
      </div>
      ${(quote.warnings || [])
        .map(
          (w) =>
            `<div class="dx-status-msg is-error" style="font-size:12px;">${escapeHtml(
              warningText(w)
            )}</div>`
        )
        .join("")}
    `;
    if (promoError) {
      promoMsgEl.style.color = "var(--dx-accent)";
      promoMsgEl.textContent = promoError;
    } else if (quote.appliedPromo) {
      promoMsgEl.style.color = "";
      promoMsgEl.textContent = `${isVi ? "Đã áp dụng:" : "Applied:"} ${
        quote.appliedPromo.code
      }${quote.appliedPromo.label ? ` — ${loc(quote.appliedPromo.label, ctx.lang)}` : ""}`;
    } else {
      promoMsgEl.textContent = "";
    }
  }
  renderTotals();

  async function refreshQuote(code) {
    const res = await api.postCart({
      action: "quote",
      items: itemsPayload,
      promoCode: code || "",
    });
    quote = res.cart;
    promoError = res.promoError || "";
    promoCode = quote.appliedPromo?.code || "";
    renderTotals();
    return res;
  }

  aside.querySelector("#dx-co-promo-apply")?.addEventListener("click", async () => {
    const typed = promoInput.value.trim().toUpperCase();
    promoMsgEl.style.color = "";
    promoMsgEl.textContent = isVi ? "Đang kiểm tra mã..." : "Checking code...";
    try {
      await refreshQuote(typed);
    } catch (err) {
      promoError = err.message || (isVi ? "Không kiểm tra được mã." : "Could not check code.");
      renderTotals();
    }
  });

  // Authoritative totals on load (covers buy-now, stock changes, promo rules).
  refreshQuote(promoCode).catch(() => {});

  // ----- Checkout form (logged-in or guest, M10) -----
  const lockedEmail = user ? String(user.email || "").trim() : "";
  const lockedPhone = user ? String(user.phone || "").trim() : "";
  const prefillName = String(user?.displayName || savedProfile.name || "").trim();
  const rawAddr = String(user?.address || savedProfile.address || "").trim();
  const rawProv = String(user?.province || savedProfile.province || "").trim();
  const prefillAddress =
    rawAddr && rawProv && !rawAddr.toLowerCase().includes(rawProv.toLowerCase())
      ? `${rawAddr}, ${rawProv}`
      : rawAddr || rawProv;

  const lockSvg = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>`;

  const form = document.createElement("form");
  form.id = "dx-checkout-form";
  form.className = "dx-panel";
  form.innerHTML = `
    ${
      user
        ? `<div class="dx-co-account-box">
            <div class="dx-co-account-head">
              <span class="dx-index">${isVi ? "1. THÔNG TIN TÀI KHOẢN" : "1. ACCOUNT CONTACT"}</span>
              <a href="/my" class="dx-co-account-link" data-route="/my">${
                isVi ? "Đổi ở Tài khoản →" : "Edit in Account →"
              }</a>
            </div>
            <div class="dx-co-locked-grid">
              <div class="dx-co-locked-field" style="grid-column:1 / -1;">
                <div class="dx-co-locked-label">${lockSvg}<span>EMAIL</span></div>
                <div class="dx-co-locked-val">${escapeHtml(lockedEmail)}</div>
              </div>
            </div>
          </div>`
        : `<div class="dx-co-account-box">
            <div class="dx-co-account-head">
              <span class="dx-index">${isVi ? "1. THÔNG TIN LIÊN HỆ" : "1. CONTACT"}</span>
              ${
                ctx.state.googleConfigured
                  ? `<a href="/api/auth/google?returnTo=/checkout" class="dx-co-account-link">${
                      isVi ? "Đăng nhập Google →" : "Sign in with Google →"
                    }</a>`
                  : ""
              }
            </div>
            <p class="dx-card-text" style="margin-bottom:12px;">${
              isVi
                ? "Đặt hàng không cần tài khoản — chỉ cần email và số điện thoại để Studio liên hệ xác nhận đơn."
                : "No account needed — just an email and phone number so the studio can confirm your order."
            }</p>
            <div class="dx-field">
              <label for="co-email">Email *</label>
              <input id="co-email" class="dx-input" type="email" required maxlength="120" placeholder="ban@example.com" value="${escapeHtml(
                savedProfile.email || ""
              )}" />
            </div>
          </div>`
    }

    <div class="dx-co-section-divider"></div>

    <div class="dx-index" style="margin-bottom:14px;">${
      isVi ? "2. THÔNG TIN NHẬN HÀNG" : "2. DELIVERY DETAILS"
    }</div>
    <div class="dx-grid-2" style="gap:14px;">
      <div class="dx-field">
        <label for="co-name">${isVi ? "Họ và tên người nhận *" : "Recipient full name *"}</label>
        <input id="co-name" class="dx-input" required minlength="2" maxlength="100" placeholder="${
          isVi ? "Nguyễn Văn A" : "Full name"
        }" value="${escapeHtml(prefillName)}" />
      </div>
      <div class="dx-field">
        <label for="co-phone">${isVi ? "Số điện thoại nhận hàng *" : "Phone number *"}</label>
        <input id="co-phone" class="dx-input" type="tel" required minlength="9" maxlength="20" placeholder="0901234567" value="${escapeHtml(
          lockedPhone || savedProfile.phone || ""
        )}" />
      </div>
    </div>
    <div class="dx-field">
      <label for="co-address">${isVi ? "Địa chỉ nhận hàng *" : "Delivery address *"}</label>
      <input id="co-address" class="dx-input" required minlength="5" maxlength="400" placeholder="${
        isVi
          ? "Số nhà, đường, phường/xã, tỉnh/thành phố"
          : "Street, ward, district, city/province"
      }" value="${escapeHtml(prefillAddress)}" />
    </div>
    <div class="dx-field">
      <label for="co-note">${isVi ? "Ghi chú cho 168 Studio" : "Order note"}</label>
      <textarea id="co-note" class="dx-textarea" rows="2" maxlength="400" placeholder="${
        isVi ? "Ví dụ: Giao giờ hành chính..." : "Delivery instructions..."
      }"></textarea>
    </div>

    <div class="dx-co-section-divider"></div>

    <div class="dx-index" style="margin:0 0 10px;">${isVi ? "3. THANH TOÁN" : "3. PAYMENT"}</div>
    <label class="dx-radio-card is-selected" data-pay-card="bank_transfer">
      <div style="display:flex;gap:10px;align-items:flex-start;">
        <input type="radio" name="paymentMethod" value="bank_transfer" checked />
        <div>
          <strong>${isVi ? "Chuyển khoản VietQR" : "VietQR Bank Transfer"}</strong>
        </div>
      </div>
      <span class="dx-badge-tag is-red">QR</span>
    </label>
    <label class="dx-radio-card" data-pay-card="cod">
      <div style="display:flex;gap:10px;align-items:flex-start;">
        <input type="radio" name="paymentMethod" value="cod" />
        <div>
          <strong>${isVi ? "Thanh toán khi nhận hàng (COD)" : "Cash on Delivery (COD)"}</strong>
        </div>
      </div>
    </label>

    <div id="dx-co-status"></div>
    <button type="submit" id="dx-co-submit" class="dx-btn-red" style="width:100%;margin-top:16px;">
      ${isVi ? "HOÀN TẤT ĐẶT HÀNG →" : "COMPLETE ORDER →"}
    </button>
  `;

  form.querySelectorAll("[data-route]").forEach((a) => {
    a.addEventListener("click", (e) => {
      e.preventDefault();
      ctx.navigate(a.getAttribute("data-route"));
    });
  });

  grid.appendChild(form);
  grid.appendChild(aside);
  container.appendChild(grid);

  form.querySelectorAll('input[name="paymentMethod"]').forEach((r) => {
    r.addEventListener("change", () => {
      paymentMethod = r.value;
      form.querySelectorAll("[data-pay-card]").forEach((c) => {
        c.classList.toggle("is-selected", c.getAttribute("data-pay-card") === paymentMethod);
      });
    });
  });

  // M3: one idempotency key per checkout attempt; retries reuse it.
  function getIdempotencyKey() {
    try {
      let key = sessionStorage.getItem("dx_idem_v1");
      if (!key) {
        key =
          window.crypto?.randomUUID?.() ||
          `idem-${Date.now()}-${Math.random().toString(16).slice(2)}`;
        sessionStorage.setItem("dx_idem_v1", key);
      }
      return key;
    } catch {
      return `idem-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    }
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = form.querySelector("#dx-co-submit");
    const statusEl = form.querySelector("#dx-co-status");
    btn.disabled = true;
    statusEl.className = "dx-status-msg";
    statusEl.textContent = isVi ? "Đang tạo đơn hàng..." : "Creating order...";

    try {
      // M2: a typed-but-not-applied (or cleared) promo is validated against
      // the server before ordering; invalid codes block with a clear error.
      const typed = promoInput.value.trim().toUpperCase();
      if (typed !== (quote.appliedPromo?.code || "")) {
        await refreshQuote(typed);
      }
      if (promoError) {
        throw new Error(promoError);
      }
      if (!quote.items || quote.items.length === 0) {
        throw new Error(
          isVi
            ? "Sản phẩm trong giỏ đã hết hàng hoặc ngừng bán. Vui lòng kiểm tra lại giỏ hàng."
            : "Items in your cart are out of stock. Please review your cart."
        );
      }

      const customer = {
        name: form.querySelector("#co-name").value.trim(),
        phone: form.querySelector("#co-phone").value.trim(),
        email: user ? lockedEmail : form.querySelector("#co-email").value.trim(),
        province: "",
        address: form.querySelector("#co-address").value.trim(),
        note: form.querySelector("#co-note").value.trim(),
      };
      try {
        localStorage.setItem("dx_checkout_profile_v1", JSON.stringify(customer));
      } catch {}

      const orderPayload = {
        useCart: !isBuyNow,
        customer,
        shippingMethod,
        paymentMethod,
        promoCode: quote.appliedPromo?.code || "",
        idempotencyKey: getIdempotencyKey(),
      };
      if (isBuyNow) {
        orderPayload.items = itemsPayload;
      }
      const res = await api.createOrder(orderPayload);

      try {
        sessionStorage.removeItem("dx_idem_v1");
      } catch {}
      ctx.state.buyNow = null;
      try {
        sessionStorage.removeItem("dx_buy_now_v1");
      } catch {}
      ctx.state.cart = res.cart || { items: [], subtotalVnd: 0, totalQuantity: 0 };
      ctx.state.orders = res.orders || [res.order];
      ctx.updateCartBadge();

      renderOrderSuccessView(container, res.order, res.vietQr, ctx);
    } catch (err) {
      btn.disabled = false;
      statusEl.className = "dx-status-msg is-error";
      statusEl.textContent =
        err.message ||
        (isVi ? "Không thể đặt hàng, vui lòng thử lại." : "Could not place order, please try again.");
    }
  });
}

function getDisplayOrderCode(orderId) {
  const clean = String(orderId || "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
  return clean.length >= 6 ? `DX-${clean.slice(-6)}` : String(orderId || "");
}

function renderOrderSuccessView(container, order, vietQr, ctx) {
  const isVi = ctx.lang === "vi";
  const shortCode = getDisplayOrderCode(order.orderId);
  container.innerHTML = `
    <div class="dx-page-header">
      <div>
        <div class="dx-section-kicker"><span class="dx-index">${
          isVi ? "(XÁC NHẬN)" : "(CONFIRMED)"
        }</span><span class="dx-mono-muted">— ${escapeHtml(shortCode)}</span></div>
        <h2 class="dx-page-title">${
          isVi
            ? 'ĐẶT HÀNG <em class="dx-serif-accent">thành công</em>'
            : 'ORDER <em class="dx-serif-accent">confirmed</em>'
        }</h2>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <a href="/" class="dx-outline-btn" data-route="/">${
          isVi ? "← VỀ TRANG CHỦ" : "← HOME"
        }</a>
        <button type="button" class="dx-outline-btn" id="dx-print-order">${
          isVi ? "IN HÓA ĐƠN" : "PRINT RECEIPT"
        }</button>
        <a href="/orders" class="dx-btn-primary" data-route="/orders">${
          isVi ? "ĐƠN HÀNG" : "ORDERS"
        }</a>
      </div>
    </div>

    <div class="dx-panel dx-order-card">
      <div class="dx-order-head">
        <div>
          <div class="dx-mono-muted" style="font-size:12px;">${isVi ? "MÃ ĐƠN HÀNG" : "ORDER ID"}</div>
          <div class="dx-order-code">${escapeHtml(shortCode)}</div>
          <div class="dx-order-meta">${escapeHtml(order.orderId)}</div>
        </div>
        <div style="text-align:right;">
          <span class="dx-badge-tag is-red" style="font-size:12px;">${escapeHtml(statusLabel(order.status, ctx.lang))}</span>
          <div class="dx-mono-muted" style="margin-top:8px;font-size:12px;">${escapeHtml(
            paymentStatusLabel(order.paymentStatus, ctx.lang)
          )}</div>
        </div>
      </div>

      ${buildOrderStatusTimeline(order, ctx.lang)}

      <div class="dx-grid-2" style="margin-top:16px;gap:16px;">
        <div class="dx-order-info-block">
          <div class="dx-index" style="margin-bottom:8px;font-size:12px;">${
            isVi ? "NGƯỜI NHẬN" : "RECIPIENT"
          }</div>
          <p class="dx-order-info-text">
            <strong style="color:#fff;font-size:16px;">${escapeHtml(order.customerName)}</strong><br/>
            ${escapeHtml(order.phone)} · ${escapeHtml(order.email)}<br/>
            ${escapeHtml(order.address)}${order.province ? `, ${escapeHtml(order.province)}` : ""}
          </p>
        </div>
        <div class="dx-order-info-block">
          <div class="dx-index" style="margin-bottom:8px;font-size:12px;">${
            isVi ? "SẢN PHẨM &amp; TỔNG CỘNG" : "ITEMS &amp; TOTAL"
          }</div>
          ${(order.items || [])
            .map(
              (i) =>
                `<div style="font-size:15px;margin-bottom:6px;line-height:1.5;">${escapeHtml(loc(i.name, ctx.lang))} (${escapeHtml(
                  formatItemVariant(i, ctx.lang)
                )}) × ${i.quantity} — <strong style="color:#fff;">${escapeHtml(formatVnd(i.lineTotalVnd))}</strong></div>`
            )
            .join("")}
          <div class="dx-order-total">
            ${isVi ? "Tổng thanh toán:" : "Total:"} ${escapeHtml(formatVnd(order.totalVnd))}
          </div>
        </div>
      </div>

      <div id="dx-order-qr-slot"></div>
    </div>
  `;

  container.querySelector("#dx-print-order")?.addEventListener("click", () => window.print());
  container.querySelectorAll("[data-route]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      ctx.navigate(el.getAttribute("data-route") || "/");
    });
  });

  const qrSlot = container.querySelector("#dx-order-qr-slot");
  if (qrSlot && vietQr) {
    const node = renderVietQrSection(order, vietQr, ctx.lang, (updatedOrder, updatedQr) => {
      renderOrderSuccessView(container, updatedOrder, updatedQr, ctx);
    });
    if (node) qrSlot.appendChild(node);
  }
}

export async function renderOrdersPage(container, ctx) {
  const hdr = document.createElement("div");
  hdr.className = "dx-page-header";
  hdr.innerHTML = `
    <div>
      <div class="dx-section-kicker"><span class="dx-index">(ORDERS)</span></div>
      <h2 class="dx-page-title">${
        ctx.lang === "vi" ? "ĐƠN HÀNG" : "ORDERS"
      }</h2>
    </div>
  `;
  container.appendChild(hdr);

  if (!ctx.state.user) {
    const authCard = document.createElement("div");
    authCard.className = "dx-panel";
    authCard.style.maxWidth = "460px";
    authCard.innerHTML = `
      <div class="dx-index" style="margin-bottom:8px;">${
        ctx.lang === "vi" ? "ĐĂNG NHẬP" : "SIGN IN"
      }</div>
      <h3 class="dx-card-heading" style="margin-bottom:14px;">${
        ctx.lang === "vi"
          ? "Đăng nhập Google để xem đơn hàng"
          : "Sign in with Google to view your orders"
      }</h3>
      ${
        ctx.state.googleConfigured
          ? `<a href="/api/auth/google?returnTo=/orders" class="dx-btn-primary" style="width:100%;">${
              ctx.lang === "vi" ? "Tiếp tục với Google" : "Continue with Google"
            }</a>`
          : `<div class="dx-status-msg">${
              ctx.lang === "vi"
                ? "Google OAuth chưa được cấu hình trên môi trường này."
                : "Google OAuth is not configured on this environment."
            }</div>`
      }
    `;
    container.appendChild(authCard);
    return;
  }

  const metaBar = document.createElement("div");
  metaBar.style.cssText =
    "display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:16px;";
  metaBar.innerHTML = `
    <div class="dx-mono-muted">${escapeHtml(ctx.state.user.email)}</div>
    <a href="/shop" class="dx-outline-btn" data-route="/shop">${
      ctx.lang === "vi" ? "TIẾP TỤC MUA →" : "SHOP →"
    }</a>
  `;
  metaBar.querySelector("[data-route]")?.addEventListener("click", (e) => {
    e.preventDefault();
    ctx.navigate("/shop");
  });
  container.appendChild(metaBar);

  const listWrap = document.createElement("div");
  listWrap.innerHTML = `<div class="dx-panel"><div class="dx-mono-muted">${
    ctx.lang === "vi" ? "Đang tải..." : "Loading..."
  }</div></div>`;
  container.appendChild(listWrap);

  try {
    const data = await api.getMyOrders();
    const list = Array.isArray(data.orders) ? data.orders : [];
    listWrap.innerHTML = "";

    if (list.length === 0) {
      const empty = document.createElement("div");
      empty.className = "dx-panel";
      empty.innerHTML = `
        <p class="dx-card-text" style="margin-bottom:14px;">${
          ctx.lang === "vi" ? "Chưa có đơn hàng nào." : "No orders yet."
        }</p>
        <a href="/shop" class="dx-btn-red" data-route="/shop">${
          ctx.lang === "vi" ? "VÀO THỜI TRANG →" : "GO TO FASHION →"
        }</a>
      `;
      empty.querySelector("[data-route]")?.addEventListener("click", (e) => {
        e.preventDefault();
        ctx.navigate("/shop");
      });
      listWrap.appendChild(empty);
      return;
    }

    for (const order of list) {
      const card = document.createElement("div");
      card.className = "dx-panel dx-order-card";
      card.style.marginBottom = "18px";
      const renderCard = (o, qr) => {
        const shortCode = getDisplayOrderCode(o.orderId);
        card.innerHTML = `
          <div class="dx-order-head">
            <div>
              <div class="dx-order-code">${escapeHtml(shortCode)}</div>
              <div class="dx-order-meta">${escapeHtml(
                new Date(o.createdAt).toLocaleString(ctx.lang === "vi" ? "vi-VN" : "en-US")
              )} · ${escapeHtml(o.orderId)}</div>
            </div>
            <div style="text-align:right;">
              <span class="dx-badge-tag is-red" style="font-size:12px;">${escapeHtml(
                statusLabel(o.status, ctx.lang)
              )}</span>
              <div class="dx-mono-muted" style="margin-top:8px;font-size:12px;">${escapeHtml(
                paymentStatusLabel(o.paymentStatus, ctx.lang)
              )}</div>
            </div>
          </div>

          ${buildOrderStatusTimeline(o, ctx.lang)}

          <div class="dx-grid-2" style="margin-top:16px;gap:16px;">
            <div class="dx-order-info-block">
              <div class="dx-index" style="margin-bottom:8px;font-size:12px;">${
                ctx.lang === "vi" ? "NGƯỜI NHẬN" : "RECIPIENT"
              }</div>
              <p class="dx-order-info-text">
                <strong style="color:#fff;font-size:16px;">${escapeHtml(o.customerName)}</strong><br/>
                ${escapeHtml(o.phone)} · ${escapeHtml(o.email)}<br/>
                ${escapeHtml(o.address)}${o.province ? `, ${escapeHtml(o.province)}` : ""}
              </p>
              ${
                o.trackingCode
                  ? `<div style="margin-top:10px;padding-top:8px;border-top:1px dashed var(--dx-border);font-size:14px;">
                      <span class="dx-mono-muted">${ctx.lang === "vi" ? "MÃ VẬN ĐƠN:" : "TRACKING:"}</span>
                      <strong style="color:var(--dx-accent);margin-left:6px;">${escapeHtml(o.trackingCode)}</strong>
                    </div>`
                  : ""
              }
            </div>
            <div class="dx-order-info-block">
              <div class="dx-index" style="margin-bottom:8px;font-size:12px;">${
                ctx.lang === "vi" ? "SẢN PHẨM" : "ITEMS"
              }</div>
              ${(o.items || [])
                .map(
                  (i) =>
                    `<div style="font-size:15px;margin-bottom:6px;line-height:1.5;">${escapeHtml(
                      loc(i.name, ctx.lang)
                    )} (${escapeHtml(formatItemVariant(i, ctx.lang))}) × ${i.quantity} — <strong style="color:#fff;">${escapeHtml(
                      formatVnd(i.lineTotalVnd)
                    )}</strong></div>`
                )
                .join("")}
              <div class="dx-order-total">
                ${ctx.lang === "vi" ? "Tổng:" : "Total:"} ${escapeHtml(
                  formatVnd(o.totalVnd)
                )}
              </div>
            </div>
          </div>
          <div class="dx-order-qr-slot"></div>
        `;
        const qrSlot = card.querySelector(".dx-order-qr-slot");
        if (qrSlot && qr) {
          const node = renderVietQrSection(o, qr, ctx.lang, (updatedOrder, updatedQr) => {
            renderCard(updatedOrder, updatedQr);
          });
          if (node) qrSlot.appendChild(node);
        }
      };

      renderCard(order, order.vietQr || null);
      listWrap.appendChild(card);
    }
  } catch {
    listWrap.innerHTML = `<div class="dx-panel"><div class="dx-status-msg is-error">${
      ctx.lang === "vi" ? "Không thể tải đơn hàng." : "Could not load orders."
    }</div></div>`;
  }
}
