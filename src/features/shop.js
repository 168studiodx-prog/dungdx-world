import { api, escapeHtml, formatVnd, loc } from "../lib/api.js";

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
  const wrap = document.createElement("div");
  wrap.className = "dx-vietqr-box";
  wrap.innerHTML = `
    <div>
      <img class="dx-vietqr-img" src="${escapeHtml(vietQr.qrUrl)}" alt="VietQR ${escapeHtml(order.orderId)}" />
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
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;">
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
            : `<span class="dx-badge-tag is-red">${escapeHtml(paymentStatusLabel(order.paymentStatus, lang))}</span>`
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

export function renderHomeMerchSpotlight(container, ctx) {
  if (!container) return;
  const items = ctx.siteData?.shop?.items || [];
  const item = items[0];
  if (!item) {
    container.innerHTML = "";
    return;
  }

  const name = loc(item.name, ctx.lang);
  const sizes = Array.isArray(item.sizes) && item.sizes.length ? item.sizes : ["90x90cm"];
  const colors = Array.isArray(item.colors) ? item.colors : [];
  let selectedSize = sizes[0];
  let selectedColor = colors[0]?.id || "";

  container.innerHTML = `
    <div class="dx-home-merch-split">
      <a href="/shop/${escapeHtml(item.id)}" class="dx-home-merch-media" data-route="/shop/${escapeHtml(item.id)}">
        <img src="${escapeHtml(item.image)}" alt="${escapeHtml(name)}" />
      </a>
      <div class="dx-home-merch-info">
        <h3 class="dx-display dx-keep-case" style="margin:0;font-size:clamp(1.8rem,3.6vw,3rem);line-height:1;">${escapeHtml(name)}</h3>
        <div class="dx-merch-price" style="font-size:22px;color:var(--dx-accent);">${escapeHtml(formatVnd(item.priceVnd))}</div>
        ${
          colors.length > 0
            ? `<div class="dx-color-pills" id="dx-home-merch-colors">${renderColorPillsHtml(
                colors,
                ctx.lang,
                selectedColor
              )}</div>`
            : ""
        }
        ${
          sizes.length > 1
            ? `<div class="dx-size-pills" id="dx-home-merch-sizes">
                ${sizes
                  .map(
                    (sz, i) =>
                      `<button type="button" class="dx-size-pill ${i === 0 ? "is-active" : ""}" data-size="${escapeHtml(
                        sz
                      )}">${escapeHtml(sz)}</button>`
                  )
                  .join("")}
              </div>`
            : `<div class="dx-mono-muted">${
                ctx.lang === "vi" ? "Kích thước" : "Size"
              }: ${escapeHtml(selectedSize)}</div>`
        }
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
          <button type="button" class="dx-btn-red" id="dx-home-quick-add">
            ${ctx.lang === "vi" ? "MUA NGAY →" : "BUY NOW →"}
          </button>
          <a href="/shop/${escapeHtml(item.id)}" class="dx-outline-btn" data-route="/shop/${escapeHtml(item.id)}">
            ${ctx.lang === "vi" ? "CHI TIẾT" : "DETAILS"}
          </a>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll("[data-route]").forEach((a) => {
    a.addEventListener("click", (e) => {
      e.preventDefault();
      ctx.navigate(a.getAttribute("data-route"));
    });
  });

  container.querySelectorAll("#dx-home-merch-colors .dx-color-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      selectedColor = pill.getAttribute("data-color") || "";
      container.querySelectorAll("#dx-home-merch-colors .dx-color-pill").forEach((p) => {
        const active = p === pill;
        p.classList.toggle("is-active", active);
        p.setAttribute("aria-pressed", active ? "true" : "false");
      });
    });
  });

  container.querySelectorAll("#dx-home-merch-sizes .dx-size-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      selectedSize = pill.getAttribute("data-size");
      container
        .querySelectorAll("#dx-home-merch-sizes .dx-size-pill")
        .forEach((p) => p.classList.remove("is-active"));
      pill.classList.add("is-active");
    });
  });

  const quickAdd = container.querySelector("#dx-home-quick-add");
  if (quickAdd) {
    quickAdd.addEventListener("click", async () => {
      quickAdd.disabled = true;
      await ctx.cartAction({
        action: "add",
        productId: item.id,
        size: selectedSize,
        color: selectedColor,
        quantity: 1,
      });
      quickAdd.disabled = false;
      ctx.navigate("/checkout");
    });
  }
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
      <span class="dx-index">${ctx.lang === "vi" ? "(CỬA HÀNG)" : "(SHOP)"}</span>
      <h2 class="dx-page-title" style="margin-top:6px;">${
        ctx.lang === "vi"
          ? 'CỬA HÀNG <em class="dx-serif-accent">chính thức</em>'
          : 'OFFICIAL <em class="dx-serif-accent">shop</em>'
      }</h2>
    </div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;">
      <a href="/orders" class="dx-outline-btn" data-route="/orders">${
        ctx.lang === "vi" ? "ĐƠN HÀNG CỦA TÔI" : "MY ORDERS"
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
  filtered.forEach((item, idx) => {
    const soldOut = item.inStock === false;
    const sizes = Array.isArray(item.sizes) && item.sizes.length ? item.sizes : ["90x90cm"];
    const colors = Array.isArray(item.colors) ? item.colors : [];
    let selectedSize = sizes[0];
    let selectedColor = colors[0]?.id || "";
    const card = document.createElement("article");
    card.className = "dx-merch-card";
    card.innerHTML = `
      <button type="button" class="dx-merch-thumb-btn" aria-label="${escapeHtml(loc(item.name, ctx.lang))}">
        <img class="dx-merch-thumb" src="${escapeHtml(item.image)}" alt="${escapeHtml(loc(item.name, ctx.lang))}" />
      </button>
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span class="dx-mono-muted">(${String(idx + 1).padStart(2, "0")})</span>
        <span class="dx-merch-price">${escapeHtml(formatVnd(item.priceVnd))}</span>
      </div>
      <h3 class="dx-merch-name dx-keep-case">${escapeHtml(loc(item.name, ctx.lang))}</h3>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <span class="dx-badge-tag is-red">${escapeHtml(loc(item.badge, ctx.lang))}</span>
        <span class="dx-badge-tag is-muted">${escapeHtml(sizes[0])}</span>
      </div>
      ${
        colors.length > 0
          ? `<div class="dx-color-pills is-compact">${renderColorPillsHtml(
              colors,
              ctx.lang,
              selectedColor
            )}</div>`
          : ""
      }
      <div style="display:flex;gap:8px;margin-top:auto;padding-top:10px;border-top:1px solid var(--dx-border);">
        ${
          sizes.length > 1
            ? `<select class="dx-select" style="width:auto;padding:8px 10px;" aria-label="Kích thước">
                ${sizes.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("")}
              </select>`
            : ""
        }
        <button type="button" class="dx-btn-primary" style="flex:1;padding:9px 12px;" ${soldOut ? "disabled" : ""}>
          ${
            soldOut
              ? ctx.lang === "vi"
                ? "HẾT HÀNG"
                : "SOLD OUT"
              : ctx.lang === "vi"
              ? "THÊM VÀO GIỎ"
              : "ADD TO CART"
          }
        </button>
      </div>
    `;

    card.querySelector(".dx-merch-thumb-btn").addEventListener("click", () => {
      ctx.navigate(`/shop/${item.id}`);
    });

    card.querySelectorAll(".dx-color-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        selectedColor = pill.getAttribute("data-color") || "";
        card.querySelectorAll(".dx-color-pill").forEach((p) => {
          const active = p === pill;
          p.classList.toggle("is-active", active);
          p.setAttribute("aria-pressed", active ? "true" : "false");
        });
      });
    });

    const addBtn = card.querySelector(".dx-btn-primary");
    const sel = card.querySelector("select");
    if (sel) {
      sel.addEventListener("change", () => {
        selectedSize = sel.value;
      });
    }
    if (!soldOut && addBtn) {
      addBtn.addEventListener("click", async () => {
        addBtn.disabled = true;
        await ctx.cartAction({
          action: "add",
          productId: item.id,
          size: sel ? sel.value : selectedSize,
          color: selectedColor,
          quantity: 1,
        });
        addBtn.disabled = false;
        ctx.openCartDrawer();
      });
    }

    grid.appendChild(card);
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
          ctx.lang === "vi" ? "Quay lại cửa hàng" : "Back to shop"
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
  const sizes = Array.isArray(item.sizes) && item.sizes.length ? item.sizes : ["90x90cm"];
  const colors = Array.isArray(item.colors) ? item.colors : [];
  let selectedSize = sizes[0];
  let selectedColor = colors[0] || null;
  let quantity = 1;
  const soldOut = item.inStock === false;

  const topBar = document.createElement("div");
  topBar.style.cssText =
    "display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:24px;";

  const backBtn = document.createElement("a");
  backBtn.href = "/shop";
  backBtn.className = "dx-outline-btn";
  backBtn.textContent = ctx.lang === "vi" ? "← QUAY LẠI CỬA HÀNG" : "← BACK TO SHOP";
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

    <div style="display:flex;flex-direction:column;gap:18px;">
      <div>
        <span class="dx-mono-muted">${
          soldOut
            ? ctx.lang === "vi"
              ? "Hết hàng"
              : "Out of stock"
            : ctx.lang === "vi"
            ? "Còn hàng"
            : "In stock"
        }</span>
      </div>

      <h2 class="dx-page-title dx-keep-case" style="margin:0;">${escapeHtml(loc(item.name, ctx.lang))}</h2>
      <div class="dx-merch-price" style="font-size:26px;color:var(--dx-accent);">${escapeHtml(formatVnd(item.priceVnd))}</div>
      <p class="dx-card-text">${escapeHtml(loc(item.description, ctx.lang))}</p>

      ${
        colors.length > 0
          ? `<div>
              <div class="dx-mono-muted" style="margin-bottom:8px;">${
                ctx.lang === "vi" ? "CHỌN MÀU" : "SELECT COLOR"
              }</div>
              <div class="dx-color-pills" id="dx-pdp-colors">
                ${renderColorPillsHtml(colors, ctx.lang, selectedColor?.id || "")}
              </div>
            </div>`
          : ""
      }

      ${
        sizes.length > 1
          ? `<div>
              <div class="dx-mono-muted" style="margin-bottom:8px;">${
                ctx.lang === "vi" ? "CHỌN KÍCH THƯỚC" : "SELECT SIZE"
              }</div>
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
          : `<div class="dx-mono-muted">${
              ctx.lang === "vi" ? "KÍCH THƯỚC" : "SIZE"
            }: ${escapeHtml(selectedSize)}</div>`
      }

      <div>
        <div class="dx-mono-muted" style="margin-bottom:8px;">${
          ctx.lang === "vi" ? "SỐ LƯỢNG" : "QUANTITY"
        }</div>
        <div class="dx-qty-ctrl">
          <button type="button" class="dx-qty-btn" id="dx-pdp-minus" aria-label="Giảm số lượng">−</button>
          <span class="dx-qty-val" id="dx-pdp-qty">1</span>
          <button type="button" class="dx-qty-btn" id="dx-pdp-plus" aria-label="Tăng số lượng">+</button>
        </div>
      </div>

      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button type="button" class="dx-btn-red" id="dx-pdp-buy-now" style="flex:1;" ${soldOut ? "disabled" : ""}>
          ${ctx.lang === "vi" ? "MUA NGAY →" : "BUY NOW →"}
        </button>
        <button type="button" class="dx-btn-primary" id="dx-pdp-add" style="flex:1;" ${soldOut ? "disabled" : ""}>
          ${ctx.lang === "vi" ? "THÊM VÀO GIỎ" : "ADD TO CART"}
        </button>
      </div>

      <div class="dx-panel" style="padding:18px;">
        <div class="dx-index" style="margin-bottom:6px;">${
          ctx.lang === "vi" ? "THÔNG SỐ SẢN PHẨM" : "SPECIFICATIONS"
        }</div>
        <table class="dx-spec-table">
          <tbody>
            ${(item.specs || [])
              .map(
                (sp) =>
                  `<tr><th>${escapeHtml(loc(sp.label, ctx.lang))}</th><td>${escapeHtml(
                    loc(sp.value, ctx.lang)
                  )}</td></tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>

      <div class="dx-panel" style="padding:18px;">
        <div class="dx-index" style="margin-bottom:8px;">${
          ctx.lang === "vi" ? "HƯỚNG DẪN BẢO QUẢN & GIAO HÀNG" : "CARE & SHIPPING"
        }</div>
        <ul style="margin:0 0 12px;padding-left:18px;font-size:13px;color:var(--dx-text-body);">
          ${(item.care || []).map((c) => `<li>${escapeHtml(loc(c, ctx.lang))}</li>`).join("")}
        </ul>
        <p class="dx-card-text" style="font-size:13px;">${escapeHtml(
          loc(item.shippingPolicy, ctx.lang)
        )}</p>
      </div>
    </div>
  `;
  container.appendChild(layout);

  // Sticky Bottom Purchase Bar (sontungmtp.world signature shop UX)
  const stickyBar = document.createElement("div");
  stickyBar.className = "dx-sticky-buy-bar";
  stickyBar.innerHTML = `
    <div class="dx-sticky-buy-inner">
      <div>
        <div class="dx-mono" style="color:var(--dx-text);font-weight:600;">${escapeHtml(
          loc(item.name, ctx.lang)
        )} · <span id="dx-sticky-meta">${escapeHtml(
          [selectedColor ? loc(selectedColor.label, ctx.lang) : "", selectedSize]
            .filter(Boolean)
            .join(" · ")
        )} · x1</span></div>
        <div class="dx-mono" style="color:var(--dx-accent);">${escapeHtml(formatVnd(item.priceVnd))}</div>
      </div>
      <div style="display:flex;gap:10px;">
        <button type="button" class="dx-outline-btn" id="dx-sticky-add" ${soldOut ? "disabled" : ""}>
          ${ctx.lang === "vi" ? "+ GIỎ HÀNG" : "+ CART"}
        </button>
        <button type="button" class="dx-btn-red" id="dx-sticky-buy" ${soldOut ? "disabled" : ""}>
          ${ctx.lang === "vi" ? "ĐẶT HÀNG NGAY →" : "ORDER NOW →"}
        </button>
      </div>
    </div>
  `;
  container.appendChild(stickyBar);

  // Event bindings
  const mainImg = layout.querySelector("#dx-pdp-main");
  layout.querySelectorAll(".dx-pdp-thumb").forEach((tb) => {
    tb.addEventListener("click", () => {
      mainImg.src = tb.getAttribute("data-src");
      layout.querySelectorAll(".dx-pdp-thumb").forEach((el) => el.classList.remove("is-active"));
      tb.classList.add("is-active");
    });
  });

  const stickyMeta = stickyBar.querySelector("#dx-sticky-meta");
  const syncMeta = () => {
    const variant = [
      selectedColor ? loc(selectedColor.label, ctx.lang) : "",
      selectedSize,
    ]
      .filter(Boolean)
      .join(" · ");
    if (stickyMeta) stickyMeta.textContent = `${variant} · x${quantity}`;
  };

  layout.querySelectorAll("#dx-pdp-colors .dx-color-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      const id = pill.getAttribute("data-color") || "";
      selectedColor = colors.find((c) => c.id === id) || selectedColor;
      layout.querySelectorAll("#dx-pdp-colors .dx-color-pill").forEach((p) => {
        const active = p === pill;
        p.classList.toggle("is-active", active);
        p.setAttribute("aria-pressed", active ? "true" : "false");
      });
      syncMeta();
    });
  });

  layout.querySelectorAll("#dx-pdp-sizes .dx-size-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      selectedSize = pill.getAttribute("data-size");
      layout
        .querySelectorAll("#dx-pdp-sizes .dx-size-pill")
        .forEach((p) => p.classList.remove("is-active"));
      pill.classList.add("is-active");
      syncMeta();
    });
  });

  const qtyEl = layout.querySelector("#dx-pdp-qty");
  layout.querySelector("#dx-pdp-minus").addEventListener("click", () => {
    quantity = Math.max(1, quantity - 1);
    qtyEl.textContent = String(quantity);
    syncMeta();
  });
  layout.querySelector("#dx-pdp-plus").addEventListener("click", () => {
    quantity = Math.min(10, quantity + 1);
    qtyEl.textContent = String(quantity);
    syncMeta();
  });

  async function handleAdd(goCheckout) {
    await ctx.cartAction({
      action: "add",
      productId: item.id,
      size: selectedSize,
      color: selectedColor?.id || "",
      quantity,
    });
    if (goCheckout) {
      ctx.navigate("/checkout");
    } else {
      ctx.openCartDrawer();
    }
  }

  layout.querySelector("#dx-pdp-add")?.addEventListener("click", () => handleAdd(false));
  layout.querySelector("#dx-pdp-buy-now")?.addEventListener("click", () => handleAdd(true));
  stickyBar.querySelector("#dx-sticky-add")?.addEventListener("click", () => handleAdd(false));
  stickyBar.querySelector("#dx-sticky-buy")?.addEventListener("click", () => handleAdd(true));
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
        ctx.lang === "vi" ? "Mã giảm giá (VD: DX168)" : "Promo code (e.g. DX168)"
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
    ctx.closeCartDrawer();
    ctx.navigate("/checkout");
  });
}

