import crypto from "node:crypto";
import { ARTIST_CONFIG } from "../../config/artist.js";
import { isValidEmail } from "./api-utils.js";
import { notifyNewOrder } from "./notify.js";
import {
  addUserNotification,
  getAdminOverrides,
  listOrders,
  reserveStock,
  restoreStock,
  saveOrder,
} from "./store.js";

export function normalizePhone(phone) {
  let clean = String(phone || "").replace(/[\s().-]/g, "");
  if (clean.startsWith("+84")) clean = "0" + clean.slice(3);
  else if (clean.startsWith("84") && clean.length >= 10) clean = "0" + clean.slice(2);
  return clean;
}

export function isValidVnPhone(phone) {
  const norm = normalizePhone(phone);
  return /^0\d{8,10}$/.test(norm);
}

export async function getEffectiveShopConfig() {
  const overrides = await getAdminOverrides();
  const baseShop = ARTIST_CONFIG.shop || {};
  const prodOverrides = overrides.products || {};

  const items = (baseShop.items || []).map((item) => {
    const ov = prodOverrides[item.id];
    if (!ov || typeof ov !== "object") return { ...item };
    const next = { ...item };
    if (typeof ov.inStock === "boolean") next.inStock = ov.inStock;
    if (typeof ov.comingSoon === "boolean") next.comingSoon = ov.comingSoon;
    if (typeof ov.priceVnd === "number" && Number.isFinite(ov.priceVnd) && ov.priceVnd >= 0) {
      next.priceVnd = Math.round(ov.priceVnd);
    }
    if (ov.stock !== undefined && ov.stock !== null && ov.stock !== "") {
      const stk = Math.max(0, Math.trunc(Number(ov.stock) || 0));
      next.stock = stk;
      if (stk <= 0) next.inStock = false;
    }
    if (ov.badge && typeof ov.badge === "object") next.badge = ov.badge;
    return next;
  });

  const promoCodes = { ...(baseShop.promoCodes || {}) };
  for (const [rawCode, ov] of Object.entries(overrides.promoCodes || {})) {
    const code = String(rawCode || "").trim().toUpperCase();
    if (!code || !ov || typeof ov !== "object") continue;
    if (ov.deleted) {
      delete promoCodes[code];
      continue;
    }
    const base = promoCodes[code] || {};
    promoCodes[code] = {
      ...base,
      ...ov,
      code,
    };
  }

  const shipping = {
    ...(baseShop.shipping || { standardFeeVnd: 30000, freeThresholdVnd: 1000000 }),
    ...(overrides.shipping || {}),
  };

  // M8: once admin saves payment settings they replace config wholesale, so
  // clearing the bank fields means "not configured" instead of silently
  // falling back to a hardcoded account.
  const payment =
    overrides.payment && typeof overrides.payment === "object"
      ? { ...overrides.payment }
      : { ...(baseShop.payment || {}) };
  payment.bankConfigured = Boolean(payment.bankId && payment.accountNo);

  return {
    ...baseShop,
    items,
    promoCodes,
    shipping,
    payment,
  };
}

export async function getEffectiveSiteData() {
  const [overrides, shop] = await Promise.all([
    getAdminOverrides(),
    getEffectiveShopConfig(),
  ]);
  const notifications = Array.isArray(overrides.notifications)
    ? overrides.notifications.filter((n) => n && n.active !== false)
    : ARTIST_CONFIG.notifications || [];
  // H1: promo codes are secrets — never ship them to anonymous clients.
  // Checkout validates codes server-side via /api/cart quote.
  const { promoCodes: _promoCodes, ...publicShop } = shop;
  return {
    ...ARTIST_CONFIG,
    shop: publicShop,
    notifications,
  };
}

export function getProduct(productId, shopCfg = ARTIST_CONFIG.shop) {
  return (shopCfg?.items || []).find((item) => item.id === productId) || null;
}

