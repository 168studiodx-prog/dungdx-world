import crypto from "node:crypto";
import { readJsonBody, sendJson } from "../../server/lib/api-utils.js";
import { listOrders, listWaitlist, updateOrder } from "../../server/lib/store.js";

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

function getExpectedAdminToken() {
  const configured = (process.env.ADMIN_TOKEN || "").trim();
  if (configured) return configured;
  return process.env.VERCEL ? "" : "168168";
}

function isAuthorized(req) {
  const expected = getExpectedAdminToken();
  if (!expected) return false;
  const authHeader = String(req.headers?.authorization || "");
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const headerToken = String(req.headers?.["x-admin-token"] || "").trim();
  const provided = bearer || headerToken;
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function computeStats(orders) {
  let totalRevenueVnd = 0;
  let pendingCount = 0;
  let confirmedCount = 0;
  let shippingCount = 0;
  let completedCount = 0;
  for (const o of orders) {
    if (o.status !== "cancelled") {
      totalRevenueVnd += Number(o.totalVnd) || 0;
    }
    if (o.status === "pending") pendingCount++;
    else if (o.status === "confirmed" || o.status === "paid") confirmedCount++;
    else if (o.status === "shipping") shippingCount++;
    else if (o.status === "completed") completedCount++;
  }
  return {
    totalOrders: orders.length,
    totalRevenueVnd,
    pendingCount,
    confirmedCount,
    shippingCount,
    completedCount,
  };
}

export default async function handler(req, res) {
  if (!isAuthorized(req)) {
    return sendJson(res, 401, {
      ok: false,
      error: "Mã truy cập Studio Admin không hợp lệ.",
    });
  }

  if (req.method === "GET") {
    const [orders, waitlist] = await Promise.all([listOrders(), listWaitlist()]);
    return sendJson(res, 200, {
      ok: true,
      orders,
      waitlist,
      stats: computeStats(orders),
    });
  }

  if (req.method === "PATCH") {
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
    const updated = await updateOrder(orderId, (order) => {
      const prevStatus = order.status;
      if (nextStatus) order.status = nextStatus;
      if (nextPayment) order.paymentStatus = nextPayment;
      if (typeof body.adminNote === "string") {
        order.adminNote = body.adminNote.trim().slice(0, 400);
      }
      order.updatedAt = nowIso;
      order.statusHistory = Array.isArray(order.statusHistory) ? order.statusHistory : [];
      if (nextStatus && nextStatus !== prevStatus) {
        order.statusHistory.push({
          status: nextStatus,
          at: nowIso,
          note: order.adminNote || `Studio cập nhật trạng thái: ${nextStatus}`,
        });
      }
      return order;
    });

    if (!updated) {
      return sendJson(res, 404, { ok: false, error: "Không tìm thấy đơn hàng." });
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
