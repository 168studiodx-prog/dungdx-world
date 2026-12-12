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
  buildVietQrInfo,
  calculatePricing,
  createOrder,
  getDisplayOrderCode,
  getEffectiveShopConfig,
  normalizePhone,
  toPublicOrder,
} from "../server/lib/order-service.js";
import {
  addUserNotification,
  checkRateLimit,
  claimIdempotencyKey,
  completeIdempotencyKey,
  getClientIp,
  getOrderById,
  getUserProfile,
  isSessionIdRevoked,
  listOrdersByEmail,
  listUserNotifications,
  releaseIdempotencyKey,
  saveUserProfile,
  updateOrder,
} from "../server/lib/store.js";

const CART_COOKIE = "dx_cart";
const ORDERS_COOKIE = "dx_orders";
const SESSION_COOKIE = "stm_session";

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
    const session = await readSession(req);
    if (!session) {
      return sendJson(res, 200, { ok: true, authenticated: false, orders: [] });
    }

    const storedOrders = await listOrdersByEmail(session.email);
    const byId = new Map();
    for (const order of storedOrders) {
      if (orderBelongsToSession(order, session)) {
        byId.set(order.orderId, order);
      }
    }
    for (const co of readOrdersCookie(req)) {
      if (co?.orderId && !byId.has(co.orderId) && orderBelongsToSession(co, session)) {
        byId.set(co.orderId, co);
      }
    }

    const [shopCfg, notifications] = await Promise.all([
      getEffectiveShopConfig(),
      listUserNotifications(session.email).catch(() => []),
    ]);
    const orders = Array.from(byId.values())
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((order) => ({
        ...toPublicOrder(order),
        vietQr: order.paymentMethod === "bank_transfer" ? buildVietQrInfo(order, shopCfg) : null,
      }));

    return sendJson(res, 200, { ok: true, authenticated: true, orders, notifications });
  }

  if (req.method === "POST") {
    if (!assertSameOrigin(req)) {
      return sendJson(res, 403, { ok: false, error: "Forbidden origin." });
    }
    const rl = await checkRateLimit(`order_create:${getClientIp(req)}`, 10, 3600);
    if (!rl.allowed) {
      return sendJson(res, 429, {
        ok: false,
        error: "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.",
      });
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { ok: false, error: "Invalid request body." });
    }
    if (
      hasUnexpectedFields(body, [
        "items",
        "useCart",
        "promoCode",
        "customer",
        "customerName",
        "address",
        "note",
        "shippingMethod",
        "paymentMethod",
        "idempotencyKey",
      ])
    ) {
      return sendJson(res, 400, { ok: false, error: "Unexpected fields in request." });
    }

    const cartState = readCart(req);
    const useCart = body.useCart !== false;
    // Buy-now (useCart=false) is isolated: never fall back to cart items/promo.
    const rawItems = useCart
      ? cartState.items
      : Array.isArray(body.items)
        ? body.items
        : [];
    // An explicitly sent promoCode (even empty = cleared at checkout) wins
    // over the cart cookie; only fall back when the field is absent.
    const promoCode =
      typeof body.promoCode === "string"
        ? body.promoCode
        : useCart
          ? cartState.promoCode
          : "";

    // M10: guest checkout — session is optional. Guests identify by the
    // email/phone on the order; the orderId itself is unguessable.
    const session = await readSession(req);
    const savedProfile = session
      ? await getUserProfile(session.email).catch(() => null)
      : null;
    if (savedProfile?.status === "blocked") {
      return sendJson(res, 403, {
        ok: false,
        error: "Tài khoản của bạn hiện đang bị hạn chế đặt hàng.",
      });
    }
    const rawCustomer = body.customer || {
      name: body.customerName,
      phone: body.phone,
      email: body.email,
      address: body.address,
      note: body.note,
    };
    const lockedEmail = session
      ? String(session.email || "").trim().toLowerCase()
      : String(rawCustomer?.email || "").trim().toLowerCase();
    const effectivePhone = String(
      rawCustomer?.phone || savedProfile?.phone || session?.phone || ""
    ).trim();

    // M3: idempotency — a retry with the same key returns the same order.
    const idempotencyKey =
      typeof body.idempotencyKey === "string" ? body.idempotencyKey.trim().slice(0, 128) : "";
    if (idempotencyKey) {
      const claim = await claimIdempotencyKey(idempotencyKey);
      if (!claim.claimed && claim.pending) {
        return sendJson(res, 409, {
          ok: false,
          error: "Đơn hàng đang được xử lý, vui lòng đợi trong giây lát.",
        });
      }
      if (!claim.claimed && claim.orderId) {
        const existing = await getOrderById(claim.orderId).catch(() => null);
        if (existing) {
          const shopCfgDup = await getEffectiveShopConfig();
          return sendJson(res, 200, {
            ok: true,
            duplicate: true,
            order: toPublicOrder(existing),
            vietQr:
              existing.paymentMethod === "bank_transfer"
                ? buildVietQrInfo(existing, shopCfgDup)
                : null,
            cart: calculatePricing(cartState.items, "standard", cartState.promoCode, shopCfgDup),
            orders: [toPublicOrder(existing)],
          });
        }
      }
    }

    try {
      const { order, vietQr } = await createOrder({
        rawItems,
        customer: {
          name: rawCustomer.name,
          email: lockedEmail,
          phone: effectivePhone,
          province: String(rawCustomer.province || "").trim(),
          address: rawCustomer.address,
          note: rawCustomer.note,
        },
        shippingMethod: body.shippingMethod || "standard",
        paymentMethod: body.paymentMethod || "cod",
        promoCode,
        user: session ? { email: session.email, sub: session.sub } : null,
      });

      if (idempotencyKey) {
        await completeIdempotencyKey(idempotencyKey, order.orderId);
      }

      if (session && !savedProfile?.phone && effectivePhone) {
        await saveUserProfile(lockedEmail, {
          displayName: rawCustomer.name || savedProfile?.displayName || session.displayName,
          phone: effectivePhone,
          address: rawCustomer.address || savedProfile?.address || "",
        }).catch(() => {});
      }

      const publicOrder = toPublicOrder(order);
      const prevOrders = readOrdersCookie(req).filter(
        (o) => o.orderId !== order.orderId
      );
      const nextOrders = [publicOrder, ...prevOrders].slice(0, 10);
      const ordersCookie = serializeCookie(
        ORDERS_COOKIE,
        signToken({ orders: nextOrders }),
        { httpOnly: true, maxAge: 30 * 24 * 60 * 60 }
      );

      const shopCfg = await getEffectiveShopConfig();
      const cookiesToSet = [ordersCookie];
      let nextCart = calculatePricing(cartState.items, "standard", cartState.promoCode, shopCfg);
      if (useCart) {
        const emptyCartCookie = serializeCookie(
          CART_COOKIE,
          signToken({ items: [], promoCode: "" }),
          { httpOnly: true, maxAge: 7 * 24 * 60 * 60 }
        );
        cookiesToSet.unshift(emptyCartCookie);
        nextCart = calculatePricing([], "standard", "", shopCfg);
      }

      return sendJson(
        res,
        201,
        {
          ok: true,
          order: publicOrder,
          vietQr,
          cart: nextCart,
          orders: nextOrders,
        },
        { "Set-Cookie": cookiesToSet }
      );
    } catch (err) {
      if (idempotencyKey) await releaseIdempotencyKey(idempotencyKey);
      return sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "PATCH") {
    if (!assertSameOrigin(req)) {
      return sendJson(res, 403, { ok: false, error: "Forbidden origin." });
    }
    const rl = await checkRateLimit(`order_patch:${getClientIp(req)}`, 15, 300);
    if (!rl.allowed) {
      return sendJson(res, 429, {
        ok: false,
        error: "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.",
      });
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { ok: false, error: "Invalid request body." });
    }
    if (hasUnexpectedFields(body, ["action", "orderId", "contact"])) {
      return sendJson(res, 400, { ok: false, error: "Unexpected fields in request." });
    }

    if (body.action !== "confirm_transfer") {
      return sendJson(res, 400, { ok: false, error: "Unsupported action." });
    }

    const session = await readSession(req);
    const savedProfile = session
      ? await getUserProfile(session.email).catch(() => null)
      : null;
    if (savedProfile?.status === "blocked") {
      return sendJson(res, 403, {
        ok: false,
        error: "Tài khoản của bạn hiện đang bị hạn chế thao tác.",
      });
    }

    const orderId = String(body.orderId || "").trim().toUpperCase();
    const existing = await getOrderById(orderId);
    // Logged-in owners, or guests proving the order email/phone (M10).
    const ownsOrder =
      existing &&
      ((session && orderBelongsToSession(existing, session)) ||
        contactMatchesOrder(existing, body.contact));
    if (!existing || !ownsOrder) {
      return sendJson(res, 404, {
        ok: false,
        error: "Không tìm thấy đơn hàng hợp lệ.",
      });
    }

    if (existing.paymentMethod !== "bank_transfer") {
      return sendJson(res, 400, {
        ok: false,
        error: "Đơn hàng này không sử dụng phương thức chuyển khoản VietQR.",
      });
    }
    if (existing.status === "cancelled" || existing.paymentStatus === "refunded") {
      return sendJson(res, 400, {
        ok: false,
        error: "Không thể xác nhận chuyển khoản cho đơn hàng đã huỷ hoặc đã hoàn tiền.",
      });
    }
    if (existing.paymentStatus === "paid" || existing.paymentStatus === "awaiting_verification") {
      return sendJson(res, 200, { ok: true, order: toPublicOrder(existing) });
    }

    const nowIso = new Date().toISOString();
    const updated = await updateOrder(orderId, (o) => {
      if (
        o.paymentMethod !== "bank_transfer" ||
        o.status === "cancelled" ||
        o.paymentStatus === "refunded" ||
        o.paymentStatus === "paid" ||
        o.paymentStatus === "awaiting_verification"
      ) {
        return o;
      }
      o.paymentStatus = "awaiting_verification";
      o.updatedAt = nowIso;
      o.statusHistory = Array.isArray(o.statusHistory) ? o.statusHistory : [];
      o.statusHistory.push({
        status: o.status,
        at: nowIso,
        note: "Khách hàng đã xác nhận chuyển khoản VietQR.",
      });
      return o;
    });

    const displayCode = getDisplayOrderCode(orderId);
    await addUserNotification(updated?.userEmail || updated?.email || session?.email, {
      id: `ord-ck-${orderId}-${Date.now()}`,
      date: nowIso.slice(0, 10),
      createdAt: nowIso,
      category: { vi: "THANH TOÁN", en: "PAYMENT" },
      title: {
        vi: `Đã gửi xác nhận CK đơn ${displayCode}`,
        en: `Transfer claim sent for ${displayCode}`,
      },
      body: {
        vi: "168 Studio đã ghi nhận thông báo chuyển khoản và đang đối soát.",
        en: "168 Studio has received your transfer notice and is verifying it.",
      },
      href: "/orders",
    }).catch(() => {});

    const shopCfg2 = await getEffectiveShopConfig();
    const vietQr =
      updated && updated.paymentMethod === "bank_transfer"
        ? buildVietQrInfo(updated, shopCfg2)
        : null;
    return sendJson(res, 200, { ok: true, order: toPublicOrder(updated), vietQr });
  }

  return sendJson(res, 405, { ok: false, error: "Method not allowed" });
}
