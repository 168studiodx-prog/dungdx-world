import crypto from "node:crypto";
import {
  assertSameOrigin,
  parseCookies,
  readJsonBody,
  sendJson,
  serializeCookie,
  signToken,
  verifyToken,
} from "../../server/lib/api-utils.js";
import {
  checkRateLimit,
  getClientIp,
  listOrders,
  listWaitlist,
  updateOrder,
} from "../../server/lib/store.js";

const ADMIN_COOKIE = "dx_admin_session";
const ADMIN_TTL_MS = 8 * 60 * 60 * 1000;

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

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a || ""));
  const bufB = Buffer.from(String(b || ""));
  return bufA.length > 0 && bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function isAuthorized(req) {
  const cookies = parseCookies(req);
  const parsed = verifyToken(cookies[ADMIN_COOKIE]);
  if (parsed && parsed.role === "admin" && Number(parsed.exp) > Date.now()) {
    return true;
  }

  const expected = getExpectedAdminToken();
  if (!expected) return false;
  const authHeader = String(req.headers?.authorization || "");
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const headerToken = String(req.headers?.["x-admin-token"] || "").trim();
  const provided = bearer || headerToken;
  return timingSafeEqualStr(provided, expected);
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
  if (req.method === "POST") {
    if (!assertSameOrigin(req)) {
      return sendJson(res, 403, { ok: false, error: "Forbidden origin." });
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }

    if (body.action === "logout") {
      const clearHeader = serializeCookie(ADMIN_COOKIE, "", {
        httpOnly: true,
        sameSite: "Strict",
        maxAge: 0,
      });
      return sendJson(
        res,
        200,
        { ok: true, authenticated: false },
        { "Set-Cookie": clearHeader }
      );
    }

    if (body.action === "login") {
      const rl = await checkRateLimit(`admin_login:${getClientIp(req)}`, 5, 900);
      if (!rl.allowed) {
        return sendJson(res, 429, {
          ok: false,
          error: "Thử sai quá nhiều lần. Vui lòng thử lại sau 15 phút.",
        });
      }
      const expected = getExpectedAdminToken();
      const provided = String(body.token || "").trim();
      if (!expected || !timingSafeEqualStr(provided, expected)) {
        return sendJson(res, 401, {
          ok: false,
          error: "Mã truy cập Studio Admin không hợp lệ.",
        });
      }
      const token = signToken({
        role: "admin",
        iat: Date.now(),
        exp: Date.now() + ADMIN_TTL_MS,
      });
      if (!token) {
        return sendJson(res, 500, {
          ok: false,
          error: "Chưa cấu hình khóa phiên Studio Admin trên server.",
        });
      }
      const cookieHeader = serializeCookie(ADMIN_COOKIE, token, {
        httpOnly: true,
        sameSite: "Strict",
        maxAge: Math.floor(ADMIN_TTL_MS / 1000),
      });
      return sendJson(
        res,
        200,
        { ok: true, authenticated: true },
        { "Set-Cookie": cookieHeader }
      );
    }

    return sendJson(res, 400, { ok: false, error: "Unsupported admin action." });
  }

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
    if (!assertSameOrigin(req)) {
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
