import crypto from "node:crypto";
import {
  assertSameOrigin,
  hasUnexpectedFields,
  parseCookies,
  readJsonBody,
  sendJson,
  serializeCookie,
  signToken,
  verifyToken,
} from "../server/lib/api-utils.js";
import {
  calculatePricing,
  getEffectiveShopConfig,
  getProduct,
  quotePricing,
  resolveProductColor,
  toPublicOrder,
  validatePromoCode,
} from "../server/lib/order-service.js";
import { checkRateLimit, getClientIp, getOrderById, isSessionIdRevoked } from "../server/lib/store.js";

const CART_COOKIE = "dx_cart";
const ORDERS_COOKIE = "dx_orders";
const SESSION_COOKIE = "stm_session";
const MAX_CART_LINES = 30;

async function readSession(req) {
  const cookies = parseCookies(req);
  const data = verifyToken(cookies[SESSION_COOKIE]);
  if (!data || !data.email) return null;
  if (data.sid) {
    const sidHash = crypto.createHash("sha256").update(String(data.sid)).digest("hex");
    if (await isSessionIdRevoked(sidHash)) return null;
  }
  return data;
}

function orderBelongsToSession(order, session) {
  if (!order || !session?.email) return false;
  const email = String(session.email).trim().toLowerCase();
  const orderUserEmail = String(order.userEmail || "").trim().toLowerCase();
  const orderEmail = String(order.email || "").trim().toLowerCase();
  return (
    (orderUserEmail && orderUserEmail === email) ||
    (orderEmail && orderEmail === email) ||
    Boolean(session.sub && order.userSub && String(order.userSub) === String(session.sub))
  );
}

function readCart(req) {
  const cookies = parseCookies(req);
  const data = verifyToken(cookies[CART_COOKIE]);
  return Array.isArray(data?.items) ? data.items : [];
}

function readPromo(req) {
  const cookies = parseCookies(req);
  const data = verifyToken(cookies[CART_COOKIE]);
  return typeof data?.promoCode === "string" ? data.promoCode : "";
}

function readOrdersCookie(req) {
  const cookies = parseCookies(req);
  const data = verifyToken(cookies[ORDERS_COOKIE]);
  return Array.isArray(data?.orders) ? data.orders : [];
}

async function syncOrdersFromStore(req) {
  const session = await readSession(req);
  if (!session) return [];
  const cookieOrders = readOrdersCookie(req).filter((o) => orderBelongsToSession(o, session));
  const results = await Promise.all(
    cookieOrders.map(async (o) => {
      try {
        const live = await getOrderById(o.orderId);
        const candidate = live || o;
        return orderBelongsToSession(candidate, session) ? candidate : null;
      } catch {
        return o;
      }
    })
  );
  // H3: never return internal fields (adminNote etc.) to customers.
  return results.filter(Boolean).map((o) => toPublicOrder(o));
}