export function renderCheckoutPage(container, ctx) {
  const cart = ctx.state.cart || { items: [], subtotalVnd: 0 };
  if (!cart.items || cart.items.length === 0) {
    container.innerHTML = `
      <div class="dx-page-header">
        <div>
          <div class="dx-section-kicker"><span class="dx-index">(CHECKOUT)</span></div>
          <h2 class="dx-page-title">${ctx.lang === "vi" ? "THANH TOÁN" : "CHECKOUT"}</h2>
        </div>
      </div>
      <div class="dx-panel" style="max-width:520px;">
        <p class="dx-card-text" style="margin-bottom:16px;">${
          ctx.lang === "vi" ? "Giỏ hàng của bạn đang trống." : "Your cart is empty."
        }</p>
        <a href="/shop" class="dx-btn-red" data-route="/shop">${
          ctx.lang === "vi" ? "QUAY LẠI CỬA HÀNG" : "BACK TO SHOP"
        }</a>
      </div>
    `;
    container.querySelector("[data-route]")?.addEventListener("click", (e) => {
      e.preventDefault();
      ctx.navigate("/shop");
    });
    return;
  }

  let shippingMethod = "standard";
  let paymentMethod = "bank_transfer";
  let promoCode = cart.appliedPromo?.code || "";

  const shipCfg = ctx.siteData?.shop?.shipping || {
    standardFeeVnd: 30000,
    expressFeeVnd: 50000,
    freeThresholdVnd: 1000000,
  };
  const promoDefs = ctx.siteData?.shop?.promoCodes || {};

  function computeLocalSummary() {
    const subtotal = cart.subtotalVnd || 0;
    let shipFee = shippingMethod === "express" ? shipCfg.expressFeeVnd : shipCfg.standardFeeVnd;
    if (shippingMethod === "standard" && subtotal >= shipCfg.freeThresholdVnd) shipFee = 0;

    let discount = 0;
    const def = promoDefs[promoCode.toUpperCase()];
    if (def) {
      if (def.type === "percent") discount = Math.round((subtotal * def.value) / 100);
      else if (def.type === "freeship" && shippingMethod === "standard") shipFee = 0;
    }
    const total = Math.max(0, subtotal - discount + shipFee);
    return { subtotal, shipFee, discount, total };
  }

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
      <div class="dx-section-kicker"><span class="dx-index">(CHECKOUT)</span><span class="dx-mono-muted">— 168 STUDIO OFFICIAL ORDER</span></div>
      <h2 class="dx-page-title">${ctx.lang === "vi" ? "ĐẶT HÀNG" : "CHECKOUT"}</h2>
    </div>
  `;
  container.appendChild(hdr);

  const isVi = ctx.lang === "vi";
  const grid = document.createElement("div");
  grid.className = "dx-checkout-grid";
  grid.innerHTML = `
    <form id="dx-checkout-form" class="dx-panel">
      <div class="dx-index" style="margin-bottom:14px;">${
        isVi ? "1. THÔNG TIN NHẬN HÀNG" : "1. SHIPPING DETAILS"
      }</div>
      <div class="dx-field">
        <label for="co-name">${isVi ? "Họ và tên người nhận *" : "Full name *"}</label>
        <input id="co-name" class="dx-input" required minlength="2" placeholder="${
          isVi ? "Nguyễn Văn A" : "Full name"
        }" value="${escapeHtml(
          ctx.state.user?.displayName || savedProfile.name || ""
        )}" />
      </div>
      <div class="dx-grid-2" style="gap:14px;">
        <div class="dx-field">
          <label for="co-phone">${isVi ? "Số điện thoại *" : "Phone number *"}</label>
          <input id="co-phone" class="dx-input" type="tel" required placeholder="0901234567" value="${escapeHtml(
            ctx.state.user?.phone || savedProfile.phone || ""
          )}" />
        </div>
        <div class="dx-field">
          <label for="co-email">${isVi ? "Email nhận xác nhận *" : "Confirmation email *"}</label>
          <input id="co-email" class="dx-input" type="email" required placeholder="you@example.com" value="${escapeHtml(
            ctx.state.user?.email || savedProfile.email || ""
          )}" />
        </div>
      </div>
      <div class="dx-grid-2" style="gap:14px;">
        <div class="dx-field">
          <label for="co-province">${isVi ? "Tỉnh / Thành phố" : "Province / City"}</label>
          <input id="co-province" class="dx-input" placeholder="${
            isVi ? "TP. Hồ Chí Minh" : "Ho Chi Minh City"
          }" value="${escapeHtml(
            ctx.state.user?.province || savedProfile.province || ""
          )}" />
        </div>
        <div class="dx-field">
          <label for="co-address">${isVi ? "Địa chỉ chi tiết *" : "Street address *"}</label>
          <input id="co-address" class="dx-input" required minlength="5" placeholder="${
            isVi ? "Số nhà, đường, phường/xã" : "Street, ward, district"
          }" value="${escapeHtml(
            ctx.state.user?.address || savedProfile.address || ""
          )}" />
        </div>
      </div>
      <div class="dx-field">
        <label for="co-note">${isVi ? "Ghi chú cho 168 Studio" : "Order note for 168 Studio"}</label>
        <textarea id="co-note" class="dx-textarea" rows="2" placeholder="${
          isVi ? "Ví dụ: Giao giờ hành chính..." : "Delivery instructions..."
        }"></textarea>
      </div>

      <div class="dx-index" style="margin:18px 0 10px;">${isVi ? "2. VẬN CHUYỂN" : "2. SHIPPING"}</div>
      <label class="dx-radio-card is-selected" data-ship-card="standard">
        <div style="display:flex;gap:10px;align-items:flex-start;">
          <input type="radio" name="shippingMethod" value="standard" checked />
          <div>
            <strong>${isVi ? "Tiêu chuẩn (2–4 ngày)" : "Standard (2–4 days)"}</strong>
            <div class="dx-mono-muted">${
              isVi ? "Miễn phí từ" : "Free over"
            } ${escapeHtml(formatVnd(shipCfg.freeThresholdVnd))}</div>
          </div>
        </div>
        <span class="dx-mono">${escapeHtml(formatVnd(shipCfg.standardFeeVnd))}</span>
      </label>
      <label class="dx-radio-card" data-ship-card="express">
        <div style="display:flex;gap:10px;align-items:flex-start;">
          <input type="radio" name="shippingMethod" value="express" />
          <div>
            <strong>${isVi ? "Hỏa tốc (1–2 ngày)" : "Express (1–2 days)"}</strong>
          </div>
        </div>
        <span class="dx-mono">${escapeHtml(formatVnd(shipCfg.expressFeeVnd))}</span>
      </label>

      <div class="dx-index" style="margin:18px 0 10px;">${isVi ? "3. THANH TOÁN" : "3. PAYMENT"}</div>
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
    </form>

    <aside class="dx-panel">
      <div class="dx-index" style="margin-bottom:14px;">${
        isVi ? "TÓM TẮT ĐƠN HÀNG" : "ORDER SUMMARY"
      }</div>
      <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:16px;">
        ${cart.items
          .map(
            (i) => `
          <div style="display:flex;justify-content:space-between;gap:10px;font-size:13px;padding-bottom:10px;border-bottom:1px solid var(--dx-border);">
            <div>
              <strong style="color:#fff;">${escapeHtml(loc(i.name, ctx.lang))}</strong>
              <div class="dx-mono-muted">${escapeHtml(formatItemVariant(i, ctx.lang))} × ${i.quantity}</div>
            </div>
            <span class="dx-mono">${escapeHtml(formatVnd(i.lineTotalVnd))}</span>
          </div>`
          )
          .join("")}
      </div>

      <div style="display:flex;gap:8px;margin-bottom:14px;">
        <input id="dx-co-promo" class="dx-input" style="padding:8px 10px;font-size:12px;" placeholder="${
          isVi ? "Mã ưu đãi (DX168 / FREESHIP)" : "Promo code (DX168 / FREESHIP)"
        }" value="${escapeHtml(
          promoCode
        )}" />
        <button type="button" id="dx-co-promo-apply" class="dx-outline-btn">${
          isVi ? "Áp dụng" : "Apply"
        }</button>
      </div>

      <div id="dx-co-totals" style="display:flex;flex-direction:column;gap:8px;font-size:14px;"></div>
    </aside>
  `;
  container.appendChild(grid);

  const totalsEl = grid.querySelector("#dx-co-totals");
  function renderTotals() {
    const s = computeLocalSummary();
    totalsEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;"><span>${
        isVi ? "Tạm tính" : "Subtotal"
      }</span><span>${escapeHtml(
        formatVnd(s.subtotal)
      )}</span></div>
      ${
        s.discount > 0
          ? `<div style="display:flex;justify-content:space-between;color:var(--dx-accent);"><span>${
              isVi ? "Giảm giá" : "Discount"
            } (${escapeHtml(
              promoCode.toUpperCase()
            )})</span><span>-${escapeHtml(formatVnd(s.discount))}</span></div>`
          : ""
      }
      <div style="display:flex;justify-content:space-between;"><span>${
        isVi ? "Phí vận chuyển" : "Shipping"
      }</span><span>${
        s.shipFee === 0 ? (isVi ? "Miễn phí" : "Free") : escapeHtml(formatVnd(s.shipFee))
      }</span></div>
      <div style="display:flex;justify-content:space-between;padding-top:10px;border-top:1px solid var(--dx-border-strong);font-size:18px;font-weight:700;color:#fff;">
        <span>${isVi ? "Tổng thanh toán" : "Total"}</span>
        <span style="color:var(--dx-accent);">${escapeHtml(formatVnd(s.total))}</span>
      </div>
    `;
  }
  renderTotals();

  grid.querySelectorAll('input[name="shippingMethod"]').forEach((r) => {
    r.addEventListener("change", () => {
      shippingMethod = r.value;
      grid.querySelectorAll("[data-ship-card]").forEach((c) => {
        c.classList.toggle("is-selected", c.getAttribute("data-ship-card") === shippingMethod);
      });
      renderTotals();
    });
  });

  grid.querySelectorAll('input[name="paymentMethod"]').forEach((r) => {
    r.addEventListener("change", () => {
      paymentMethod = r.value;
      grid.querySelectorAll("[data-pay-card]").forEach((c) => {
        c.classList.toggle("is-selected", c.getAttribute("data-pay-card") === paymentMethod);
      });
    });
  });

  grid.querySelector("#dx-co-promo-apply").addEventListener("click", () => {
    promoCode = grid.querySelector("#dx-co-promo").value.trim().toUpperCase();
    renderTotals();
  });

  const form = grid.querySelector("#dx-checkout-form");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = form.querySelector("#dx-co-submit");
    const statusEl = form.querySelector("#dx-co-status");
    btn.disabled = true;
    statusEl.className = "dx-status-msg";
    statusEl.textContent = isVi ? "Đang tạo đơn hàng..." : "Creating order...";

    const customer = {
      name: form.querySelector("#co-name").value.trim(),
      phone: form.querySelector("#co-phone").value.trim(),
      email: form.querySelector("#co-email").value.trim(),
      province: form.querySelector("#co-province").value.trim(),
      address: form.querySelector("#co-address").value.trim(),
      note: form.querySelector("#co-note").value.trim(),
    };

    try {
      localStorage.setItem("dx_checkout_profile_v1", JSON.stringify(customer));
    } catch {}

    try {
      const res = await api.createOrder({
        useCart: true,
        customer,
        shippingMethod,
        paymentMethod,
        promoCode,
      });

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

function renderOrderSuccessView(container, order, vietQr, ctx) {
  const isVi = ctx.lang === "vi";
  container.innerHTML = `
    <div class="dx-page-header">
      <div>
        <div class="dx-section-kicker"><span class="dx-index">${
          isVi ? "(XÁC NHẬN)" : "(CONFIRMED)"
        }</span><span class="dx-mono-muted">— ${escapeHtml(
          order.orderId
        )}</span></div>
        <h2 class="dx-page-title">${
          isVi
            ? 'ĐẶT HÀNG <em class="dx-serif-accent">thành công</em>'
            : 'ORDER <em class="dx-serif-accent">confirmed</em>'
        }</h2>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button type="button" class="dx-outline-btn" id="dx-print-order">${
          isVi ? "IN HÓA ĐƠN" : "PRINT RECEIPT"
        }</button>
        <a href="/orders" class="dx-btn-primary" data-route="/orders">${
          isVi ? "ĐƠN HÀNG CỦA TÔI" : "MY ORDERS"
        }</a>
      </div>
    </div>

    <div class="dx-panel">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;margin-bottom:12px;">
        <div>
          <div class="dx-mono-muted">${isVi ? "MÃ ĐƠN HÀNG" : "ORDER ID"}</div>
          <div class="dx-display" style="font-size:28px;color:var(--dx-accent);">${escapeHtml(order.orderId)}</div>
        </div>
        <div style="text-align:right;">
          <span class="dx-badge-tag is-red">${escapeHtml(statusLabel(order.status, ctx.lang))}</span>
          <div class="dx-mono-muted" style="margin-top:6px;">${escapeHtml(
            paymentStatusLabel(order.paymentStatus, ctx.lang)
          )}</div>
        </div>
      </div>

      ${buildOrderStatusTimeline(order, ctx.lang)}

      <div class="dx-grid-2" style="margin-top:16px;">
        <div>
          <div class="dx-index" style="margin-bottom:6px;">${
            isVi ? "NGƯỜI NHẬN" : "RECIPIENT"
          }</div>
          <p class="dx-card-text">
            <strong>${escapeHtml(order.customerName)}</strong><br/>
            ${escapeHtml(order.phone)} · ${escapeHtml(order.email)}<br/>
            ${escapeHtml(order.address)}${order.province ? `, ${escapeHtml(order.province)}` : ""}
          </p>
        </div>
        <div>
          <div class="dx-index" style="margin-bottom:6px;">${
            isVi ? "SẢN PHẨM &amp; TỔNG CỘNG" : "ITEMS &amp; TOTAL"
          }</div>
          ${(order.items || [])
            .map(
              (i) =>
                `<div style="font-size:13px;">${escapeHtml(loc(i.name, ctx.lang))} (${escapeHtml(
                  formatItemVariant(i, ctx.lang)
                )}) × ${i.quantity} — <strong>${escapeHtml(formatVnd(i.lineTotalVnd))}</strong></div>`
            )
            .join("")}
          <div style="margin-top:8px;font-size:16px;font-weight:700;color:var(--dx-accent);">
            ${isVi ? "Tổng thanh toán:" : "Total:"} ${escapeHtml(formatVnd(order.totalVnd))}
          </div>
        </div>
      </div>

      <div id="dx-order-qr-slot"></div>
    </div>
  `;

  container.querySelector("#dx-print-order")?.addEventListener("click", () => window.print());
  container.querySelector("[data-route]")?.addEventListener("click", (e) => {
    e.preventDefault();
    ctx.navigate("/orders");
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
      <div class="dx-section-kicker"><span class="dx-index">(ORDERS)</span><span class="dx-mono-muted">— ${
        ctx.lang === "vi" ? "ĐƠN HÀNG CỦA TÔI" : "MY ORDERS"
      }</span></div>
      <h2 class="dx-page-title">${
        ctx.lang === "vi"
          ? 'ĐƠN HÀNG <em class="dx-serif-accent">của tôi</em>'
          : 'MY <em class="dx-serif-accent">orders</em>'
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
          ctx.lang === "vi" ? "VÀO CỬA HÀNG →" : "GO TO SHOP →"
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
      card.className = "dx-panel";
      card.style.marginBottom = "18px";
      const renderCard = (o, qr) => {
        card.innerHTML = `
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;margin-bottom:12px;">
            <div>
              <div class="dx-display" style="font-size:24px;color:var(--dx-accent);">${escapeHtml(
                o.orderId
              )}</div>
              <div class="dx-mono-muted">${escapeHtml(
                new Date(o.createdAt).toLocaleString(ctx.lang === "vi" ? "vi-VN" : "en-US")
              )}</div>
            </div>
            <div style="text-align:right;">
              <span class="dx-badge-tag is-red">${escapeHtml(
                statusLabel(o.status, ctx.lang)
              )}</span>
              <div class="dx-mono-muted" style="margin-top:6px;">${escapeHtml(
                paymentStatusLabel(o.paymentStatus, ctx.lang)
              )}</div>
            </div>
          </div>

          ${buildOrderStatusTimeline(o, ctx.lang)}

          <div class="dx-grid-2" style="margin-top:14px;">
            <div>
              <div class="dx-index" style="margin-bottom:6px;">${
                ctx.lang === "vi" ? "NGƯỜI NHẬN" : "RECIPIENT"
              }</div>
              <p class="dx-card-text">
                <strong>${escapeHtml(o.customerName)}</strong><br/>
                ${escapeHtml(o.phone)} · ${escapeHtml(o.email)}<br/>
                ${escapeHtml(o.address)}${o.province ? `, ${escapeHtml(o.province)}` : ""}
              </p>
            </div>
            <div>
              <div class="dx-index" style="margin-bottom:6px;">${
                ctx.lang === "vi" ? "SẢN PHẨM" : "ITEMS"
              }</div>
              ${(o.items || [])
                .map(
                  (i) =>
                    `<div style="font-size:13px;">${escapeHtml(
                      loc(i.name, ctx.lang)
                    )} (${escapeHtml(formatItemVariant(i, ctx.lang))}) × ${i.quantity} — <strong>${escapeHtml(
                      formatVnd(i.lineTotalVnd)
                    )}</strong></div>`
                )
                .join("")}
              <div style="margin-top:8px;font-size:16px;font-weight:700;color:var(--dx-accent);">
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
