import { api, escapeHtml, formatVnd, loc, sanitizeUrl } from "../lib/api.js";
import { paymentStatusLabel, statusLabel } from "./shop.js";

const ORDER_STATUSES = ["pending", "confirmed", "paid", "shipping", "completed", "cancelled"];
const PAYMENT_STATUSES = ["unpaid", "cod_pending", "awaiting_verification", "paid", "refunded"];

function csvSafeCell(value) {
  const raw = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadCsv(filename, headers, rows) {
  const csv = [
    headers.map(csvSafeCell).join(","),
    ...rows.map((r) => r.map(csvSafeCell).join(",")),
  ].join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function copyText(text, btn) {
  if (!navigator.clipboard) return;
  navigator.clipboard.writeText(String(text || "")).then(() => {
    if (!btn) return;
    const prev = btn.textContent;
    btn.textContent = "Đã copy ✓";
    setTimeout(() => {
      btn.textContent = prev;
    }, 1200);
  }).catch(() => {});
}

export async function renderAdminPage(container, ctx) {
  const adminState = {
    tab: "overview",
    authInfo: null,
    ordersData: null,
    catalogData: null,
    audienceData: null,
    settingsData: null,
    search: "",
    statusFilter: "all",
    payFilter: "all",
    drawerOrderId: "",
    toast: null,
  };

  function showToast(text, isError = false) {
    adminState.toast = { text, isError };
    const box = container.querySelector("#adm-toast");
    if (!box) return;
    box.className = `dx-status-msg ${isError ? "is-error" : "is-ok"}`;
    box.textContent = text;
    box.style.display = "block";
    window.clearTimeout(showToast._t);
    showToast._t = window.setTimeout(() => {
      if (box) box.style.display = "none";
      adminState.toast = null;
    }, 3200);
  }

  function renderHeader() {
    const hdr = document.createElement("div");
    hdr.className = "dx-page-header dx-adm-header";
    const pendingTotal =
      adminState.ordersData?.stats?.actionRequiredCount ??
      (adminState.ordersData?.stats?.pendingCount || 0);
    const notifSupported = typeof window !== "undefined" && "Notification" in window;
    const notifPerm = notifSupported ? window.Notification.permission : "unsupported";
    const notifLabel =
      notifPerm === "granted"
        ? "🔔 THÔNG BÁO: BẬT"
        : notifPerm === "denied"
        ? "🔕 THÔNG BÁO: BỊ CHẶN"
        : "🔔 BẬT THÔNG BÁO";

    const adminEmail = adminState.authInfo?.user?.email || "";

    hdr.innerHTML = `
      <div>
        <div class="dx-section-kicker"><span class="dx-index">(168 STUDIO)</span><span class="dx-mono-muted">— CONTROL CENTER</span></div>
        <h2 class="dx-page-title">STUDIO <em class="dx-serif-accent">admin</em></h2>
        ${
          adminState.ordersData && adminEmail
            ? `<div class="dx-mono-muted" style="margin-top:4px;">Admin: ${escapeHtml(adminEmail)}</div>`
            : ""
        }
      </div>
      ${
        adminState.ordersData
          ? `<div class="dx-adm-top-actions">
              ${
                pendingTotal > 0
                  ? `<span class="dx-adm-alert-pill">${pendingTotal} ĐƠN CẦN XỬ LÝ</span>`
                  : ""
              }
              ${
                notifSupported
                  ? `<button type="button" id="adm-notif-perm" class="dx-outline-btn">${notifLabel}</button>`
                  : ""
              }
              <button type="button" id="adm-refresh" class="dx-outline-btn">LÀM MỚI</button>
              <button type="button" id="adm-logout" class="dx-outline-btn">ĐĂNG XUẤT</button>
            </div>`
          : ""
      }
    `;
    return hdr;
  }

  function renderLoginBox(errMsg = "") {
    container.innerHTML = "";
    container.appendChild(renderHeader());
    const auth = adminState.authInfo || {};
    const user = auth.user || null;
    const isSignedInNonAdmin = Boolean(auth.authenticated && user && !user.isAdmin);
    const box = document.createElement("div");
    box.className = "dx-panel";
    box.style.maxWidth = "480px";

    if (isSignedInNonAdmin) {
      box.innerHTML = `
        <div class="dx-index" style="margin-bottom:10px;">KHÔNG CÓ QUYỀN TRUY CẬP</div>
        <p class="dx-card-text" style="margin-bottom:10px;">
          Bạn đang đăng nhập bằng tài khoản <strong>${escapeHtml(user.email || "")}</strong>.
        </p>
        <p class="dx-card-text" style="margin-bottom:16px;">
          Chỉ tài khoản được gán quyền Admin (mặc định: <code>168studiodx@gmail.com</code>) mới có thể truy cập Control Center.
        </p>
        <div style="display:grid;gap:8px;">
          <button type="button" id="adm-switch-account" class="dx-btn-red" style="width:100%;">ĐỔI TÀI KHOẢN GOOGLE</button>
          <a href="/" class="dx-outline-btn" style="width:100%;text-align:center;">VỀ TRANG CHỦ</a>
        </div>
        ${errMsg ? `<div class="dx-status-msg is-error" style="margin-top:12px;">${escapeHtml(errMsg)}</div>` : ""}
      `;
      box.querySelector("#adm-switch-account")?.addEventListener("click", async () => {
        await api.logout().catch(() => {});
        window.location.href = "/api/auth/google?returnTo=/admin";
      });
    } else {
      box.innerHTML = `
        <div class="dx-index" style="margin-bottom:10px;">ĐĂNG NHẬP STUDIO ADMIN</div>
        <p class="dx-card-text" style="margin-bottom:16px;">
          Đăng nhập bằng tài khoản Google được cấp quyền Admin (mặc định: <code>168studiodx@gmail.com</code>) để truy cập bảng điều khiển 168 Studio.
        </p>
        ${
          auth.googleConfigured
            ? `<a href="/api/auth/google?returnTo=/admin" class="dx-btn-red" style="width:100%;text-align:center;">ĐĂNG NHẬP VỚI GOOGLE</a>`
            : `<div class="dx-status-msg is-error" style="margin-bottom:12px;">Google OAuth chưa được cấu hình (thiếu GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).</div>`
        }
        <a href="/" class="dx-outline-btn" style="width:100%;margin-top:8px;text-align:center;">VỀ TRANG CHỦ</a>
        ${errMsg ? `<div class="dx-status-msg is-error" style="margin-top:12px;">${escapeHtml(errMsg)}</div>` : ""}
      `;
    }
    container.appendChild(box);
  }

  async function refreshCurrentTab(forceAll = false) {
    if (forceAll || !adminState.ordersData) {
      adminState.ordersData = await api.adminGetOrders();
    }
    if ((adminState.tab === "catalog" || adminState.tab === "promos" || forceAll) && !adminState.catalogData) {
      adminState.catalogData = await api.adminGetCatalog();
    }
    if ((adminState.tab === "audience" || forceAll) && !adminState.audienceData) {
      adminState.audienceData = await api.adminGetAudience();
    }
    if ((adminState.tab === "settings" || forceAll) && !adminState.settingsData) {
      adminState.settingsData = await api.adminGetSettings();
    }
  }

  let orderPollTimer = 0;
  const knownOrderPayMap = new Map();

  function seedKnownOrders(orders) {
    knownOrderPayMap.clear();
    for (const o of orders || []) {
      if (o?.orderId) knownOrderPayMap.set(o.orderId, o.paymentStatus);
    }
  }

  function fireBrowserNotification(title, bodyText) {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (window.Notification.permission !== "granted") return;
    try {
      const n = new window.Notification(title, {
        body: bodyText,
        icon: "/assets/images/favicon-lg.png",
      });
      n.onclick = () => {
        window.focus();
        n.close();
      };
    } catch {}
  }

  function startOrderPolling() {
    window.clearInterval(orderPollTimer);
    orderPollTimer = window.setInterval(async () => {
      if (!adminState.ordersData) return;
      if (typeof document !== "undefined" && document.hidden) return;
      try {
        const fresh = await api.adminGetOrders();
        const freshOrders = fresh?.orders || [];
        let changed = false;
        for (const o of freshOrders) {
          const prevPay = knownOrderPayMap.get(o.orderId);
          if (prevPay === undefined) {
            changed = true;
            const shortId = `DX-${String(o.orderId || "").slice(-6)}`;
            fireBrowserNotification(
              `Đơn hàng mới ${shortId}`,
              `${o.customerName || "Khách hàng"} · ${formatVnd(o.totalVnd)}`
            );
            showToast(`Có đơn hàng mới ${shortId} (${formatVnd(o.totalVnd)})`);
          } else if (prevPay !== "awaiting_verification" && o.paymentStatus === "awaiting_verification") {
            changed = true;
            const shortId = `DX-${String(o.orderId || "").slice(-6)}`;
            fireBrowserNotification(
              `Khách báo đã chuyển khoản ${shortId}`,
              `${o.customerName || "Khách hàng"} · ${formatVnd(o.totalVnd)}`
            );
            showToast(`Đơn ${shortId} vừa báo đã chuyển khoản`);
          }
        }
        if (changed || freshOrders.length !== (adminState.ordersData?.orders || []).length) {
          adminState.ordersData = fresh;
          seedKnownOrders(freshOrders);
          renderShell();
        }
      } catch {}
    }, 15000);
  }

  async function bootAuthenticated() {
    adminState.authInfo = await api.getAuth().catch(() => null);
    if (!adminState.authInfo?.authenticated || !adminState.authInfo?.user?.isAdmin) {
      renderLoginBox();
      return;
    }
    try {
      adminState.ordersData = await api.adminGetOrders();
    } catch (err) {
      renderLoginBox(err.status === 401 || err.status === 403 ? "" : err.message || "Không thể truy cập Admin.");
      return;
    }
    seedKnownOrders(adminState.ordersData?.orders);
    if (typeof window !== "undefined" && "Notification" in window && window.Notification.permission === "default") {
      window.Notification.requestPermission().then(() => renderShell()).catch(() => {});
    }
    startOrderPolling();
    renderShell();
  }

  function renderShell() {
    container.innerHTML = "";
    container.appendChild(renderHeader());

    container.querySelector("#adm-notif-perm")?.addEventListener("click", async () => {
      if (!("Notification" in window)) return;
      if (window.Notification.permission === "denied") {
        showToast("Trình duyệt đang chặn thông báo. Hãy bật lại trong cài đặt trang web.", true);
        return;
      }
      const perm = await window.Notification.requestPermission();
      renderShell();
      if (perm === "granted") {
        showToast("Đã bật thông báo đơn hàng qua trình duyệt.");
        fireBrowserNotification("168 Studio Admin", "Bạn sẽ nhận thông báo khi có đơn hàng mới.");
      }
    });

    container.querySelector("#adm-refresh")?.addEventListener("click", async () => {
      adminState.ordersData = null;
      adminState.catalogData = null;
      adminState.audienceData = null;
      adminState.settingsData = null;
      await refreshCurrentTab(false);
      seedKnownOrders(adminState.ordersData?.orders);
      renderShell();
      showToast("Đã đồng bộ dữ liệu mới nhất.");
    });

    container.querySelector("#adm-logout")?.addEventListener("click", async () => {
      window.clearInterval(orderPollTimer);
      knownOrderPayMap.clear();
      await api.adminLogout().catch(() => {});
      adminState.ordersData = null;
      adminState.authInfo = null;
      await bootAuthenticated();
    });

    const tabs = [
      { id: "overview", label: "(01) TỔNG QUAN" },
      { id: "orders", label: `(02) ĐƠN HÀNG (${adminState.ordersData?.orders?.length || 0})` },
      { id: "catalog", label: "(03) SẢN PHẨM" },
      { id: "promos", label: "(04) MÃ GIẢM GIÁ" },
      { id: "audience", label: "(05) NGƯỜI DÙNG" },
      { id: "settings", label: "(06) HỆ THỐNG" },
    ];

    const nav = document.createElement("div");
    nav.className = "dx-adm-tabs";
    nav.setAttribute("role", "tablist");
    nav.innerHTML = tabs
      .map(
        (t) =>
          `<button type="button" role="tab" class="dx-adm-tab ${
            adminState.tab === t.id ? "is-active" : ""
          }" data-adm-tab="${t.id}" aria-selected="${adminState.tab === t.id}">${escapeHtml(
            t.label
          )}</button>`
      )
      .join("");
    container.appendChild(nav);

    const toast = document.createElement("div");
    toast.id = "adm-toast";
    toast.style.display = "none";
    toast.style.marginBottom = "16px";
    container.appendChild(toast);

    const body = document.createElement("div");
    body.id = "adm-tab-body";
    container.appendChild(body);

    nav.querySelectorAll("[data-adm-tab]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const nextTab = btn.dataset.admTab;
        if (!nextTab || nextTab === adminState.tab) return;
        adminState.tab = nextTab;
        nav.querySelectorAll("[data-adm-tab]").forEach((b) => {
          const active = b.dataset.admTab === nextTab;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-selected", String(active));
        });
        body.innerHTML = `<div class="dx-panel"><span class="dx-mono-muted">ĐANG TẢI DỮ LIỆU...</span></div>`;
        try {
          await refreshCurrentTab(false);
          renderActiveTab(body);
        } catch (err) {
          body.innerHTML = `<div class="dx-status-msg is-error">${escapeHtml(
            err.message || "Không thể tải dữ liệu."
          )}</div>`;
        }
      });
    });

    renderActiveTab(body);
    if (adminState.drawerOrderId) {
      openOrderDrawer(adminState.drawerOrderId);
    }
  }

  function renderActiveTab(body) {
    if (adminState.tab === "overview") return renderOverviewTab(body);
    if (adminState.tab === "orders") return renderOrdersTab(body);
    if (adminState.tab === "catalog") return renderCatalogTab(body);
    if (adminState.tab === "promos") return renderPromosTab(body);
    if (adminState.tab === "audience") return renderAudienceTab(body);
    if (adminState.tab === "settings") return renderSettingsTab(body);
  }

  /* ---------- (01) OVERVIEW ---------- */
  function renderOverviewTab(body) {
    const stats = adminState.ordersData?.stats || {};
    const orders = adminState.ordersData?.orders || [];
    const waitlist = adminState.ordersData?.waitlist || [];
    const series = Array.isArray(stats.dailySeries) ? stats.dailySeries : [];
    const maxRev = Math.max(1, ...series.map((d) => d.revenueVnd || 0));

    const urgentOrders = orders.filter(
      (o) =>
        o.status !== "cancelled" &&
        (o.paymentStatus === "awaiting_verification" || o.status === "pending")
    );

    body.innerHTML = `
      <div class="dx-stats-row">
        <div class="dx-stat-cell">
          <div class="dx-stat-val" style="color:var(--dx-accent);">${escapeHtml(
            formatVnd(stats.totalRevenueVnd || 0)
          )}</div>
          <div class="dx-mono-muted">DOANH THU DỰ KIẾN</div>
        </div>
        <div class="dx-stat-cell">
          <div class="dx-stat-val">${escapeHtml(formatVnd(stats.paidRevenueVnd || 0))}</div>
          <div class="dx-mono-muted">ĐÃ THU THỰC TẾ</div>
        </div>
        <div class="dx-stat-cell">
          <div class="dx-stat-val">${stats.pendingCount || 0} / ${stats.awaitingVerifyCount || 0}</div>
          <div class="dx-mono-muted">CHỜ XỬ LÝ / ĐỐI SOÁT CK</div>
        </div>
        <div class="dx-stat-cell">
          <div class="dx-stat-val">${stats.completedCount || 0} · ${waitlist.length}</div>
          <div class="dx-mono-muted">HOÀN TẤT · WAITLIST</div>
        </div>
      </div>

      <div class="dx-adm-grid-2">
        <div class="dx-panel">
          <div class="dx-adm-panel-head">
            <span class="dx-index">DOANH THU 7 NGÀY QUA</span>
            <span class="dx-mono-muted">${stats.totalOrders || 0} ĐƠN TỔNG</span>
          </div>
          <div class="dx-adm-chart">
            ${series
              .map((d) => {
                const pct = Math.max(6, Math.round(((d.revenueVnd || 0) / maxRev) * 100));
                return `
                  <div class="dx-adm-bar-col" title="${escapeHtml(d.label)}: ${escapeHtml(
                  formatVnd(d.revenueVnd || 0)
                )} (${d.orders} đơn)">
                    <div class="dx-adm-bar-val">${d.orders > 0 ? d.orders : ""}</div>
                    <div class="dx-adm-bar-track">
                      <div class="dx-adm-bar-fill" style="height:${d.revenueVnd > 0 ? pct : 3}%;"></div>
                    </div>
                    <div class="dx-adm-bar-lbl">${escapeHtml(d.label)}</div>
                  </div>
                `;
              })
              .join("")}
          </div>
        </div>

        <div class="dx-panel">
          <div class="dx-adm-panel-head">
            <span class="dx-index">VIỆC CẦN LÀM NGAY (${urgentOrders.length})</span>
            <button type="button" class="dx-outline-btn" id="ov-go-orders" style="padding:5px 12px;font-size:11px;">XEM TẤT CẢ →</button>
          </div>
          ${
            urgentOrders.length === 0
              ? `<p class="dx-card-text">Không có đơn hàng nào đang chờ duyệt hoặc đối soát chuyển khoản.</p>`
              : `<div class="dx-adm-urgent-list">
                  ${urgentOrders
                    .slice(0, 6)
                    .map(
                      (o) => `
                        <div class="dx-adm-urgent-row">
                          <div>
                            <strong>${escapeHtml(o.orderId)}</strong> · ${escapeHtml(o.customerName)}
                            <div class="dx-mono-muted">${escapeHtml(formatVnd(o.totalVnd))} · ${escapeHtml(
                        paymentStatusLabel(o.paymentStatus, "vi")
                      )}</div>
                          </div>
                          <div class="dx-adm-urgent-acts">
                            ${
                              o.paymentStatus === "awaiting_verification"
                                ? `<button type="button" class="dx-btn-red" data-quick-paid="${escapeHtml(
                                    o.orderId
                                  )}" style="padding:6px 10px;font-size:11px;">XÁC NHẬN CK</button>`
                                : ""
                            }
                            <button type="button" class="dx-outline-btn" data-open-order="${escapeHtml(
                              o.orderId
                            )}" style="padding:6px 10px;font-size:11px;">CHI TIẾT</button>
                          </div>
                        </div>
                      `
                    )
                    .join("")}
                </div>`
          }
        </div>
      </div>
    `;

    body.querySelector("#ov-go-orders")?.addEventListener("click", () => {
      adminState.tab = "orders";
      renderShell();
    });

    body.querySelectorAll("[data-open-order]").forEach((btn) => {
      btn.addEventListener("click", () => openOrderDrawer(btn.dataset.openOrder));
    });

    body.querySelectorAll("[data-quick-paid]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const orderId = btn.dataset.quickPaid;
        btn.disabled = true;
        btn.textContent = "...";
        try {
          const res = await api.adminUpdateOrder({
            orderId,
            status: "confirmed",
            paymentStatus: "paid",
          });
          adminState.ordersData = {
            ...adminState.ordersData,
            stats: res.stats,
            orders: adminState.ordersData.orders.map((o) =>
              o.orderId === orderId ? res.order : o
            ),
          };
          renderShell();
          showToast(`Đã xác nhận thanh toán cho ${orderId}.`);
        } catch (err) {
          btn.disabled = false;
          btn.textContent = "XÁC NHẬN CK";
          showToast(err.message || "Lỗi cập nhật đơn.", true);
        }
      });
    });
  }

  /* ---------- (02) ORDERS ---------- */
  function getFilteredOrders() {
    const orders = adminState.ordersData?.orders || [];
    const q = adminState.search.trim().toLowerCase();
    return orders.filter((o) => {
      if (adminState.statusFilter !== "all" && o.status !== adminState.statusFilter) return false;
      if (adminState.payFilter !== "all" && o.paymentStatus !== adminState.payFilter) return false;
      if (!q) return true;
      const hay = `${o.orderId} ${o.customerName} ${o.phone} ${o.email} ${o.trackingCode || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }

  function renderOrdersTab(body) {
    const filtered = getFilteredOrders();
    body.innerHTML = `
      <div class="dx-panel dx-adm-toolbar">
        <input id="adm-ord-search" type="search" class="dx-input" placeholder="Tìm mã đơn, tên khách, SĐT, email..." value="${escapeHtml(
          adminState.search
        )}" />
        <select id="adm-ord-status" class="dx-select">
          <option value="all">Tất cả trạng thái</option>
          ${ORDER_STATUSES.map(
            (s) =>
              `<option value="${s}" ${adminState.statusFilter === s ? "selected" : ""}>${escapeHtml(
                statusLabel(s, "vi")
              )}</option>`
          ).join("")}
        </select>
        <select id="adm-ord-pay" class="dx-select">
          <option value="all">Tất cả thanh toán</option>
          ${PAYMENT_STATUSES.map(
            (p) =>
              `<option value="${p}" ${adminState.payFilter === p ? "selected" : ""}>${escapeHtml(
                paymentStatusLabel(p, "vi")
              )}</option>`
          ).join("")}
        </select>
        <button type="button" id="adm-ord-export" class="dx-outline-btn">XUẤT CSV (${filtered.length})</button>
      </div>
      <div id="adm-ord-table-host"></div>
    `;

    const tableHost = body.querySelector("#adm-ord-table-host");

    const paintTable = () => {
      const list = getFilteredOrders();
      const exportBtn = body.querySelector("#adm-ord-export");
      if (exportBtn) exportBtn.textContent = `XUẤT CSV (${list.length})`;

      if (list.length === 0) {
        tableHost.innerHTML = `<div class="dx-panel"><p class="dx-card-text">Không có đơn hàng nào khớp bộ lọc.</p></div>`;
        return;
      }

      const wrap = document.createElement("div");
      wrap.className = "dx-table-wrap";
      wrap.innerHTML = `
        <table class="dx-table">
          <thead>
            <tr>
              <th>Mã đơn</th>
              <th>Khách hàng</th>
              <th>Sản phẩm</th>
              <th>Tổng tiền</th>
              <th>Thanh toán</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody></tbody>
        </table>
      `;
      const tbody = wrap.querySelector("tbody");
      list.forEach((o) => {
        const tr = document.createElement("tr");
        const itemsText = (o.items || [])
          .map((i) => {
            const variant = [
              i.colorLabel ? loc(i.colorLabel, ctx.lang) : i.color || "",
              i.size || "",
            ]
              .filter(Boolean)
              .join(" · ");
            return `${escapeHtml(loc(i.name, ctx.lang))}${
              variant ? ` (${escapeHtml(variant)})` : ""
            } ×${i.quantity}`;
          })
          .join("<br/>");
        tr.innerHTML = `
          <td>
            <button type="button" class="dx-adm-link-btn" data-open-drawer>${escapeHtml(o.orderId)}</button>
            <div class="dx-mono-muted">${escapeHtml(new Date(o.createdAt).toLocaleString("vi-VN"))}</div>
            ${o.trackingCode ? `<div class="dx-mono" style="font-size:10px;color:var(--dx-accent);">MVĐ: ${escapeHtml(o.trackingCode)}</div>` : ""}
          </td>
          <td>
            <strong>${escapeHtml(o.customerName)}</strong>
            <div class="dx-mono-muted">${escapeHtml(o.phone)} · ${escapeHtml(o.email)}</div>
            <div style="font-size:12px;color:var(--dx-text-muted);">${escapeHtml(o.address)}</div>
          </td>
          <td>${itemsText}</td>
          <td><strong style="color:var(--dx-accent);">${escapeHtml(formatVnd(o.totalVnd))}</strong></td>
          <td>
            <div class="dx-mono">${o.paymentMethod === "bank_transfer" ? "VietQR" : "COD"}</div>
            <select class="dx-select" data-pay-sel style="margin-top:6px;padding:6px 8px;font-size:11px;">
              ${PAYMENT_STATUSES.map(
                (ps) =>
                  `<option value="${ps}" ${o.paymentStatus === ps ? "selected" : ""}>${escapeHtml(
                    paymentStatusLabel(ps, "vi")
                  )}</option>`
              ).join("")}
            </select>
          </td>
          <td>
            <select class="dx-select" data-st-sel style="padding:6px 8px;font-size:11px;">
              ${ORDER_STATUSES.map(
                (st) =>
                  `<option value="${st}" ${o.status === st ? "selected" : ""}>${escapeHtml(
                    statusLabel(st, "vi")
                  )}</option>`
              ).join("")}
            </select>
          </td>
          <td>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="dx-btn-primary" style="padding:7px 10px;" data-save-btn>Lưu</button>
              <button type="button" class="dx-outline-btn" style="padding:7px 10px;font-size:11px;" data-open-drawer>Chi tiết</button>
            </div>
          </td>
        `;

        tr.querySelectorAll("[data-open-drawer]").forEach((el) => {
          el.addEventListener("click", () => openOrderDrawer(o.orderId));
        });

        const saveBtn = tr.querySelector("[data-save-btn]");
        const stSel = tr.querySelector("[data-st-sel]");
        const paySel = tr.querySelector("[data-pay-sel]");
        saveBtn.addEventListener("click", async () => {
          saveBtn.disabled = true;
          saveBtn.textContent = "...";
          try {
            const res = await api.adminUpdateOrder({
              orderId: o.orderId,
              status: stSel.value,
              paymentStatus: paySel.value,
            });
            adminState.ordersData = {
              ...adminState.ordersData,
              stats: res.stats,
              orders: adminState.ordersData.orders.map((item) =>
                item.orderId === o.orderId ? res.order : item
              ),
            };
            saveBtn.disabled = false;
            saveBtn.textContent = "Đã lưu ✓";
            showToast(`Đã lưu trạng thái đơn ${o.orderId}.`);
            setTimeout(() => {
              if (saveBtn) saveBtn.textContent = "Lưu";
            }, 1400);
          } catch (err) {
            saveBtn.disabled = false;
            saveBtn.textContent = "Lưu";
            showToast(err.message || "Không thể cập nhật đơn hàng.", true);
          }
        });
        tbody.appendChild(tr);
      });
      tableHost.innerHTML = "";
      tableHost.appendChild(wrap);
    };

    body.querySelector("#adm-ord-search").addEventListener("input", (e) => {
      adminState.search = e.target.value;
      paintTable();
    });
    body.querySelector("#adm-ord-status").addEventListener("change", (e) => {
      adminState.statusFilter = e.target.value;
      paintTable();
    });
    body.querySelector("#adm-ord-pay").addEventListener("change", (e) => {
      adminState.payFilter = e.target.value;
      paintTable();
    });
    body.querySelector("#adm-ord-export").addEventListener("click", () => {
      const list = getFilteredOrders();
      downloadCsv(
        `dx-orders-${new Date().toISOString().slice(0, 10)}.csv`,
        ["OrderID", "CreatedAt", "Customer", "Phone", "Email", "Address", "Payment", "PaymentStatus", "Status", "TrackingCode", "TotalVND"],
        list.map((o) => [
          o.orderId,
          o.createdAt,
          o.customerName,
          o.phone,
          o.email,
          `${o.address} ${o.province || ""}`.trim(),
          o.paymentMethod,
          o.paymentStatus,
          o.status,
          o.trackingCode || "",
          o.totalVnd,
        ])
      );
    });

    paintTable();
  }

  function openOrderDrawer(orderId) {
    const order = (adminState.ordersData?.orders || []).find((o) => o.orderId === orderId);
    if (!order) return;
    adminState.drawerOrderId = orderId;

    document.getElementById("dx-adm-drawer-backdrop")?.remove();
    const backdrop = document.createElement("div");
    backdrop.id = "dx-adm-drawer-backdrop";
    backdrop.className = "dx-adm-drawer-backdrop";
    backdrop.innerHTML = `
      <aside class="dx-adm-drawer" role="dialog" aria-modal="true" aria-label="Chi tiết đơn ${escapeHtml(
        order.orderId
      )}">
        <div class="dx-adm-drawer-head">
          <div>
            <span class="dx-index">CHI TIẾT ĐƠN HÀNG</span>
            <h3 style="margin-top:4px;">${escapeHtml(order.orderId)}</h3>
          </div>
          <div style="display:flex;gap:8px;">
            <button type="button" id="dr-print" class="dx-outline-btn" style="padding:6px 12px;font-size:11px;">IN PHIẾU</button>
            <button type="button" id="dr-close" class="dx-icon-btn" aria-label="Đóng">✕</button>
          </div>
        </div>

        <div class="dx-adm-drawer-body">
          <div class="dx-panel" style="margin-bottom:14px;">
            <div class="dx-index" style="margin-bottom:8px;">NGƯỜI NHẬN</div>
            <div><strong>${escapeHtml(order.customerName)}</strong></div>
            <div class="dx-mono-muted" style="margin-top:4px;">${escapeHtml(order.phone)} · ${escapeHtml(
      order.email
    )}</div>
            <div style="margin-top:6px;font-size:13px;">${escapeHtml(order.address)}</div>
            ${
              order.note
                ? `<div class="dx-mono-muted" style="margin-top:6px;">Ghi chú khách: ${escapeHtml(
                    order.note
                  )}</div>`
                : ""
            }
            <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">
              <button type="button" class="dx-outline-btn" id="dr-copy-phone" style="padding:5px 10px;font-size:11px;">COPY SĐT</button>
              <button type="button" class="dx-outline-btn" id="dr-copy-addr" style="padding:5px 10px;font-size:11px;">COPY ĐỊA CHỈ</button>
            </div>
          </div>

          <div class="dx-panel" style="margin-bottom:14px;">
            <div class="dx-index" style="margin-bottom:8px;">SẢN PHẨM</div>
            ${(order.items || [])
              .map(
                (i) => `
                  <div class="dx-adm-item-row">
                    <img src="${escapeHtml(sanitizeUrl(i.image || "", ""))}" alt="" class="dx-adm-item-img" />
                    <div style="flex:1;">
                      <strong>${escapeHtml(loc(i.name, "vi"))}</strong>
                      <div class="dx-mono-muted">${escapeHtml(
                        [i.colorLabel ? loc(i.colorLabel, "vi") : i.color || "", i.size || ""]
                          .filter(Boolean)
                          .join(" · ")
                      )} · ×${i.quantity}</div>
                    </div>
                    <strong>${escapeHtml(formatVnd(i.lineTotalVnd || i.unitPriceVnd * i.quantity))}</strong>
                  </div>
                `
              )
              .join("")}
            <div class="dx-adm-totals">
              <div><span>Tạm tính</span><span>${escapeHtml(formatVnd(order.subtotalVnd || 0))}</span></div>
              ${
                order.discountVnd > 0
                  ? `<div><span>Giảm giá (${escapeHtml(order.promoCode || "")})</span><span>-${escapeHtml(
                      formatVnd(order.discountVnd)
                    )}</span></div>`
                  : ""
              }
              <div><span>Vận chuyển</span><span>${escapeHtml(formatVnd(order.shippingFeeVnd || 0))}</span></div>
              <div class="dx-adm-total-main"><span>Tổng cộng (${
                order.paymentMethod === "bank_transfer" ? "VietQR" : "COD"
              })</span><span>${escapeHtml(formatVnd(order.totalVnd))}</span></div>
            </div>
          </div>

          <form id="dr-form" class="dx-panel" style="margin-bottom:14px;">
            <div class="dx-index" style="margin-bottom:10px;">CẬP NHẬT XỬ LÝ</div>
            <div class="dx-adm-grid-2">
              <div class="dx-field">
                <label for="dr-status">Trạng thái đơn</label>
                <select id="dr-status" class="dx-select">
                  ${ORDER_STATUSES.map(
                    (s) =>
                      `<option value="${s}" ${order.status === s ? "selected" : ""}>${escapeHtml(
                        statusLabel(s, "vi")
                      )}</option>`
                  ).join("")}
                </select>
              </div>
              <div class="dx-field">
                <label for="dr-pay">Thanh toán</label>
                <select id="dr-pay" class="dx-select">
                  ${PAYMENT_STATUSES.map(
                    (p) =>
                      `<option value="${p}" ${
                        order.paymentStatus === p ? "selected" : ""
                      }>${escapeHtml(paymentStatusLabel(p, "vi"))}</option>`
                  ).join("")}
                </select>
              </div>
            </div>
            <div class="dx-field">
              <label for="dr-track">Mã vận đơn</label>
              <input id="dr-track" class="dx-input" value="${escapeHtml(
                order.trackingCode || ""
              )}" placeholder="VD: SPXVN012345678" />
            </div>
            <div class="dx-field">
              <label for="dr-note">Ghi chú nội bộ Studio</label>
              <textarea id="dr-note" class="dx-input" rows="2" placeholder="Ghi chú đóng gói / đối soát...">${escapeHtml(
                order.adminNote || ""
              )}</textarea>
            </div>
            <button type="submit" class="dx-btn-red" style="width:100%;">LƯU THAY ĐỔI</button>
          </form>

          <div class="dx-panel">
            <div class="dx-index" style="margin-bottom:8px;">NHẬT KÝ TRẠNG THÁI</div>
            ${(order.statusHistory || [])
              .slice()
              .reverse()
              .map(
                (h) => `
                  <div style="padding:7px 0;border-bottom:1px solid var(--dx-border);font-size:12px;">
                    <strong>${escapeHtml(statusLabel(h.status, "vi"))}</strong>
                    <span class="dx-mono-muted"> · ${escapeHtml(
                      new Date(h.at).toLocaleString("vi-VN")
                    )}</span>
                    <div style="color:var(--dx-text-muted);margin-top:2px;">${escapeHtml(
                      h.note || ""
                    )}</div>
                  </div>
                `
              )
              .join("")}
          </div>
        </div>
      </aside>
    `;

    document.body.appendChild(backdrop);

    const closeDrawer = () => {
      adminState.drawerOrderId = "";
      backdrop.remove();
    };

    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeDrawer();
    });
    backdrop.querySelector("#dr-close").addEventListener("click", closeDrawer);
    backdrop.querySelector("#dr-print").addEventListener("click", () => window.print());
    backdrop
      .querySelector("#dr-copy-phone")
      .addEventListener("click", (e) => copyText(order.phone, e.currentTarget));
    backdrop
      .querySelector("#dr-copy-addr")
      .addEventListener("click", (e) => copyText(order.address, e.currentTarget));

    backdrop.querySelector("#dr-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = e.currentTarget.querySelector('button[type="submit"]');
      btn.disabled = true;
      btn.textContent = "ĐANG LƯU...";
      try {
        const res = await api.adminUpdateOrder({
          orderId: order.orderId,
          status: backdrop.querySelector("#dr-status").value,
          paymentStatus: backdrop.querySelector("#dr-pay").value,
          trackingCode: backdrop.querySelector("#dr-track").value.trim(),
          adminNote: backdrop.querySelector("#dr-note").value.trim(),
        });
        adminState.ordersData = {
          ...adminState.ordersData,
          stats: res.stats,
          orders: adminState.ordersData.orders.map((item) =>
            item.orderId === order.orderId ? res.order : item
          ),
        };
        closeDrawer();
        renderShell();
        showToast(`Đã cập nhật chi tiết đơn ${order.orderId}.`);
      } catch (err) {
        btn.disabled = false;
        btn.textContent = "LƯU THAY ĐỔI";
        showToast(err.message || "Không thể lưu đơn hàng.", true);
      }
    });
  }

  /* ---------- (03) CATALOG ---------- */
  function renderCatalogTab(body) {
    const items = adminState.catalogData?.items || [];

    body.innerHTML = `
      <div class="dx-panel">
        <div class="dx-adm-panel-head">
          <span class="dx-index">KHO HÀNG & TRẠNG THÁI SẢN PHẨM (${items.length})</span>
          <span class="dx-mono-muted">Áp dụng tức thì cho Shop & Checkout</span>
        </div>
        <div class="dx-adm-prod-list">
          ${items
            .map(
              (p) => `
                <form class="dx-adm-prod-row" data-prod-form="${escapeHtml(p.id)}">
                  <img src="${escapeHtml(sanitizeUrl(p.image || "", ""))}" alt="" class="dx-adm-item-img" />
                  <div style="flex:1;min-width:180px;">
                    <strong>${escapeHtml(loc(p.name, "vi"))}</strong>
                    <div class="dx-mono-muted">${escapeHtml(p.sku || p.id)} · ${escapeHtml(
                p.category || ""
              )}</div>
                  </div>
                  <div class="dx-adm-prod-fields">
                    <label class="dx-adm-mini-field">
                      <span>Giá (₫)</span>
                      <input type="number" name="priceVnd" class="dx-input" value="${Number(
                        p.priceVnd || 0
                      )}" min="0" step="1000" />
                    </label>
                    <label class="dx-adm-mini-field">
                      <span>Tồn kho</span>
                      <input type="number" name="stock" class="dx-input" value="${
                        typeof p.stock === "number" ? p.stock : ""
                      }" min="0" placeholder="∞" />
                    </label>
                    <label class="dx-adm-check">
                      <input type="checkbox" name="inStock" ${p.inStock !== false ? "checked" : ""} />
                      <span>Còn hàng</span>
                    </label>
                    <label class="dx-adm-check">
                      <input type="checkbox" name="comingSoon" ${p.comingSoon ? "checked" : ""} />
                      <span>Sắp ra mắt</span>
                    </label>
                    <button type="submit" class="dx-btn-primary" style="padding:8px 14px;">Lưu</button>
                  </div>
                </form>
              `
            )
            .join("")}
        </div>
      </div>
    `;

    body.querySelectorAll("[data-prod-form]").forEach((form) => {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const productId = form.dataset.prodForm;
        const btn = form.querySelector('button[type="submit"]');
        btn.disabled = true;
        btn.textContent = "...";
        try {
          const stockRaw = form.querySelector('[name="stock"]').value.trim();
          const res = await api.adminUpdateCatalog({
            kind: "product",
            productId,
            priceVnd: Number(form.querySelector('[name="priceVnd"]').value),
            stock: stockRaw === "" ? null : Number(stockRaw),
            inStock: form.querySelector('[name="inStock"]').checked,
            comingSoon: form.querySelector('[name="comingSoon"]').checked,
          });
          adminState.catalogData = res;
          renderCatalogTab(body);
          showToast(`Đã cập nhật sản phẩm ${productId}.`);
        } catch (err) {
          btn.disabled = false;
          btn.textContent = "Lưu";
          showToast(err.message || "Không thể cập nhật sản phẩm.", true);
        }
      });
    });
  }

  /* ---------- (04) PROMO CODES ---------- */
  function renderPromosTab(body) {
    const promoCodes = adminState.catalogData?.promoCodes || {};
    const promoUsage = adminState.catalogData?.promoUsage || {};
    const entries = Object.entries(promoCodes);

    body.innerHTML = `
      <div class="dx-adm-grid-2">
        <div class="dx-panel">
          <div class="dx-adm-panel-head">
            <span class="dx-index">DANH SÁCH MÃ GIẢM GIÁ (${entries.length})</span>
          </div>
          <div class="dx-adm-promo-list">
            ${
              entries.length === 0
                ? `<p class="dx-card-text">Chưa có mã giảm giá nào.</p>`
                : entries
                    .map(([code, pr]) => {
                      const valStr =
                        pr.type === "freeship"
                          ? "FREESHIP"
                          : pr.type === "fixed"
                          ? `-${formatVnd(pr.value || 0)}`
                          : `-${pr.value || 0}%`;
                      const used = promoUsage[code] || 0;
                      const limitStr = Number(pr.maxUses) > 0 ? `${used}/${pr.maxUses}` : `${used}/∞`;
                      const expStr = pr.expiresAt ? ` · HSD: ${pr.expiresAt}` : "";
                      const minStr = Number(pr.minSubtotalVnd) > 0 ? ` · Tối thiểu ${formatVnd(pr.minSubtotalVnd)}` : "";
                      return `
                        <div class="dx-adm-urgent-row">
                          <div>
                            <strong>${escapeHtml(code)}</strong>
                            <span class="dx-mono-muted"> · ${escapeHtml(valStr)} · Lượt: ${escapeHtml(
                        limitStr
                      )}${escapeHtml(expStr)}${escapeHtml(minStr)}</span>
                            <div style="font-size:12px;color:var(--dx-text-muted);">${escapeHtml(
                              loc(pr.label, "vi") || ""
                            )} ${pr.enabled === false ? "(Đang tắt)" : ""}</div>
                          </div>
                          <div style="display:flex;gap:6px;flex-wrap:wrap;">
                            <button type="button" class="dx-outline-btn" data-edit-promo="${escapeHtml(
                              code
                            )}" style="padding:5px 10px;font-size:11px;">SỬA</button>
                            <button type="button" class="dx-outline-btn" data-toggle-promo="${escapeHtml(
                              code
                            )}" data-next-enabled="${pr.enabled === false ? "1" : "0"}" style="padding:5px 10px;font-size:11px;">${
                        pr.enabled === false ? "BẬT" : "TẮT"
                      }</button>
                            <button type="button" class="dx-outline-btn" data-del-promo="${escapeHtml(
                              code
                            )}" style="padding:5px 10px;font-size:11px;">XOÁ</button>
                          </div>
                        </div>
                      `;
                    })
                    .join("")
            }
          </div>
        </div>

        <form id="adm-promo-form" class="dx-panel">
          <div class="dx-index" style="margin-bottom:12px;">TẠO / CHỈNH SỬA MÃ GIẢM GIÁ</div>
          <div class="dx-adm-grid-2">
            <div class="dx-field">
              <label for="pr-code">Mã code</label>
              <input id="pr-code" class="dx-input" required placeholder="VD: DX168" />
            </div>
            <div class="dx-field">
              <label for="pr-type">Loại ưu đãi</label>
              <select id="pr-type" class="dx-select">
                <option value="percent">Giảm theo %</option>
                <option value="fixed">Giảm số tiền (₫)</option>
                <option value="freeship">Miễn phí vận chuyển</option>
              </select>
            </div>
          </div>
          <div class="dx-adm-grid-2">
            <div class="dx-field">
              <label for="pr-val">Giá trị (% hoặc ₫)</label>
              <input id="pr-val" type="number" class="dx-input" value="10" min="0" />
            </div>
            <div class="dx-field">
              <label for="pr-min">Đơn tối thiểu (₫)</label>
              <input id="pr-min" type="number" class="dx-input" value="0" min="0" step="10000" />
            </div>
          </div>
          <div class="dx-adm-grid-2">
            <div class="dx-field">
              <label for="pr-max-uses">Giới hạn lượt dùng (0 = ∞)</label>
              <input id="pr-max-uses" type="number" class="dx-input" value="0" min="0" />
            </div>
            <div class="dx-field">
              <label for="pr-exp">Ngày hết hạn</label>
              <input id="pr-exp" type="date" class="dx-input" />
            </div>
          </div>
          <div class="dx-field">
            <label for="pr-label">Mô tả ngắn</label>
            <input id="pr-label" class="dx-input" placeholder="VD: Ưu đãi 168 Studio" />
          </div>
          <button type="submit" class="dx-btn-red" style="width:100%;">LƯU MÃ GIẢM GIÁ</button>
        </form>
      </div>
    `;

    body.querySelectorAll("[data-edit-promo]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const code = btn.dataset.editPromo;
        const pr = promoCodes[code];
        if (!pr) return;
        body.querySelector("#pr-code").value = code;
        body.querySelector("#pr-type").value = pr.type || "percent";
        body.querySelector("#pr-val").value = Number(pr.value || 0);
        body.querySelector("#pr-min").value = Number(pr.minSubtotalVnd || 0);
        body.querySelector("#pr-max-uses").value = Number(pr.maxUses || 0);
        body.querySelector("#pr-exp").value = pr.expiresAt || "";
        body.querySelector("#pr-label").value = loc(pr.label, "vi") || "";
        body.querySelector("#pr-code").focus();
      });
    });

    body.querySelectorAll("[data-toggle-promo]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const code = btn.dataset.togglePromo;
        const pr = promoCodes[code];
        if (!pr) return;
        try {
          adminState.catalogData = await api.adminUpdateCatalog({
            kind: "promo",
            code,
            type: pr.type,
            value: pr.value,
            minSubtotalVnd: pr.minSubtotalVnd || 0,
            maxUses: pr.maxUses || 0,
            expiresAt: pr.expiresAt || "",
            label: loc(pr.label, "vi"),
            enabled: btn.dataset.nextEnabled === "1",
          });
          renderPromosTab(body);
          showToast(`Đã cập nhật mã ${code}.`);
        } catch (err) {
          showToast(err.message || "Lỗi cập nhật mã giảm giá.", true);
        }
      });
    });

    body.querySelectorAll("[data-del-promo]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const code = btn.dataset.delPromo;
        try {
          adminState.catalogData = await api.adminUpdateCatalog({
            kind: "promo",
            code,
            deleted: true,
          });
          renderPromosTab(body);
          showToast(`Đã xoá mã ${code}.`);
        } catch (err) {
          showToast(err.message || "Không thể xoá mã.", true);
        }
      });
    });

    body.querySelector("#adm-promo-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = e.currentTarget.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        adminState.catalogData = await api.adminUpdateCatalog({
          kind: "promo",
          code: body.querySelector("#pr-code").value.trim(),
          type: body.querySelector("#pr-type").value,
          value: Number(body.querySelector("#pr-val").value || 0),
          minSubtotalVnd: Number(body.querySelector("#pr-min").value || 0),
          maxUses: Number(body.querySelector("#pr-max-uses").value || 0),
          expiresAt: body.querySelector("#pr-exp").value.trim(),
          label: body.querySelector("#pr-label").value.trim(),
          enabled: true,
        });
        renderPromosTab(body);
        showToast("Đã lưu mã giảm giá.");
      } catch (err) {
        btn.disabled = false;
        showToast(err.message || "Không thể lưu mã giảm giá.", true);
      }
    });
  }

  /* ---------- (05) USERS, WAITLIST & REACTIONS ---------- */
  function openUserDrawer(userKey) {
    const users = adminState.audienceData?.users || [];
    const user = users.find((u) => u.key === userKey || u.email === userKey);
    if (!user) return;

    document.getElementById("dx-adm-drawer-backdrop")?.remove();
    const backdrop = document.createElement("div");
    backdrop.id = "dx-adm-drawer-backdrop";
    backdrop.className = "dx-adm-drawer-backdrop";
    backdrop.innerHTML = `
      <aside class="dx-adm-drawer" role="dialog" aria-modal="true" aria-label="Hồ sơ người dùng">
        <div class="dx-adm-drawer-head">
          <div>
            <span class="dx-index">QUẢN LÝ NGƯỜI DÙNG</span>
            <h3 style="margin-top:4px;">${escapeHtml(user.name || user.email || user.phone)}</h3>
          </div>
          <button type="button" id="usr-close" class="dx-icon-btn" aria-label="Đóng">✕</button>
        </div>

        <div class="dx-adm-drawer-body">
          <div class="dx-panel" style="margin-bottom:14px;">
            <div class="dx-index" style="margin-bottom:8px;">TỔNG QUAN TÀI KHOẢN</div>
            <div class="dx-mono-muted">Email: ${escapeHtml(user.email || "—")}</div>
            <div class="dx-mono-muted" style="margin-top:4px;">Nguồn: ${
              user.hasProfile ? "Tài khoản đã đăng nhập" : "Khách đặt hàng"
            } · ${user.orderCount} đơn · Tổng chi: ${escapeHtml(formatVnd(user.totalSpentVnd))}</div>
          </div>

          <form id="usr-form" class="dx-panel" style="margin-bottom:14px;">
            <div class="dx-index" style="margin-bottom:10px;">CẬP NHẬT THÔNG TIN</div>
            <div class="dx-field">
              <label for="usr-name">Họ và tên</label>
              <input id="usr-name" class="dx-input" value="${escapeHtml(user.name || "")}" />
            </div>
            <div class="dx-adm-grid-2">
              <div class="dx-field">
                <label for="usr-phone">Số điện thoại</label>
                <input id="usr-phone" class="dx-input" value="${escapeHtml(user.phone || "")}" />
              </div>
              <div class="dx-field">
                <label for="usr-status">Trạng thái</label>
                <select id="usr-status" class="dx-select" ${user.isDefaultAdmin ? "disabled" : ""}>
                  <option value="active" ${user.status !== "blocked" ? "selected" : ""}>Hoạt động</option>
                  <option value="blocked" ${user.status === "blocked" ? "selected" : ""}>Hạn chế</option>
                </select>
              </div>
            </div>
            <div class="dx-field">
              <label for="usr-role">Vai trò tài khoản ${
                user.isDefaultAdmin ? "(Admin mặc định)" : ""
              }</label>
              <select id="usr-role" class="dx-select" ${user.isDefaultAdmin ? "disabled" : ""}>
                <option value="user" ${user.role !== "admin" ? "selected" : ""}>Thành viên (User)</option>
                <option value="admin" ${user.role === "admin" ? "selected" : ""}>Quản trị viên (Admin)</option>
              </select>
            </div>
            <div class="dx-field">
              <label for="usr-addr">Địa chỉ</label>
              <input id="usr-addr" class="dx-input" value="${escapeHtml(user.address || "")}" />
            </div>
            <div class="dx-field">
              <label for="usr-note">Ghi chú nội bộ Studio</label>
              <textarea id="usr-note" class="dx-input" rows="2" placeholder="Ghi chú VIP / lưu ý giao hàng...">${escapeHtml(
                user.adminNote || ""
              )}</textarea>
            </div>
            ${
              user.email && user.email.includes("@")
                ? `<button type="submit" class="dx-btn-red" style="width:100%;">LƯU HỒ SƠ NGƯỜI DÙNG</button>`
                : `<p class="dx-mono-muted">Khách chưa có email hợp lệ nên chưa thể lưu hồ sơ riêng.</p>`
            }
          </form>

          <div class="dx-panel">
            <div class="dx-index" style="margin-bottom:8px;">LỊCH SỬ ĐƠN HÀNG (${(user.orders || []).length})</div>
            ${
              (user.orders || []).length === 0
                ? `<p class="dx-card-text">Người dùng này chưa có đơn hàng nào.</p>`
                : (user.orders || [])
                    .map(
                      (o) => `
                        <div class="dx-adm-urgent-row">
                          <div>
                            <strong>${escapeHtml(o.orderId)}</strong>
                            <div class="dx-mono-muted">${escapeHtml(
                              new Date(o.createdAt).toLocaleDateString("vi-VN")
                            )} · ${escapeHtml(statusLabel(o.status, "vi"))}</div>
                          </div>
                          <div style="display:flex;align-items:center;gap:8px;">
                            <strong style="color:var(--dx-accent);">${escapeHtml(formatVnd(o.totalVnd))}</strong>
                            <button type="button" class="dx-outline-btn" data-usr-open-order="${escapeHtml(
                              o.orderId
                            )}" style="padding:4px 9px;font-size:11px;">XEM</button>
                          </div>
                        </div>
                      `
                    )
                    .join("")
            }
          </div>
        </div>
      </aside>
    `;

    document.body.appendChild(backdrop);
    const closeDrawer = () => backdrop.remove();
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeDrawer();
    });
    backdrop.querySelector("#usr-close").addEventListener("click", closeDrawer);

    backdrop.querySelectorAll("[data-usr-open-order]").forEach((btn) => {
      btn.addEventListener("click", () => {
        closeDrawer();
        openOrderDrawer(btn.dataset.usrOpenOrder);
      });
    });

    backdrop.querySelector("#usr-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!user.email || !user.email.includes("@")) return;
      const btn = e.currentTarget.querySelector('button[type="submit"]');
      if (btn) {
        btn.disabled = true;
        btn.textContent = "ĐANG LƯU...";
      }
      try {
        const res = await api.adminUpdateUser({
          email: user.email,
          displayName: backdrop.querySelector("#usr-name").value.trim(),
          phone: backdrop.querySelector("#usr-phone").value.trim(),
          address: backdrop.querySelector("#usr-addr").value.trim(),
          role: backdrop.querySelector("#usr-role")?.value,
          status: backdrop.querySelector("#usr-status").value,
          adminNote: backdrop.querySelector("#usr-note").value.trim(),
        });
        adminState.audienceData.users = res.users || [];
        adminState.audienceData.customers = res.users || [];
        closeDrawer();
        renderShell();
        showToast(`Đã cập nhật hồ sơ ${user.email}.`);
      } catch (err) {
        if (btn) {
          btn.disabled = false;
          btn.textContent = "LƯU HỒ SƠ NGƯỜI DÙNG";
        }
        showToast(err.message || "Không thể lưu hồ sơ người dùng.", true);
      }
    });
  }

  function renderAudienceTab(body) {
    const waitlist = adminState.audienceData?.waitlist || [];
    const users = adminState.audienceData?.users || adminState.audienceData?.customers || [];
    const reactions = adminState.audienceData?.reactions || [];
    let userSearch = "";
    let userFilter = "all";

    body.innerHTML = `
      <div class="dx-panel dx-adm-toolbar" style="grid-template-columns:minmax(200px,1.6fr) minmax(160px,1fr) auto;">
        <input id="aud-usr-search" type="search" class="dx-input" placeholder="Tìm tên, email, SĐT, địa chỉ..." />
        <select id="aud-usr-filter" class="dx-select">
          <option value="all">Tất cả người dùng (${users.length})</option>
          <option value="admin">Quản trị viên (Admin)</option>
          <option value="bought">Đã đặt hàng</option>
          <option value="profile">Đã đăng nhập (chưa mua)</option>
          <option value="blocked">Đang hạn chế</option>
        </select>
        <button type="button" id="aud-export-cust" class="dx-outline-btn">XUẤT CSV</button>
      </div>

      <div class="dx-panel" style="margin-bottom:20px;">
        <div class="dx-adm-panel-head">
          <span class="dx-index" id="aud-usr-title">NGƯỜI DÙNG (${users.length})</span>
        </div>
        <div id="aud-usr-host"></div>
      </div>

      <div class="dx-adm-grid-2">
        <div class="dx-panel">
          <div class="dx-adm-panel-head">
            <span class="dx-index">WAITLIST (${waitlist.length})</span>
            <button type="button" id="aud-export-wl" class="dx-outline-btn" style="padding:6px 12px;font-size:11px;">XUẤT CSV EMAIL</button>
          </div>
          ${
            waitlist.length === 0
              ? `<p class="dx-card-text">Chưa có email đăng ký Waitlist.</p>`
              : `<div class="dx-adm-urgent-list">
                  ${waitlist
                    .map(
                      (w) => `
                        <div class="dx-adm-urgent-row">
                          <div>
                            <strong>${escapeHtml(w.email)}</strong>
                            <div class="dx-mono-muted">${escapeHtml(w.topic || "general")} · ${escapeHtml(
                        new Date(w.subscribedAt).toLocaleDateString("vi-VN")
                      )}</div>
                          </div>
                          <button type="button" class="dx-outline-btn" data-del-wl-email="${escapeHtml(
                            w.email
                          )}" data-del-wl-topic="${escapeHtml(
                        w.topic || "general"
                      )}" style="padding:5px 10px;font-size:11px;">XOÁ</button>
                        </div>
                      `
                    )
                    .join("")}
                </div>`
          }
        </div>

        <div class="dx-panel">
          <div class="dx-index" style="margin-bottom:12px;">REACTIONS ÂM NHẠC (${reactions.length})</div>
          ${
            reactions.length === 0
              ? `<p class="dx-card-text">Chưa có lượt tương tác nào được ghi nhận.</p>`
              : `<div class="dx-adm-urgent-list">
                  ${reactions
                    .map(
                      (r) => `
                        <div class="dx-adm-urgent-row">
                          <div>
                            <strong>${escapeHtml(loc(r.title, "vi"))}</strong>
                            <div class="dx-mono-muted">${Object.entries(r.counts || {})
                              .map(([k, v]) => `${k}: ${v}`)
                              .join(" · ")}</div>
                          </div>
                          <strong style="color:var(--dx-accent);">${r.total}</strong>
                        </div>
                      `
                    )
                    .join("")}
                </div>`
          }
        </div>
      </div>
    `;

    const paintUsers = () => {
      const q = userSearch.trim().toLowerCase();
      const filtered = users.filter((u) => {
        if (userFilter === "admin" && u.role !== "admin") return false;
        if (userFilter === "bought" && !(u.orderCount > 0)) return false;
        if (userFilter === "profile" && !(u.hasProfile && u.orderCount === 0)) return false;
        if (userFilter === "blocked" && u.status !== "blocked") return false;
        if (!q) return true;
        return `${u.name} ${u.email} ${u.phone} ${u.address}`.toLowerCase().includes(q);
      });

      body.querySelector("#aud-usr-title").textContent = `NGƯỜI DÙNG (${filtered.length})`;
      const host = body.querySelector("#aud-usr-host");
      if (filtered.length === 0) {
        host.innerHTML = `<p class="dx-card-text">Không có người dùng nào khớp bộ lọc.</p>`;
        return;
      }

      host.innerHTML = `
        <div class="dx-table-wrap">
          <table class="dx-table">
            <thead>
              <tr>
                <th>Người dùng</th>
                <th>Liên hệ</th>
                <th>Nguồn / Trạng thái</th>
                <th>Đơn hàng</th>
                <th>Tổng chi tiêu</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              ${filtered
                .map(
                  (u) => `
                    <tr>
                      <td>
                        <strong>${escapeHtml(u.name || "—")}</strong>
                        ${u.adminNote ? `<div class="dx-mono-muted">${escapeHtml(u.adminNote)}</div>` : ""}
                      </td>
                      <td>
                        <div class="dx-mono-muted">${escapeHtml(u.phone || "—")}</div>
                        <div style="font-size:12px;">${escapeHtml(u.email || "—")}</div>
                      </td>
                      <td>
                        <span class="dx-adm-diag-badge ${u.status === "blocked" ? "is-warn" : "is-ok"}">${
                    u.status === "blocked" ? "Hạn chế" : u.hasProfile ? "Tài khoản" : "Khách lẻ"
                  }</span>
                        ${
                          u.role === "admin"
                            ? `<span class="dx-adm-diag-badge is-ok" style="margin-left:4px;border-color:var(--dx-accent);color:var(--dx-accent);">ADMIN</span>`
                            : ""
                        }
                      </td>
                      <td>${u.orderCount}${u.cancelledCount ? ` (${u.cancelledCount} huỷ)` : ""}</td>
                      <td><strong style="color:var(--dx-accent);">${escapeHtml(formatVnd(u.totalSpentVnd))}</strong></td>
                      <td>
                        <button type="button" class="dx-outline-btn" data-open-user="${escapeHtml(
                          u.key
                        )}" style="padding:6px 10px;font-size:11px;">CHI TIẾT / SỬA</button>
                      </td>
                    </tr>
                  `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `;

      host.querySelectorAll("[data-open-user]").forEach((btn) => {
        btn.addEventListener("click", () => openUserDrawer(btn.dataset.openUser));
      });
    };

    body.querySelector("#aud-usr-search").addEventListener("input", (e) => {
      userSearch = e.target.value;
      paintUsers();
    });
    body.querySelector("#aud-usr-filter").addEventListener("change", (e) => {
      userFilter = e.target.value;
      paintUsers();
    });

    body.querySelector("#aud-export-cust")?.addEventListener("click", () => {
      downloadCsv(
        `dx-users-${new Date().toISOString().slice(0, 10)}.csv`,
        ["Name", "Phone", "Email", "Address", "Status", "Orders", "TotalSpentVND", "LastOrderAt"],
        users.map((u) => [
          u.name,
          u.phone,
          u.email,
          u.address,
          u.status || "active",
          u.orderCount,
          u.totalSpentVnd,
          u.lastOrderAt || u.updatedAt || "",
        ])
      );
    });

    body.querySelector("#aud-export-wl")?.addEventListener("click", () => {
      downloadCsv(
        `dx-waitlist-${new Date().toISOString().slice(0, 10)}.csv`,
        ["Email", "Topic", "SubscribedAt"],
        waitlist.map((w) => [w.email, w.topic || "general", w.subscribedAt])
      );
    });

    body.querySelectorAll("[data-del-wl-email]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          const res = await api.adminDeleteWaitlist(btn.dataset.delWlEmail, btn.dataset.delWlTopic);
          adminState.audienceData.waitlist = res.waitlist || [];
          renderAudienceTab(body);
          showToast("Đã xoá email khỏi Waitlist.");
        } catch (err) {
          showToast(err.message || "Không thể xoá email.", true);
        }
      });
    });

    paintUsers();
  }

  /* ---------- (06) SETTINGS & OPS ---------- */
  function renderSettingsTab(body) {
    const s = adminState.settingsData || {};
    const diag = s.diagnostics || {};
    const ship = s.shipping || {};
    const pay = s.payment || {};
    const notify = s.notify || {};
    const notifs = Array.isArray(s.notifications) ? s.notifications : [];
    let editingNotifIdx = -1;

    const diagItems = [
      ["Storage Mode", diag.storageMode || "local-json", true],
      ["Upstash / Vercel KV", diag.kvConfigured ? "Đã kết nối" : "Chưa cấu hình", diag.kvConfigured],
      ["Zalo Nhận Đơn", diag.zaloConfigured ? "Đã bật" : "Chưa bật", diag.zaloConfigured],
      ["Order Webhook", diag.webhookConfigured ? "Đã bật" : "Chưa bật", diag.webhookConfigured],
      ["Telegram Bot", diag.telegramConfigured ? "Đã bật" : "Chưa bật", diag.telegramConfigured],
      ["Resend Email", diag.resendConfigured ? "Đã bật" : "Chưa bật", diag.resendConfigured],
      ["Google OAuth", diag.googleOAuthConfigured ? "Đã bật" : "Chưa bật", diag.googleOAuthConfigured],
      ["Admin mặc định", diag.defaultAdminEmail || "168studiodx@gmail.com", true],
      ["Session Secret", diag.sessionSecretConfigured ? "Đã cấu hình" : "Dùng mặc định dev", diag.sessionSecretConfigured],
    ];

    body.innerHTML = `
      <div class="dx-adm-grid-2" style="margin-bottom:20px;">
        <form id="set-notify-form" class="dx-panel">
          <div class="dx-adm-panel-head">
            <span class="dx-index">KẾT NỐI ZALO & ORDER WEBHOOK</span>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" id="set-test-zalo" class="dx-outline-btn" style="padding:5px 10px;font-size:11px;">TEST ZALO</button>
              <button type="button" id="set-test-wh" class="dx-outline-btn" style="padding:5px 10px;font-size:11px;">TEST WEBHOOK</button>
            </div>
          </div>
          <div class="dx-field">
            <label for="nt-zalo-wh">Zalo Webhook / Bot Bridge URL (n8n, Make, Apps Script...) ${
              notify.hasZaloWebhookUrl ? "(Đã lưu)" : ""
            }</label>
            <input id="nt-zalo-wh" type="url" class="dx-input" placeholder="${
              notify.hasZaloWebhookUrl
                ? "•••••••• (để trống nếu giữ nguyên)"
                : "https://hook.eu2.make.com/..."
            }" autocomplete="off" />
          </div>
          <div class="dx-adm-grid-2">
            <div class="dx-field">
              <label for="nt-zalo-uid">Zalo OA User ID nhận đơn</label>
              <input id="nt-zalo-uid" class="dx-input" value="${escapeHtml(
                notify.zaloUserId || ""
              )}" placeholder="VD: 123456789012345" />
            </div>
            <div class="dx-field">
              <label for="nt-zalo-token">Zalo OA Access Token ${
                notify.hasZaloToken ? "(Đã lưu)" : ""
              }</label>
              <input id="nt-zalo-token" type="password" class="dx-input" placeholder="${
                notify.hasZaloToken ? "•••••••• (để trống nếu giữ nguyên)" : "Nhập token Zalo OA..."
              }" autocomplete="off" />
            </div>
          </div>
          <div class="dx-field">
            <label for="nt-webhook">Order Webhook URL (Discord / Slack / CRM) ${
              notify.hasWebhookUrl ? "(Đã lưu)" : ""
            }</label>
            <input id="nt-webhook" type="url" class="dx-input" placeholder="${
              notify.hasWebhookUrl
                ? "•••••••• (để trống nếu giữ nguyên)"
                : "https://discord.com/api/webhooks/..."
            }" autocomplete="off" />
          </div>
          <button type="submit" class="dx-btn-red" style="width:100%;">LƯU KẾT NỐI NHẬN ĐƠN</button>
        </form>

        <div class="dx-panel">
          <div class="dx-adm-panel-head">
            <span class="dx-index">CHẨN ĐOÁN TÍCH HỢP</span>
            <button type="button" id="set-test-tg" class="dx-outline-btn" style="padding:6px 12px;font-size:11px;">TEST TELEGRAM</button>
          </div>
          <div class="dx-adm-diag-list">
            ${diagItems
              .map(
                ([k, v, ok]) => `
                  <div class="dx-adm-diag-row">
                    <span>${escapeHtml(k)}</span>
                    <span class="dx-adm-diag-badge ${ok ? "is-ok" : "is-warn"}">${escapeHtml(v)}</span>
                  </div>
                `
              )
              .join("")}
          </div>
        </div>
      </div>

      <div class="dx-adm-grid-2" style="margin-bottom:20px;">
        <form id="set-shop-form" class="dx-panel">
          <div class="dx-index" style="margin-bottom:12px;">VẬN CHUYỂN & VIETQR</div>
          <div class="dx-adm-grid-2">
            <div class="dx-field">
              <label for="set-ship-fee">Phí ship cố định (₫)</label>
              <input id="set-ship-fee" type="number" class="dx-input" value="${Number(
                ship.standardFeeVnd ?? 30000
              )}" min="0" step="1000" />
            </div>
            <div class="dx-field">
              <label for="set-ship-free">Miễn phí ship từ (₫)</label>
              <input id="set-ship-free" type="number" class="dx-input" value="${Number(
                ship.freeThresholdVnd ?? 1000000
              )}" min="0" step="10000" />
            </div>
          </div>
          <div class="dx-adm-grid-2">
            <div class="dx-field">
              <label for="set-bank-id">Bank ID (VietQR)</label>
              <input id="set-bank-id" class="dx-input" value="${escapeHtml(pay.bankId || "MB")}" />
            </div>
            <div class="dx-field">
              <label for="set-bank-name">Tên ngân hàng</label>
              <input id="set-bank-name" class="dx-input" value="${escapeHtml(pay.bankName || "MB Bank")}" />
            </div>
          </div>
          <div class="dx-adm-grid-2">
            <div class="dx-field">
              <label for="set-acc-no">Số tài khoản</label>
              <input id="set-acc-no" class="dx-input" value="${escapeHtml(pay.accountNo || "")}" />
            </div>
            <div class="dx-field">
              <label for="set-acc-name">Chủ tài khoản</label>
              <input id="set-acc-name" class="dx-input" value="${escapeHtml(pay.accountName || "")}" />
            </div>
          </div>
          <button type="submit" class="dx-btn-red" style="width:100%;">LƯU CẤU HÌNH SHOP</button>
        </form>

        <form id="set-notif-form" class="dx-panel">
          <div class="dx-index" style="margin-bottom:12px;" id="nf-form-title">THÊM / SỬA THÔNG BÁO NAVBAR</div>
          <div class="dx-adm-grid-2">
            <div class="dx-field">
              <label for="nf-cat">Phân loại</label>
              <select id="nf-cat" class="dx-select">
                <option value="Thời trang">Thời trang</option>
                <option value="Âm nhạc">Âm nhạc</option>
                <option value="168 Studio">168 Studio</option>
              </select>
            </div>
            <div class="dx-field">
              <label for="nf-href">Đường dẫn khi bấm</label>
              <input id="nf-href" class="dx-input" value="/shop/dx-scarf-01" />
            </div>
          </div>
          <div class="dx-field">
            <label for="nf-title">Tiêu đề</label>
            <input id="nf-title" class="dx-input" required placeholder="VD: Khăn lụa D.x đã mở bán" />
          </div>
          <div class="dx-field">
            <label for="nf-body">Nội dung</label>
            <textarea id="nf-body" class="dx-input" rows="2" required placeholder="Mô tả ngắn hiển thị trong chuông thông báo..."></textarea>
          </div>
          <button type="submit" class="dx-btn-red" style="width:100%;">LƯU THÔNG BÁO</button>
        </form>
      </div>

      <div class="dx-panel">
        <div class="dx-index" style="margin-bottom:12px;">DANH SÁCH THÔNG BÁO NAVBAR (${notifs.length})</div>
        ${
          notifs.length === 0
            ? `<p class="dx-card-text">Chưa có thông báo nào.</p>`
            : `<div class="dx-adm-urgent-list">
                ${notifs
                  .map(
                    (n, idx) => `
                      <div class="dx-adm-urgent-row">
                        <div>
                          <strong>${escapeHtml(loc(n.title, "vi"))}</strong>
                          <span class="dx-mono-muted"> · ${escapeHtml(
                            loc(n.category, "vi") || "Studio"
                          )} · ${escapeHtml(n.date || "")} · ${escapeHtml(n.href || "/")} ${
                      n.active === false ? "(Đang ẩn)" : ""
                    }</span>
                          <div style="font-size:12px;color:var(--dx-text-muted);">${escapeHtml(
                            loc(n.body, "vi")
                          )}</div>
                        </div>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;">
                          <button type="button" class="dx-outline-btn" data-edit-notif="${idx}" style="padding:5px 10px;font-size:11px;">SỬA</button>
                          <button type="button" class="dx-outline-btn" data-toggle-notif="${idx}" style="padding:5px 10px;font-size:11px;">${
                      n.active === false ? "HIỆN" : "ẨN"
                    }</button>
                          <button type="button" class="dx-outline-btn" data-del-notif="${idx}" style="padding:5px 10px;font-size:11px;">XOÁ</button>
                        </div>
                      </div>
                    `
                  )
                  .join("")}
              </div>`
        }
      </div>
    `;

    body.querySelector("#set-notify-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = e.currentTarget.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const res = await api.adminUpdateSettings({
          notify: {
            zaloWebhookUrl: body.querySelector("#nt-zalo-wh").value.trim(),
            zaloUserId: body.querySelector("#nt-zalo-uid").value.trim(),
            zaloOaAccessToken: body.querySelector("#nt-zalo-token").value.trim(),
            webhookUrl: body.querySelector("#nt-webhook").value.trim(),
          },
        });
        adminState.settingsData = { ...adminState.settingsData, ...res };
        renderSettingsTab(body);
        showToast("Đã lưu cấu hình Zalo & Order Webhook.");
      } catch (err) {
        btn.disabled = false;
        showToast(err.message || "Không thể lưu cấu hình Zalo/Webhook.", true);
      }
    });

    const wireTestBtn = (selector, fn, defaultLabel) => {
      body.querySelector(selector)?.addEventListener("click", async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        btn.textContent = "ĐANG GỬI...";
        try {
          const res = await fn();
          showToast(res.message || "Kiểm tra thành công.");
        } catch (err) {
          showToast(err.message || "Gửi kiểm tra thất bại.", true);
        } finally {
          btn.disabled = false;
          btn.textContent = defaultLabel;
        }
      });
    };

    wireTestBtn("#set-test-tg", api.adminTestTelegram, "TEST TELEGRAM");
    wireTestBtn("#set-test-zalo", api.adminTestZalo, "TEST ZALO");
    wireTestBtn("#set-test-wh", api.adminTestWebhook, "TEST WEBHOOK");

    body.querySelector("#set-shop-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = e.currentTarget.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const res = await api.adminUpdateSettings({
          shipping: {
            standardFeeVnd: Number(body.querySelector("#set-ship-fee").value || 0),
            freeThresholdVnd: Number(body.querySelector("#set-ship-free").value || 0),
          },
          payment: {
            bankId: body.querySelector("#set-bank-id").value.trim(),
            bankName: body.querySelector("#set-bank-name").value.trim(),
            accountNo: body.querySelector("#set-acc-no").value.trim(),
            accountName: body.querySelector("#set-acc-name").value.trim(),
          },
        });
        adminState.settingsData = { ...adminState.settingsData, ...res };
        btn.disabled = false;
        showToast("Đã lưu cấu hình vận chuyển & VietQR.");
      } catch (err) {
        btn.disabled = false;
        showToast(err.message || "Không thể lưu cấu hình.", true);
      }
    });

    body.querySelectorAll("[data-edit-notif]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.editNotif);
        const item = notifs[idx];
        if (!item) return;
        editingNotifIdx = idx;
        body.querySelector("#nf-form-title").textContent = "CHỈNH SỬA THÔNG BÁO";
        body.querySelector("#nf-cat").value = loc(item.category, "vi") || "168 Studio";
        body.querySelector("#nf-href").value = item.href || "/";
        body.querySelector("#nf-title").value = loc(item.title, "vi") || "";
        body.querySelector("#nf-body").value = loc(item.body, "vi") || "";
        body.querySelector("#nf-title").focus();
      });
    });

    body.querySelectorAll("[data-toggle-notif]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const idx = Number(btn.dataset.toggleNotif);
        const nextList = notifs.map((n, i) =>
          i === idx ? { ...n, active: n.active === false } : n
        );
        try {
          const res = await api.adminUpdateSettings({ notifications: nextList });
          adminState.settingsData.notifications = res.notifications;
          renderSettingsTab(body);
          showToast("Đã cập nhật trạng thái thông báo.");
        } catch (err) {
          showToast(err.message || "Không thể cập nhật thông báo.", true);
        }
      });
    });

    body.querySelectorAll("[data-del-notif]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const idx = Number(btn.dataset.delNotif);
        const nextList = notifs.filter((_, i) => i !== idx);
        try {
          const res = await api.adminUpdateSettings({ notifications: nextList });
          adminState.settingsData.notifications = res.notifications;
          renderSettingsTab(body);
          showToast("Đã xoá thông báo.");
        } catch (err) {
          showToast(err.message || "Không thể xoá thông báo.", true);
        }
      });
    });

    body.querySelector("#set-notif-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const cat = body.querySelector("#nf-cat").value;
      const title = body.querySelector("#nf-title").value.trim();
      const text = body.querySelector("#nf-body").value.trim();
      const href = body.querySelector("#nf-href").value.trim() || "/";
      const entry = {
        id:
          editingNotifIdx >= 0 && notifs[editingNotifIdx]?.id
            ? notifs[editingNotifIdx].id
            : `notif-${Date.now()}`,
        date:
          editingNotifIdx >= 0 && notifs[editingNotifIdx]?.date
            ? notifs[editingNotifIdx].date
            : new Date().toISOString().slice(0, 10),
        category: { vi: cat, en: cat },
        title: { vi: title, en: title },
        body: { vi: text, en: text },
        href,
        active: editingNotifIdx >= 0 ? notifs[editingNotifIdx]?.active !== false : true,
      };
      const nextList =
        editingNotifIdx >= 0
          ? notifs.map((n, i) => (i === editingNotifIdx ? entry : n))
          : [entry, ...notifs];
      try {
        const res = await api.adminUpdateSettings({ notifications: nextList });
        adminState.settingsData.notifications = res.notifications;
        renderSettingsTab(body);
        showToast(editingNotifIdx >= 0 ? "Đã cập nhật thông báo." : "Đã đăng thông báo mới.");
      } catch (err) {
        showToast(err.message || "Không thể đăng thông báo.", true);
      }
    });
  }

  await bootAuthenticated();
}