export default async function handler(req, res) {
  const shopCfg = await getEffectiveShopConfig();

  if (req.method === "GET") {
    const rawItems = readCart(req);
    const promoCode = readPromo(req);
    const cart = calculatePricing(rawItems, "standard", promoCode, shopCfg);
    const orders = await syncOrdersFromStore(req);
    return sendJson(res, 200, { ok: true, cart, orders });
  }

  if (req.method === "POST") {
    if (!assertSameOrigin(req)) {
      return sendJson(res, 403, { ok: false, error: "Forbidden origin." });
    }
    const rl = await checkRateLimit(`cart_post:${getClientIp(req)}`, 60, 60);
    if (!rl.allowed) {
      return sendJson(res, 429, { ok: false, error: "Too many requests." });
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { ok: false, error: "Invalid request body." });
    }
    if (hasUnexpectedFields(body, ["action", "productId", "size", "color", "quantity", "promoCode", "items"])) {
      return sendJson(res, 400, { ok: false, error: "Unexpected fields in request." });
    }

    const action = body.action || "add";
    let items = readCart(req);
    let promoCode = readPromo(req);

    // M2: server-authoritative checkout quote. No cookie mutation, so
    // buy-now can quote its own items without touching the saved cart.
    if (action === "quote") {
      const quoteItems = Array.isArray(body.items) ? body.items : items;
      const quotePromo = typeof body.promoCode === "string" ? body.promoCode : promoCode;
      const { pricing, promoError } = await quotePricing(quoteItems, quotePromo);
      return sendJson(res, 200, { ok: true, cart: pricing, promoError });
    }

    if (action === "add") {
      const product = getProduct(body.productId, shopCfg);
      if (!product) {
        return sendJson(res, 404, { ok: false, error: "Không tìm thấy sản phẩm." });
      }
      if (product.inStock === false) {
        return sendJson(res, 400, { ok: false, error: "Sản phẩm tạm hết hàng." });
      }
      if (product.comingSoon === true) {
        return sendJson(res, 400, { ok: false, error: "Sản phẩm sắp ra mắt, chưa mở bán." });
      }
      const size = product.sizes.includes(body.size) ? body.size : product.sizes[0];
      const color = resolveProductColor(product, body.color).id;
      const delta = Math.max(1, Math.min(10, Math.trunc(Number(body.quantity) || 1)));
      const hasStockCap = typeof product.stock === "number" && Number.isFinite(product.stock);
      const totalForProduct = items
        .filter((i) => i.productId === product.id)
        .reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);
      if (hasStockCap && totalForProduct >= product.stock) {
        return sendJson(res, 400, { ok: false, error: "Số lượng đã đạt giới hạn tồn kho." });
      }
      const maxAdd = hasStockCap ? Math.max(1, product.stock - totalForProduct) : delta;
      const clampedDelta = Math.min(delta, maxAdd);
      const existing = items.find(
        (i) => i.productId === product.id && i.size === size && String(i.color || "") === color
      );
      if (existing) {
        existing.quantity = Math.min(20, existing.quantity + clampedDelta);
      } else if (items.length >= MAX_CART_LINES) {
        return sendJson(res, 400, {
          ok: false,
          error: `Giỏ hàng chỉ hỗ trợ tối đa ${MAX_CART_LINES} dòng sản phẩm.`,
        });
      } else {
        items.push({ productId: product.id, size, color, quantity: clampedDelta });
      }
    } else if (action === "update") {
      const rawQty = Number(body.quantity);
      if (!Number.isFinite(rawQty)) {
        return sendJson(res, 400, { ok: false, error: "Invalid quantity." });
      }
      const qty = Math.trunc(rawQty);
      const size = String(body.size || "");
      const color = String(body.color || "");
      if (qty <= 0) {
        items = items.filter(
          (i) =>
            !(i.productId === body.productId && i.size === size && String(i.color || "") === color)
        );
      } else {
        const target = items.find(
          (i) => i.productId === body.productId && i.size === size && String(i.color || "") === color
        );
        if (target) target.quantity = Math.min(20, Math.max(1, qty));
      }
    } else if (action === "remove") {
      const size = String(body.size || "");
      const color = String(body.color || "");
      items = items.filter(
        (i) =>
          !(i.productId === body.productId && i.size === size && String(i.color || "") === color)
      );
    } else if (action === "clear") {
      items = [];
      promoCode = "";
    } else if (action === "applyPromo") {
      const candidate = String(body.promoCode || "").trim().toUpperCase();
      if (!candidate) {
        promoCode = "";
      } else {
        const basePricing = calculatePricing(items, "standard", "", shopCfg);
        const validation = await validatePromoCode(
          shopCfg,
          candidate,
          basePricing.subtotalVnd,
          basePricing.items.length
        );
        if (!validation.ok) {
          return sendJson(res, 400, { ok: false, error: validation.error });
        }
        promoCode = candidate;
      }
    } else {
      return sendJson(res, 400, { ok: false, error: "Unsupported cart action." });
    }

    const cartCookie = serializeCookie(CART_COOKIE, signToken({ items, promoCode }), {
      httpOnly: true,
      maxAge: 7 * 24 * 60 * 60,
    });
    return sendJson(
      res,
      200,
      {
        ok: true,
        cart: calculatePricing(items, "standard", promoCode, shopCfg),
        orders: await syncOrdersFromStore(req),
      },
      { "Set-Cookie": cartCookie }
    );
  }

  return sendJson(res, 405, { ok: false, error: "Method not allowed" });
}
