import { ARTIST_CONFIG } from "../config/artist.js";
import {
  parseCookies,
  readJsonBody,
  sendJson,
  serializeCookie,
  signToken,
  verifyToken,
} from "../server/lib/api-utils.js";
import {
  calculatePricing,
  createOrder,
  getProduct,
  resolveProductColor,
} from "../server/lib/order-service.js";
import { getOrderById } from "../server/lib/store.js";

const CART_COOKIE = "dx_cart";
const ORDERS_COOKIE = "dx_orders";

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

async function syncOrdersFromStore(cookieOrders) {
  const synced = [];
  for (const o of cookieOrders) {
    try {
      const live = await getOrderById(o.orderId);
      synced.push(live || o);
    } catch {
      synced.push(o);
    }
  }
  return synced;
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    const rawItems = readCart(req);
    const promoCode = readPromo(req);
    const cart = calculatePricing(rawItems, "standard", promoCode);
    const orders = await syncOrdersFromStore(readOrdersCookie(req));
    return sendJson(res, 200, { ok: true, cart, orders });
  }

  if (req.method === "POST") {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }

    const action = body.action || "add";
    let items = readCart(req);
    let promoCode = readPromo(req);

    if (action === "add") {
      const product = getProduct(body.productId);
      if (!product) {
        return sendJson(res, 404, { ok: false, error: "Không tìm thấy sản phẩm." });
      }
      if (product.inStock === false) {
        return sendJson(res, 400, { ok: false, error: "Sản phẩm tạm hết hàng." });
      }
      const size = product.sizes.includes(body.size) ? body.size : product.sizes[0];
      const color = resolveProductColor(product, body.color).id;
      const delta = Math.max(1, Math.min(10, Number(body.quantity) || 1));
      const existing = items.find(
        (i) => i.productId === product.id && i.size === size && String(i.color || "") === color
      );
      if (existing) {
        existing.quantity = Math.min(20, existing.quantity + delta);
      } else {
        items.push({ productId: product.id, size, color, quantity: delta });
      }
    } else if (action === "update") {
      const qty = Number(body.quantity);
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
      } else if (!ARTIST_CONFIG.shop.promoCodes?.[candidate]) {
        return sendJson(res, 400, {
          ok: false,
          error: "Mã ưu đãi không hợp lệ hoặc đã hết hạn.",
        });
      } else {
        promoCode = candidate;
      }
    } else if (action === "checkout") {
      try {
        const { order, vietQr } = await createOrder({
          rawItems: items,
          customer: {
            name: body.customerName,
            email: body.email,
            phone: body.phone,
            province: body.province,
            address: body.address,
            note: body.note,
          },
          shippingMethod: body.shippingMethod || "standard",
          paymentMethod: body.paymentMethod || "cod",
          promoCode: body.promoCode || promoCode,
        });

        const orders = [order, ...readOrdersCookie(req)].slice(0, 10);
        const emptyCartCookie = serializeCookie(
          CART_COOKIE,
          signToken({ items: [], promoCode: "" }),
          { httpOnly: true, maxAge: 7 * 24 * 60 * 60 }
        );
        const ordersCookie = serializeCookie(ORDERS_COOKIE, signToken({ orders }), {
          httpOnly: true,
          maxAge: 30 * 24 * 60 * 60,
        });

        return sendJson(
          res,
          200,
          {
            ok: true,
            order,
            vietQr,
            cart: calculatePricing([], "standard", ""),
            orders,
          },
          { "Set-Cookie": [emptyCartCookie, ordersCookie] }
        );
      } catch (err) {
        return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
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
        cart: calculatePricing(items, "standard", promoCode),
        orders: await syncOrdersFromStore(readOrdersCookie(req)),
      },
      { "Set-Cookie": cartCookie }
    );
  }

  return sendJson(res, 405, { ok: false, error: "Method not allowed" });
}