export function resolveProductColor(product, requestedColor) {
  if (!Array.isArray(product?.colors) || product.colors.length === 0) {
    return { id: "", label: null };
  }
  const req = String(requestedColor || "").trim().toLowerCase();
  const match =
    product.colors.find(
      (c) =>
        String(c.id || "").toLowerCase() === req ||
        String(c.label?.vi || "").toLowerCase() === req ||
        String(c.label?.en || "").toLowerCase() === req
    ) || product.colors[0];
  return { id: match.id, label: match.label };
}

export function calculatePricing(
  rawItems,
  shippingMethod = "standard",
  promoCode = "",
  shopCfg = ARTIST_CONFIG.shop
) {
  const items = [];
  const warnings = [];
  let subtotalVnd = 0;
  let totalQuantity = 0;
  const remainingStock = new Map();

  for (const entry of Array.isArray(rawItems) ? rawItems.slice(0, 30) : []) {
    const product = getProduct(entry.productId, shopCfg);
    const requestedQty = Math.max(1, Math.min(20, Math.trunc(Number(entry.quantity) || 1)));
    if (!product || product.inStock === false || product.comingSoon === true) {
      warnings.push({
        productId: String(entry.productId || ""),
        type: product?.comingSoon === true ? "coming_soon" : "unavailable",
        requested: requestedQty,
        applied: 0,
      });
      continue;
    }
    let qty = requestedQty;
    if (typeof product.stock === "number" && Number.isFinite(product.stock)) {
      const avail = remainingStock.has(product.id)
        ? remainingStock.get(product.id)
        : Math.max(0, Math.trunc(product.stock));
      if (avail <= 0) {
        warnings.push({
          productId: product.id,
          type: "out_of_stock",
          requested: requestedQty,
          applied: 0,
        });
        continue;
      }
      qty = Math.min(qty, avail);
      if (qty < requestedQty) {
        warnings.push({
          productId: product.id,
          type: "quantity_clamped",
          requested: requestedQty,
          applied: qty,
        });
      }
      remainingStock.set(product.id, avail - qty);
    }
    const size = product.sizes.includes(entry.size) ? entry.size : product.sizes[0];
    const colorObj = resolveProductColor(product, entry.color);
    const lineTotal = product.priceVnd * qty;
    subtotalVnd += lineTotal;
    totalQuantity += qty;
    items.push({
      productId: product.id,
      sku: product.sku || product.id.toUpperCase(),
      name: product.name,
      image: product.image,
      size,
      color: colorObj.id,
      colorLabel: colorObj.label,
      quantity: qty,
      unitPriceVnd: product.priceVnd,
      lineTotalVnd: lineTotal,
    });
  }

  const shipCfg = shopCfg?.shipping || {
    standardFeeVnd: 30000,
    freeThresholdVnd: 1000000,
  };

  const normalizedMethod = "standard";
  let shippingFeeVnd = items.length === 0 ? 0 : Number(shipCfg.standardFeeVnd) || 0;

  if (
    items.length > 0 &&
    shipCfg.freeThresholdVnd > 0 &&
    subtotalVnd >= shipCfg.freeThresholdVnd
  ) {
    shippingFeeVnd = 0;
  }

  const code = String(promoCode || "").trim().toUpperCase();
  const promoDef = code ? shopCfg?.promoCodes?.[code] : null;
  let discountVnd = 0;
  let appliedPromo = null;

  const isExpired = Boolean(
    promoDef?.expiresAt &&
      Date.now() > new Date(`${String(promoDef.expiresAt).slice(0, 10)}T23:59:59.999Z`).getTime()
  );

  if (
    promoDef &&
    promoDef.enabled !== false &&
    !isExpired &&
    items.length > 0 &&
    subtotalVnd >= (Number(promoDef.minSubtotalVnd) || 0)
  ) {
    if (promoDef.type === "percent") {
      discountVnd = Math.round((subtotalVnd * (Number(promoDef.value) || 0)) / 100);
      appliedPromo = { code, label: promoDef.label };
    } else if (promoDef.type === "fixed") {
      discountVnd = Math.min(subtotalVnd, Math.max(0, Math.round(Number(promoDef.value) || 0)));
      appliedPromo = { code, label: promoDef.label };
    } else if (promoDef.type === "freeship" && normalizedMethod === "standard") {
      shippingFeeVnd = 0;
      appliedPromo = { code, label: promoDef.label };
    }
  }

  const totalVnd = Math.max(0, subtotalVnd - discountVnd + shippingFeeVnd);

  let promoStatus = null;
  if (code) {
    let reason = "applied";
    if (!promoDef) reason = "not_found";
    else if (promoDef.enabled === false) reason = "disabled";
    else if (isExpired) reason = "expired";
    else if (items.length === 0) reason = "empty_cart";
    else if (subtotalVnd < (Number(promoDef.minSubtotalVnd) || 0)) reason = "min_subtotal";
    else if (!appliedPromo) reason = "not_applicable";
    promoStatus = { code, applied: Boolean(appliedPromo), reason };
  }

  return {
    items,
    warnings,
    totalQuantity,
    subtotalVnd,
    discountVnd,
    shippingMethod: normalizedMethod,
    shippingFeeVnd,
    totalVnd,
    appliedPromo,
    promoStatus,
    currency: "VND",
  };
}

