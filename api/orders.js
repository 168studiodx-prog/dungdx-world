import {
  parseCookies,
  readJsonBody,
  sendJson,
  serializeCookie,
  signToken,
  verifyToken,
} from "../server/lib/api-utils.js";
import {
  buildVietQrInfo,
  calculatePricing,
  createOrder,
  normalizePhone,
} from "../server/lib/order-service.js";
import { getOrderById, updateOrder } from "../server/lib/store.js";

const CART_COOKIE = "dx_cart";
const ORDERS_COOKIE = "dx_orders";

function readCart(req) {
  const cookies = parseCookies(req);
  const data = verifyToken(cookies[CART_COOKIE]);
  return {
    items: Array.isArray(data?.items) ? data.items : [],
    promoCode: typeof data?.promoCode === "string" ? data.promoCode : "",
  };
}

function readOrdersCookie(req) {
  const cookies = parseCookies(req);
  const data = verifyToken(cookies[ORDERS_COOKIE]);
  return Array.isArray(data?.orders) ? data.orders : [];
}

function contactMatchesOrder(order, contact) {
  const raw = String(contact || "").trim();
  if (!raw) return false;
  const lower = raw.toLowerCase();
  const normPhone = normalizePhone(raw);
  return (
    String(order.email || "").toLowerCase() === lower ||
    (normPhone.length >= 8 && normalizePhone(order.phone) === normPhone)
  );
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    const orderId = String(req.query?.orderId || "").trim().toUpperCase();
    const contact = String(req.query?.contact || "").trim();

    if (orderId) {
      if (!contact) {
        return sendJson(res, 400, {
          ok: false,
          error: "Vui lòng nhập số điện thoại hoặc email để tra cứu đơn hàng.",
        });
      }
      let order = await getOrderById(orderId);
      if (!order) {
        order =
          readOrdersCookie(req).find(
            (o) => String(o.orderId).toUpperCase() === orderId
          ) || null;
      }
      if (!order || !contactMatchesOrder(order, contact)) {
        return sendJson(res, 404, {
          ok: false,
          error: "Không tìm thấy đơn hàng khớp với mã đơn và thông tin liên hệ.",
        });
      }
      const vietQr =
        order.paymentMethod === "bank_transfer" ? buildVietQrInfo(order) : null;
      return sendJson(res, 200, { ok: true, order, vietQr });
    }

    const cookieOrders = readOrdersCookie(req);
    const liveOrders = [];
    for (const co of cookieOrders) {
      const fresh = await getOrderById(co.orderId);
      liveOrders.push(fresh || co);
    }
    return sendJson(res, 200, { ok: true, orders: liveOrders });
  }

  if (req.method === "POST") {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }

    const cartState = readCart(req);
    const useCart = body.useCart !== false;
    const rawItems =
      Array.isArray(body.items) && body.items.length > 0
        ? body.items
        : cartState.items;
    const promoCode =
      typeof body.promoCode === "string" && body.promoCode.trim()
        ? body.promoCode
        : cartState.promoCode;

    try {
      const { order, vietQr } = await createOrder({
        rawItems,
        customer: body.customer || {
          name: body.customerName,
          email: body.email,
          phone: body.phone,
          province: body.province,
          address: body.address,
          note: body.note,
        },
        shippingMethod: body.shippingMethod || "standard",
        paymentMethod: body.paymentMethod || "cod",
        promoCode,
      });

      const prevOrders = readOrdersCookie(req).filter(
        (o) => o.orderId !== order.orderId
      );
      const nextOrders = [order, ...prevOrders].slice(0, 10);
      const ordersCookie = serializeCookie(
        ORDERS_COOKIE,
        signToken({ orders: nextOrders }),
        { httpOnly: true, maxAge: 30 * 24 * 60 * 60 }
      );

      const cookiesToSet = [ordersCookie];
      let nextCart = calculatePricing(cartState.items, "standard", cartState.promoCode);
      if (useCart) {
        const emptyCartCookie = serializeCookie(
          CART_COOKIE,
          signToken({ items: [], promoCode: "" }),
          { httpOnly: true, maxAge: 7 * 24 * 60 * 60 }
        );
        cookiesToSet.unshift(emptyCartCookie);
        nextCart = calculatePricing([], "standard", "");
      }

      return sendJson(
        res,
        201,
        {
          ok: true,
          order,
          vietQr,
          cart: nextCart,
          orders: nextOrders,
        },
        { "Set-Cookie": cookiesToSet }
      );
    } catch (err) {
      return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "PATCH") {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }

    if (body.action !== "confirm_transfer") {
      return sendJson(res, 400, { ok: false, error: "Unsupported action." });
    }

    const orderId = String(body.orderId || "").trim().toUpperCase();
    const contact = String(body.contact || "").trim();
    const existing = await getOrderById(orderId);
    if (!existing || !contactMatchesOrder(existing, contact)) {
      return sendJson(res, 404, {
        ok: false,
        error: "Không tìm thấy đơn hàng hợp lệ.",
      });
    }

    const nowIso = new Date().toISOString();
    const updated = await updateOrder(orderId, (o) => {
      o.paymentStatus =
        o.paymentStatus === "paid" ? "paid" : "awaiting_verification";
      o.updatedAt = nowIso;
      o.statusHistory = Array.isArray(o.statusHistory) ? o.statusHistory : [];
      o.statusHistory.push({
        status: o.status,
        at: nowIso,
        note: "Khách hàng đã xác nhận chuyển khoản VietQR.",
      });
      return o;
    });

    const vietQr =
      updated && updated.paymentMethod === "bank_transfer"
        ? buildVietQrInfo(updated)
        : null;
    return sendJson(res, 200, { ok: true, order: updated, vietQr });
  }

  return sendJson(res, 405, { ok: false, error: "Method not allowed" });
}
