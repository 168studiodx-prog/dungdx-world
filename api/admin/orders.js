import {
  assertAdminOrigin,
  getAdminAuthContext,
  handleAdminAuthAction,
} from "../../server/lib/admin-auth.js";
import {
  handleAdminAudience,
  handleAdminCatalog,
  handleAdminSettings,
} from "../../server/lib/admin-handlers.js";
import { readJsonBody, sendJson } from "../../server/lib/api-utils.js";
import {
  getDisplayOrderCode,
  getEffectiveShopConfig,
  getProduct,
} from "../../server/lib/order-service.js";
import {
  addUserNotification,
  appendAdminAudit,
  checkRateLimit,
  claimIdempotencyKey,
  completeIdempotencyKey,
  getClientIp,
  listOrders,
  deleteIdempotencyKey,
  reserveStock,
  restoreStock,
  updateOrder,
} from "../../server/lib/store.js";

const VALID_STATUSES = new Set([
  "pending",
  "confirmed",
  "paid",
  "shipping",
  "completed",
  "cancelled",
]);

const VALID_PAYMENT_STATUSES = new Set([
  "unpaid",
  "cod_pending",
  "awaiting_verification",
  "paid",
  "refunded",
]);

function computeStats(orders) {
  let totalRevenueVnd = 0;
  let paidRevenueVnd = 0;
  let pendingCount = 0;
  let awaitingVerifyCount = 0;
  let actionRequiredCount = 0;
  let confirmedCount = 0;
  let shippingCount = 0;
  let completedCount = 0;
  let cancelledCount = 0;

  const today = new Date();
  const dayBuckets = [];
  const dayMap = new Map();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today.getTime() - i * 86400000);
    const key = d.toISOString().slice(0, 10);
    const label = `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const entry = { date: key, label, orders: 0, revenueVnd: 0 };
    dayBuckets.push(entry);
    dayMap.set(key, entry);
  }

  for (const o of orders) {
    const amount = Number(o.totalVnd) || 0;
    if (o.status !== "cancelled") {
      totalRevenueVnd += amount;
      if (o.paymentStatus === "paid" || o.status === "completed") {
        paidRevenueVnd += amount;
      }
      const dayKey = String(o.createdAt || "").slice(0, 10);
      const bucket = dayMap.get(dayKey);
      if (bucket) {
        bucket.orders += 1;
        bucket.revenueVnd += amount;
      }
    }

    if (o.paymentStatus === "awaiting_verification" && o.status !== "cancelled") {
      awaitingVerifyCount++;
    }
    if (o.status !== "cancelled" && (o.status === "pending" || o.paymentStatus === "awaiting_verification")) {
      actionRequiredCount++;
    }
    if (o.status === "pending") pendingCount++;
    else if (o.status === "confirmed" || o.status === "paid") confirmedCount++;
    else if (o.status === "shipping") shippingCount++;
    else if (o.status === "completed") completedCount++;
    else if (o.status === "cancelled") cancelledCount++;
  }

  return {
    totalOrders: orders.length,
    totalRevenueVnd,
    paidRevenueVnd,
    pendingCount,
    awaitingVerifyCount,
    actionRequiredCount,
    confirmedCount,
    shippingCount,
    completedCount,
    cancelledCount,
    dailySeries: dayBuckets,
  };
}

export default async function handler(req, res) {
  const resource = String(req.query?.resource || "orders").trim().toLowerCase();

  if (req.method === "POST" && resource === "orders") {
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 401, { ok: false, error: "Invalid credentials." });
    }
    return handleAdminAuthAction(req, res, body);
  }

  const authCtx = await getAdminAuthContext(req);
  if (!authCtx.authenticated) {
    return sendJson(res, 401, {
      ok: false,
      error: "Vui lòng đăng nhập bằng tài khoản Google Admin.",
    });
  }
  if (!authCtx.isAdmin) {
    return sendJson(res, 403, {
      ok: false,
      error: "Tài khoản này không có quyền truy cập trang Admin.",
    });
  }

  req.adminEmail = String(authCtx.session?.email || "").trim().toLowerCase();

  const rl = await checkRateLimit(`admin_api:${getClientIp(req)}`, 120, 60);
  if (!rl.allowed) {
    return sendJson(res, 429, { ok: false, error: "Too many requests." });
  }

  if (resource === "catalog") return handleAdminCatalog(req, res);
  if (resource === "audience") return handleAdminAudience(req, res);
  if (resource === "settings") return handleAdminSettings(req, res);

  if (req.method === "GET") {
    const orders = await listOrders();
    return sendJson(res, 200, {
      ok: true,
      orders,
      stats: computeStats(orders),
    });
  }

  if (req.method === "PATCH") {
    if (!assertAdminOrigin(req)) {
      return sendJson(res, 403, { ok: false, error: "Forbidden origin." });
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }

    const orderId = String(body.orderId || "").trim().toUpperCase();
    if (!orderId) {
      return sendJson(res, 400, { ok: false, error: "Thiếu mã đơn hàng." });
    }

    const nextStatus = body.status ? String(body.status).trim() : "";
    const nextPayment = body.paymentStatus ? String(body.paymentStatus).trim() : "";

    if (nextStatus && !VALID_STATUSES.has(nextStatus)) {
      return sendJson(res, 400, { ok: false, error: "Trạng thái đơn không hợp lệ." });
    }
    if (nextPayment && !VALID_PAYMENT_STATUSES.has(nextPayment)) {
      return sendJson(res, 400, { ok: false, error: "Trạng thái thanh toán không hợp lệ." });
    }

    const nowIso = new Date().toISOString();
    let prevStatusSeen = "";
    let prevStockRestored = false;
    const updated = await updateOrder(orderId, (order) => {
      const prevStatus = order.status;
      prevStatusSeen = prevStatus;
      prevStockRestored = Boolean(order.stockRestored);
      const prevPayment = order.paymentStatus;
      if (nextStatus) order.status = nextStatus;
      if (nextPayment) order.paymentStatus = nextPayment;
      if (typeof body.trackingCode === "string") {
        order.trackingCode = body.trackingCode.trim().slice(0, 80);
      }
      if (typeof body.adminNote === "string") {
        order.adminNote = body.adminNote.trim().slice(0, 400);
      }
      order.updatedAt = nowIso;
      order.statusHistory = Array.isArray(order.statusHistory) ? order.statusHistory : [];
      const changedStatus = nextStatus && nextStatus !== prevStatus;
      const changedPay = nextPayment && nextPayment !== prevPayment;
      if (changedStatus || changedPay) {
        const parts = [];
        if (changedStatus) parts.push(`Trạng thái: ${nextStatus}`);
        if (changedPay) parts.push(`Thanh toán: ${nextPayment}`);
        if (order.trackingCode) parts.push(`Mã vận đơn: ${order.trackingCode}`);
        order.statusHistory.push({
          status: order.status,
          at: nowIso,
          // H3: adminNote is internal — never copy it into customer-visible history.
          note: parts.join(" · "),
        });
      }
      return order;
    });

    if (!updated) {
      return sendJson(res, 404, { ok: false, error: "Không tìm thấy đơn hàng." });
    }

    // H2: cancelling restores stock exactly once (claim-guarded, so a
    // repeated/concurrent cancel cannot double-restore). Un-cancelling
    // re-reserves best-effort.
    const stockItems = (updated.items || []).map((it) => ({
      productId: it.productId,
      quantity: it.quantity,
    }));
    if (prevStatusSeen !== "cancelled" && updated.status === "cancelled" && !prevStockRestored) {
      const claim = await claimIdempotencyKey(`stock-restore:${orderId}`);
      if (claim.claimed) {
        await restoreStock(stockItems).catch(() => {});
        await updateOrder(orderId, (o) => {
          o.stockRestored = true;
          return o;
        }).catch(() => {});
        await completeIdempotencyKey(`stock-restore:${orderId}`, orderId);
      }
    } else if (prevStatusSeen === "cancelled" && updated.status !== "cancelled" && prevStockRestored) {
      const shopCfg = await getEffectiveShopConfig().catch(() => null);
      const reserveItems = stockItems
        .map((it) => ({
          ...it,
          baseStock: shopCfg ? getProduct(it.productId, shopCfg)?.stock : undefined,
        }))
        .filter((it) => typeof it.baseStock === "number");
      const ok = reserveItems.length === 0 || (await reserveStock(reserveItems).catch(() => false));
      if (ok) {
        await updateOrder(orderId, (o) => {
          o.stockRestored = false;
          return o;
        }).catch(() => {});
        await deleteIdempotencyKey(`stock-restore:${orderId}`).catch(() => {});
      }
    }

    await appendAdminAudit({
      actor: req.adminEmail,
      action: "order.update",
      detail: `${orderId} status=${updated.status} payment=${updated.paymentStatus}`,
    });

    const latestHist = updated.statusHistory?.[updated.statusHistory.length - 1];
    const targetEmail = updated.userEmail || updated.email;
    if (targetEmail && latestHist && latestHist.at === nowIso) {
      const shortCode = getDisplayOrderCode(updated.orderId);
      const statusTextVi = {
        pending: "Chờ xác nhận",
        confirmed: "Đã xác nhận",
        paid: "Đã thanh toán",
        shipping: "Đang giao hàng",
        completed: "Hoàn tất",
        cancelled: "Đã huỷ",
      };
      const payTextVi = {
        unpaid: "Chưa thanh toán",
        cod_pending: "COD",
        awaiting_verification: "Đang đối soát CK",
        paid: "Đã thanh toán",
        refunded: "Đã hoàn tiền",
      };
      await addUserNotification(targetEmail, {
        id: `ord-upd-${updated.orderId}-${Date.now()}`,
        date: nowIso.slice(0, 10),
        createdAt: nowIso,
        category: { vi: "ĐƠN HÀNG", en: "ORDER" },
        title: {
          vi: `Đơn ${shortCode}: ${statusTextVi[updated.status] || updated.status}`,
          en: `Order ${shortCode}: ${updated.status}`,
        },
        body: {
          vi: `Thanh toán: ${payTextVi[updated.paymentStatus] || updated.paymentStatus}${
            updated.trackingCode ? ` · Mã vận đơn: ${updated.trackingCode}` : ""
          }.`,
          en: `Payment: ${updated.paymentStatus}${
            updated.trackingCode ? ` · Tracking: ${updated.trackingCode}` : ""
          }.`,
        },
        href: "/orders",
      }).catch(() => {});
    }

    const orders = await listOrders();
    return sendJson(res, 200, {
      ok: true,
      order: updated,
      stats: computeStats(orders),
    });
  }

  return sendJson(res, 405, { ok: false, error: "Method not allowed" });
}