const PROMO_ERRORS = {
  not_found: "Mã ưu đãi không hợp lệ.",
  disabled: "Mã ưu đãi đã bị tắt.",
  expired: "Mã ưu đãi đã hết hạn.",
  min_subtotal: "Đơn hàng chưa đạt giá trị tối thiểu để dùng mã này.",
  max_uses: "Mã ưu đãi đã hết lượt sử dụng.",
  empty_cart: "Giỏ hàng đang trống nên chưa áp dụng được mã.",
  not_applicable: "Mã ưu đãi không áp dụng được cho đơn này.",
};

// M2: full server-side promo validation, including maxUses.
export async function validatePromoCode(shopCfg, rawCode, subtotalVnd, itemCount) {
  const code = String(rawCode || "").trim().toUpperCase();
  if (!code) return { ok: true, code: "", error: "" };
  const def = shopCfg?.promoCodes?.[code];
  let reason = "";
  if (!def) reason = "not_found";
  else if (def.enabled === false) reason = "disabled";
  else if (
    def.expiresAt &&
    Date.now() > new Date(`${String(def.expiresAt).slice(0, 10)}T23:59:59.999Z`).getTime()
  )
    reason = "expired";
  else if (itemCount === 0) reason = "empty_cart";
  else if (subtotalVnd < (Number(def.minSubtotalVnd) || 0)) reason = "min_subtotal";
  else if (Number(def.maxUses) > 0) {
    const existingOrders = await listOrders();
    const usedCount = existingOrders.filter(
      (o) => o.status !== "cancelled" && String(o.promoCode || "").toUpperCase() === code
    ).length;
    if (usedCount >= Number(def.maxUses)) reason = "max_uses";
  }
  return reason
    ? { ok: false, code, error: PROMO_ERRORS[reason] || PROMO_ERRORS.not_applicable, reason }
    : { ok: true, code, error: "" };
}

// Server-authoritative quote for checkout (M2): totals + promo error + warnings.
export async function quotePricing(rawItems, promoCode = "") {
  const shopCfg = await getEffectiveShopConfig();
  const pricing = calculatePricing(rawItems, "standard", promoCode, shopCfg);
  const validation = await validatePromoCode(
    shopCfg,
    promoCode,
    pricing.subtotalVnd,
    pricing.items.length
  );
  return {
    pricing,
    promoError: validation.ok ? "" : validation.error,
    shopCfg,
  };
}

// H3: whitelist of order fields safe to return to the customer.
export function toPublicOrder(order) {
  if (!order || typeof order !== "object") return order;
  const adminNote = String(order.adminNote || "");
  return {
    orderId: order.orderId,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    status: order.status,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    customerName: order.customerName,
    email: order.email,
    phone: order.phone,
    province: order.province || "",
    address: order.address,
    note: order.note || "",
    items: order.items || [],
    subtotalVnd: order.subtotalVnd,
    discountVnd: order.discountVnd,
    promoCode: order.promoCode || "",
    shippingMethod: order.shippingMethod,
    shippingFeeVnd: order.shippingFeeVnd,
    totalVnd: order.totalVnd,
    currency: order.currency || "VND",
    trackingCode: order.trackingCode || "",
    statusHistory: (Array.isArray(order.statusHistory) ? order.statusHistory : []).map(
      (h) => ({
        status: h.status,
        at: h.at,
        // Legacy entries sometimes copied adminNote into the history note.
        note: adminNote && h.note === adminNote ? "" : h.note || "",
      })
    ),
  };
}

