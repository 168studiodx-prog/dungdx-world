import { api, escapeHtml, formatVnd, loc } from "../lib/api.js";
import { paymentStatusLabel, statusLabel } from "./shop.js";

function csvSafeCell(value) {
  const raw = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function renderAdminPage(container, ctx) {
  const isLocal =
    window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost";

  const hdr = document.createElement("div");
  hdr.className = "dx-page-header";
  hdr.innerHTML = `
    <div>
      <div class="dx-section-kicker"><span class="dx-index">(168 STUDIO)</span><span class="dx-mono-muted">— QUẢN LÝ ĐƠN HÀNG</span></div>
      <h2 class="dx-page-title">STUDIO <em class="dx-serif-accent">admin</em></h2>
    </div>
  `;
  container.appendChild(hdr);

  await loadDashboard();

  function renderLoginBox(errMsg = "") {
    container.innerHTML = "";
    container.appendChild(hdr);
    const form = document.createElement("form");
    form.className = "dx-panel";
    form.style.maxWidth = "440px";
    form.innerHTML = `
      <div class="dx-index" style="margin-bottom:10px;">ĐĂNG NHẬP STUDIO ADMIN</div>
      <p class="dx-card-text" style="margin-bottom:14px;">
        Nhập mã <code>ADMIN_TOKEN</code> để xem và xử lý đơn hàng thực tế.${
          isLocal ? " (Mặc định local dev: <code>168168</code>)" : ""
        }
      </p>
      <div class="dx-field">
        <label for="admin-token-in">Studio Admin Token</label>
        <input id="admin-token-in" type="password" class="dx-input" required placeholder="••••••" autocomplete="current-password" />
      </div>
      <button type="submit" class="dx-btn-red" style="width:100%;">MỞ DASHBOARD</button>
      ${errMsg ? `<div class="dx-status-msg is-error">${escapeHtml(errMsg)}</div>` : ""}
    `;
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = form.querySelector('button[type="submit"]');
      const tokenInput = form.querySelector("#admin-token-in").value.trim();
      btn.disabled = true;
      btn.textContent = "ĐANG XÁC THỰC...";
      try {
        await api.adminLogin(tokenInput);
        container.innerHTML = "";
        container.appendChild(hdr);
        await loadDashboard();
      } catch (err) {
        renderLoginBox(err.message || "Mã truy cập không hợp lệ.");
      }
    });
    container.appendChild(form);
  }

  async function loadDashboard() {
    let data;
    try {
      data = await api.adminGetOrders();
    } catch (err) {
      renderLoginBox(err.status === 401 ? "" : err.message || "Mã truy cập không hợp lệ.");
      return;
    }

    const stats = data.stats || {};
    const orders = data.orders || [];
    const waitlist = data.waitlist || [];

    const actionsBar = document.createElement("div");
    actionsBar.style.display = "flex";
    actionsBar.style.flexWrap = "wrap";
    actionsBar.style.gap = "10px";
    actionsBar.style.marginBottom = "20px";
    actionsBar.innerHTML = `
      <button type="button" id="adm-refresh" class="dx-outline-btn">LÀM MỚI</button>
      <button type="button" id="adm-export" class="dx-outline-btn">XUẤT CSV ĐƠN HÀNG</button>
      <button type="button" id="adm-logout" class="dx-outline-btn">ĐĂNG XUẤT</button>
    `;
    container.appendChild(actionsBar);

    actionsBar.querySelector("#adm-refresh").addEventListener("click", () => {
      ctx.renderCurrentSubpage();
    });
    actionsBar.querySelector("#adm-logout").addEventListener("click", async () => {
      await api.adminLogout().catch(() => {});
      ctx.renderCurrentSubpage();
    });
    actionsBar.querySelector("#adm-export").addEventListener("click", () => {
      const headers = ["OrderID", "CreatedAt", "Customer", "Phone", "Email", "Address", "Payment", "PaymentStatus", "Status", "TotalVND"];
      const rows = orders.map((o) =>
        [
          o.orderId,
          o.createdAt,
          o.customerName,
          o.phone,
          o.email,
          `${o.address} ${o.province || ""}`.trim(),
          o.paymentMethod,
          o.paymentStatus,
          o.status,
          o.totalVnd,
        ]
          .map(csvSafeCell)
          .join(",")
      );
      const csv = [headers.join(","), ...rows].join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `dx-orders-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    });

    const statsEl = document.createElement("div");
    statsEl.className = "dx-stats-row";
    statsEl.innerHTML = `
      <div class="dx-stat-cell"><div class="dx-stat-val">${stats.totalOrders || 0}</div><div class="dx-mono-muted">TỔNG ĐƠN HÀNG</div></div>
      <div class="dx-stat-cell"><div class="dx-stat-val" style="color:var(--dx-accent);">${escapeHtml(formatVnd(stats.totalRevenueVnd || 0))}</div><div class="dx-mono-muted">DOANH THU</div></div>
      <div class="dx-stat-cell"><div class="dx-stat-val">${stats.pendingCount || 0}</div><div class="dx-mono-muted">CHỜ XỬ LÝ</div></div>
      <div class="dx-stat-cell"><div class="dx-stat-val">${waitlist.length}</div><div class="dx-mono-muted">WAITLIST EMAIL</div></div>
    `;
    container.appendChild(statsEl);

    const statusMsg = document.createElement("div");
    statusMsg.className = "dx-status-msg";
    statusMsg.style.display = "none";
    container.appendChild(statusMsg);

    if (orders.length === 0) {
      const empty = document.createElement("div");
      empty.className = "dx-panel";
      empty.innerHTML = `<p class="dx-card-text">Chưa có đơn hàng nào trong hệ thống.</p>`;
      container.appendChild(empty);
    } else {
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
              <th>Cập nhật</th>
            </tr>
          </thead>
          <tbody></tbody>
        </table>
      `;
      const tbody = wrap.querySelector("tbody");
      orders.forEach((o) => {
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
            } x${i.quantity}`;
          })
          .join("<br/>");
        tr.innerHTML = `
          <td><strong>${escapeHtml(o.orderId)}</strong><div class="dx-mono-muted">${escapeHtml(
          new Date(o.createdAt).toLocaleString("vi-VN")
        )}</div></td>
          <td><strong>${escapeHtml(o.customerName)}</strong><div class="dx-mono-muted">${escapeHtml(
          o.phone
        )} · ${escapeHtml(o.email)}</div><div style="font-size:12px;color:var(--dx-text-muted);">${escapeHtml(
          o.address
        )} ${o.province ? `, ${escapeHtml(o.province)}` : ""}</div></td>
          <td>${itemsText}</td>
          <td><strong style="color:var(--dx-accent);">${escapeHtml(formatVnd(o.totalVnd))}</strong></td>
          <td>
            <div class="dx-mono">${o.paymentMethod === "bank_transfer" ? "VietQR" : "COD"}</div>
            <select class="dx-select" data-pay-sel style="margin-top:6px;padding:6px 8px;font-size:11px;">
              ${["unpaid", "cod_pending", "awaiting_verification", "paid", "refunded"]
                .map(
                  (ps) =>
                    `<option value="${ps}" ${o.paymentStatus === ps ? "selected" : ""}>${escapeHtml(
                      paymentStatusLabel(ps, ctx.lang)
                    )}</option>`
                )
                .join("")}
            </select>
          </td>
          <td>
            <select class="dx-select" data-st-sel style="padding:6px 8px;font-size:11px;">
              ${["pending", "confirmed", "paid", "shipping", "completed", "cancelled"]
                .map(
                  (st) =>
                    `<option value="${st}" ${o.status === st ? "selected" : ""}>${escapeHtml(
                      statusLabel(st, ctx.lang)
                    )}</option>`
                )
                .join("")}
            </select>
          </td>
          <td>
            <button type="button" class="dx-btn-primary" style="padding:7px 12px;" data-save-btn>Lưu</button>
          </td>
        `;

        const saveBtn = tr.querySelector("[data-save-btn]");
        const stSel = tr.querySelector("[data-st-sel]");
        const paySel = tr.querySelector("[data-pay-sel]");
        saveBtn.addEventListener("click", async () => {
          saveBtn.disabled = true;
          saveBtn.textContent = "...";
          statusMsg.style.display = "none";
          try {
            await api.adminUpdateOrder({
              orderId: o.orderId,
              status: stSel.value,
              paymentStatus: paySel.value,
            });
            saveBtn.textContent = "Đã lưu ✓";
            setTimeout(() => ctx.renderCurrentSubpage(), 500);
          } catch (err) {
            saveBtn.disabled = false;
            saveBtn.textContent = "Lỗi";
            statusMsg.className = "dx-status-msg is-error";
            statusMsg.textContent = err.message || "Không thể cập nhật đơn hàng.";
            statusMsg.style.display = "block";
          }
        });
        tbody.appendChild(tr);
      });
      container.appendChild(wrap);
    }

    if (waitlist.length > 0) {
      const wlPanel = document.createElement("div");
      wlPanel.className = "dx-panel";
      wlPanel.style.marginTop = "24px";
      wlPanel.innerHTML = `
        <div class="dx-index" style="margin-bottom:10px;">DANH SÁCH ĐĂNG KÝ NHẬN TIN (${waitlist.length})</div>
        ${waitlist
          .map(
            (w) =>
              `<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--dx-border);font-size:13px;"><span>${escapeHtml(
                w.email
              )}</span><span class="dx-mono-muted">${escapeHtml(w.topic)} · ${escapeHtml(
                new Date(w.subscribedAt).toLocaleDateString("vi-VN")
              )}</span></div>`
          )
          .join("")}
      `;
      container.appendChild(wlPanel);
    }
  }
}
