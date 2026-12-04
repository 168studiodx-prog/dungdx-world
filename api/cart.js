import crypto from "node:crypto";
import { ARTIST_CONFIG } from "../config/artist.js";
import {
  isValidEmail,
  parseCookies,
  readJsonBody,
  sendJson,
  serializeCookie,
  signToken,
  verifyToken,
} from "../lib/api-utils.js";

const CART_COOKIE = "dx_cart";
const ORDERS_COOKIE = "dx_orders";

function getProduct(productId) {
  return ARTIST_CONFIG.shop.items.find((item) => item.id === productId) || null;
}

function readCart(req) {
  const cookies = parseCookies(req);
  const data = verifyToken(cookies[CART_COOKIE]);
  return Array.isArray(data?.items) ? data.items : [];
}

function readOrders(req) {
  const cookies = parseCookies(req);
  const data = verifyToken(cookies[ORDERS_COOKIE]);
  return Array.isArray(data?.orders) ? data.orders : [];
}

function enrichCart(rawItems) {
  const items = [];
  let subtotalVnd = 0;
  let totalQuantity = 0;
  for (const entry of rawItems) {
    const product = getProduct(entry.productId);
    if (!product) continue;
    const qty = Math.max(1, Math.min(20, Number(entry.quantity) || 1));
    const size = product.sizes.includes(entry.size) ? entry.size : product.sizes[0];
    const lineTotal = product.priceVnd * qty;
    subtotalVnd += lineTotal;
    totalQuantity += qty;
    items.push({
      productId: product.id,
      name: product.name,
      image: product.image,
      size,
      quantity: qty,
      unitPriceVnd: product.priceVnd,
      lineTotalVnd: lineTotal,
    });
  }
  return { items, subtotalVnd, totalQuantity, currency: "VND" };
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    const cart = enrichCart(readCart(req));
    const orders = readOrders(req);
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

    if (action === "add") {
      const product = getProduct(body.productId);
      if (!product) {
        return sendJson(res, 404, { ok: false, error: "Product not found." });
      }
      const size = product.sizes.includes(body.size) ? body.size : product.sizes[0];
      const delta = Math.max(1, Math.min(10, Number(body.quantity) || 1));
      const existing = items.find((i) => i.productId === product.id && i.size === size);
      if (existing) {
        existing.quantity = Math.min(20, existing.quantity + delta);
      } else {
        items.push({ productId: product.id, size, quantity: delta });
      }
    } else if (action === "update") {
      const qty = Number(body.quantity);
      const size = String(body.size || "");
      if (qty <= 0) {
        items = items.filter((i) => !(i.productId === body.productId && i.size === size));
      } else {
        const target = items.find((i) => i.productId === body.productId && i.size === size);
        if (target) target.quantity = Math.min(20, Math.max(1, qty));
      }
    } else if (action === "remove") {
      const size = String(body.size || "");
      items = items.filter((i) => !(i.productId === body.productId && i.size === size));
    } else if (action === "clear") {
      items = [];
    } else if (action === "checkout") {
      const enriched = enrichCart(items);
      if (enriched.items.length === 0) {
        return sendJson(res, 400, { ok: false, error: "Your cart is empty." });
      }
      const customerName = String(body.customerName || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const phone = String(body.phone || "").trim();
      const address = String(body.address || "").trim();

      if (customerName.length < 2) {
        return sendJson(res, 400, { ok: false, error: "Please enter recipient name." });
      }
      if (!isValidEmail(email)) {
        return sendJson(res, 400, { ok: false, error: "Please enter a valid email address." });
      }
      if (phone.length < 7) {
        return sendJson(res, 400, { ok: false, error: "Please enter a valid phone number." });
      }
      if (address.length < 5) {
        return sendJson(res, 400, { ok: false, error: "Please enter a shipping address." });
      }

      const orderId =
        "DX-" +
        crypto
          .createHash("sha256")
          .update(`${email}:${Date.now()}:${Math.random()}`)
          .digest("hex")
          .slice(0, 8)
          .toUpperCase();

      const order = {
        orderId,
        createdAt: new Date().toISOString(),
        status: "Pre-order Confirmed",
        customerName,
        email,
        phone,
        address,
        items: enriched.items,
        subtotalVnd: enriched.subtotalVnd,
        currency: "VND",
      };

      const orders = [order, ...readOrders(req)].slice(0, 5);
      const emptyCartCookie = serializeCookie(CART_COOKIE, signToken({ items: [] }), {
        httpOnly: true,
        maxAge: 7 * 24 * 60 * 60,
      });
      const ordersCookie = serializeCookie(ORDERS_COOKIE, signToken({ orders }), {
        httpOnly: true,
        maxAge: 30 * 24 * 60 * 60,
      });

      return sendJson(
        res,
        200,
        { ok: true, order, cart: enrichCart([]), orders },
        { "Set-Cookie": [emptyCartCookie, ordersCookie] }
      );
    } else {
      return sendJson(res, 400, { ok: false, error: "Unsupported cart action." });
    }

    const cartCookie = serializeCookie(CART_COOKIE, signToken({ items }), {
      httpOnly: true,
      maxAge: 7 * 24 * 60 * 60,
    });
    return sendJson(
      res,
      200,
      { ok: true, cart: enrichCart(items), orders: readOrders(req) },
      { "Set-Cookie": cartCookie }
    );
  }

  return sendJson(res, 405, { ok: false, error: "Method not allowed" });
}