export function getShortOrderCode(orderId) {
  const clean = String(orderId || "")
    .replace(/[^A-Z0-9]/gi, "")
    .toUpperCase();
  const tail = clean.slice(-8) || "00000000";
  return `DX${tail}`;
}

export function getDisplayOrderCode(orderId) {
  const clean = String(orderId || "")
    .replace(/[^A-Z0-9]/gi, "")
    .toUpperCase();
  return clean.length >= 6 ? `DX-${clean.slice(-6)}` : String(orderId || "");
}

export function buildVietQrInfo(order, shopCfg = ARTIST_CONFIG.shop) {
  const pay = shopCfg?.payment || {};
  // M8: no hardcoded fallback account — unconfigured means no QR, loudly.
  const bankId = String(pay.bankId || "").trim();
  const accountNo = String(pay.accountNo || "").trim();
  const accountName = String(pay.accountName || "").trim();
  const bankName = String(pay.bankName || "").trim();
  const bankConfigured = Boolean(bankId && accountNo);
  const transferMemo = getShortOrderCode(order.orderId);
  const amount = Math.max(0, Number(order.totalVnd) || 0);

  const qrUrl = bankConfigured
    ? `https://img.vietqr.io/image/${encodeURIComponent(bankId)}-${encodeURIComponent(
        accountNo
      )}-compact2.png?amount=${amount}&addInfo=${encodeURIComponent(
        transferMemo
      )}&accountName=${encodeURIComponent(accountName)}`
    : "";

  return {
    bankId,
    bankName,
    accountNo,
    accountName,
    transferMemo,
    amountVnd: amount,
    qrUrl,
    bankConfigured,
  };
}

function generateOrderId() {
  const now = new Date();
  const yy = String(now.getUTCFullYear()).slice(-2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(now.getUTCDate()).padStart(2, "0");
  const rand = crypto.randomBytes(16).toString("hex").toUpperCase();
  return `DX-${yy}${mm}${dd}-${rand}`;
}

export async function createOrder({
  rawItems,
  customer,
  shippingMethod = "standard",
  paymentMethod = "cod",
  promoCode = "",
  user = null,
}) {
  const shopCfg = await getEffectiveShopConfig();
  const pricing = calculatePricing(rawItems, shippingMethod, promoCode, shopCfg);
  if (pricing.items.length === 0) {
    const hasRequested = Array.isArray(rawItems) && rawItems.length > 0;
    const err = new Error(
      hasRequested
        ? "Sản phẩm trong giỏ đã hết hàng hoặc ngừng bán. Vui lòng kiểm tra lại giỏ hàng."
        : "Giỏ hàng của bạn đang trống."
    );
    err.statusCode = 400;
    throw err;
  }
  // M2: an invalid/exhausted promo is an explicit error, never a silent drop.
  const promoValidation = await validatePromoCode(
    shopCfg,
    promoCode,
    pricing.subtotalVnd,
    pricing.items.length
  );
  if (!promoValidation.ok) {
    const err = new Error(promoValidation.error);
    err.statusCode = 400;
    throw err;
  }

  const customerName = String(customer?.name || "").trim();
  const email = String(customer?.email || "").trim().toLowerCase();
  const phone = String(customer?.phone || "").trim();
  const province = String(customer?.province || "").trim();
  const address = String(customer?.address || "").trim();
  const note = String(customer?.note || "").trim().slice(0, 400);

  if (customerName.length < 2) {
    const err = new Error("Vui lòng nhập họ và tên người nhận (tối thiểu 2 ký tự).");
    err.statusCode = 400;
    throw err;
  }
  if (!isValidVnPhone(phone)) {
    const err = new Error("Vui lòng nhập số điện thoại Việt Nam hợp lệ (VD: 0901234567).");
    err.statusCode = 400;
    throw err;
  }
  if (!isValidEmail(email)) {
    const err = new Error("Vui lòng nhập địa chỉ email hợp lệ.");
    err.statusCode = 400;
    throw err;
  }
  if (address.length < 5) {
    const err = new Error("Vui lòng nhập địa chỉ giao hàng chi tiết.");
    err.statusCode = 400;
    throw err;
  }

  const normalizedPayment = paymentMethod === "bank_transfer" ? "bank_transfer" : "cod";
  const nowIso = new Date().toISOString();
  const orderId = generateOrderId();

  const order = {
    orderId,
    createdAt: nowIso,
    updatedAt: nowIso,
    status: "pending",
    paymentMethod: normalizedPayment,
    paymentStatus: normalizedPayment === "bank_transfer" ? "unpaid" : "cod_pending",
    customerName,
    email,
    userEmail: user?.email ? String(user.email).trim().toLowerCase() : "",
    userSub: user?.sub ? String(user.sub) : "",
    phone,
    phoneNormalized: normalizePhone(phone),
    province,
    address,
    note,
    items: pricing.items,
    subtotalVnd: pricing.subtotalVnd,
    discountVnd: pricing.discountVnd,
    promoCode: pricing.appliedPromo ? pricing.appliedPromo.code : "",
    shippingMethod: pricing.shippingMethod,
    shippingFeeVnd: pricing.shippingFeeVnd,
    totalVnd: pricing.totalVnd,
    currency: "VND",
    adminNote: "",
    statusHistory: [
      {
        status: "pending",
        at: nowIso,
        note: "Đơn hàng đã được tiếp nhận bởi 168 Studio.",
      },
    ],
  };

  const trackedItems = pricing.items
    .filter((it) => {
      const p = getProduct(it.productId, shopCfg);
      return typeof p?.stock === "number" && Number.isFinite(p.stock);
    })
    .map((it) => ({
      productId: it.productId,
      quantity: it.quantity,
      baseStock: getProduct(it.productId, shopCfg)?.stock,
    }));
  if (trackedItems.length > 0) {
    const reserved = await reserveStock(trackedItems);
    if (!reserved) {
      const err = new Error(
        "Tồn kho vừa thay đổi và không còn đủ số lượng. Vui lòng kiểm tra lại giỏ hàng."
      );
      err.statusCode = 409;
      throw err;
    }
    order.stockReserved = true;
  }

  try {
    await saveOrder(order);
  } catch (err) {
    if (trackedItems.length > 0) await restoreStock(trackedItems).catch(() => {});
    throw err;
  }

  const displayCode = getDisplayOrderCode(orderId);
  await addUserNotification(user?.email || email, {
    id: `ord-new-${orderId}`,
    date: nowIso.slice(0, 10),
    createdAt: nowIso,
    category: { vi: "ĐƠN HÀNG", en: "ORDER" },
    title: {
      vi: `Đơn ${displayCode} đã được tiếp nhận`,
      en: `Order ${displayCode} received`,
    },
    body: {
      vi:
        normalizedPayment === "bank_transfer"
          ? `Đơn hàng trị giá ${new Intl.NumberFormat("vi-VN").format(order.totalVnd)} ₫ đang chờ chuyển khoản (${getShortOrderCode(orderId)}).`
          : `Đơn hàng COD trị giá ${new Intl.NumberFormat("vi-VN").format(order.totalVnd)} ₫ đang chờ xác nhận.`,
      en: `Order total ${new Intl.NumberFormat("vi-VN").format(order.totalVnd)} ₫ has been placed.`,
    },
    href: "/orders",
  }).catch(() => {});

  const vietQr = normalizedPayment === "bank_transfer" ? buildVietQrInfo(order, shopCfg) : null;
  // M3: notify must not block the order response for up to 5s. Give it a
  // short window; the order is already saved either way.
  await Promise.race([
    notifyNewOrder(order).catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 1200)),
  ]);

  return { order, vietQr };
}
