import crypto from "node:crypto";
import { ARTIST_CONFIG } from "../../config/artist.js";
import { isValidEmail } from "./api-utils.js";
import { notifyNewOrder } from "./notify.js";
import {
  addUserNotification,
  getAdminOverrides,
  listOrders,
  saveAdminOverrides,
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

  const payment = {
    ...(baseShop.payment || {}),
    ...(overrides.payment || {}),
  };
  if (overrides.payment && (overrides.payment.bankId || overrides.payment.accountNo)) {
    payment.bankConfigured = true;
  }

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
  return {
    ...ARTIST_CONFIG,
    shop,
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
  let subtotalVnd = 0;
  let totalQuantity = 0;
  const remainingStock = new Map();

  for (const entry of Array.isArray(rawItems) ? rawItems.slice(0, 30) : []) {
    const product = getProduct(entry.productId, shopCfg);
    if (!product || product.inStock === false || product.comingSoon === true) continue;
    let qty = Math.max(1, Math.min(20, Math.trunc(Number(entry.quantity) || 1)));
    if (typeof product.stock === "number" && Number.isFinite(product.stock)) {
      const avail = remainingStock.has(product.id)
        ? remainingStock.get(product.id)
        : Math.max(0, Math.trunc(product.stock));
      if (avail <= 0) continue;
      qty = Math.min(qty, avail);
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

  return {
    items,
    totalQuantity,
    subtotalVnd,
    discountVnd,
    shippingMethod: normalizedMethod,
    shippingFeeVnd,
    totalVnd,
    appliedPromo,
    currency: "VND",
  };
}

export function getShortOrderCode(orderId) {
  const clean = String(orderId || "")
    .replace(/[^A-Z0-9]/gi, "")
    .toUpperCase();
  const tail = clean.slice(-4) || "0000";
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
  const bankId = pay.bankId || "MB";
  const accountNo = pay.accountNo || "0168168168";
  const accountName = pay.accountName || "168 STUDIO DUNG DX";
  const bankName = pay.bankName || "MB Bank";
  const transferMemo = getShortOrderCode(order.orderId);
  const amount = Math.max(0, Number(order.totalVnd) || 0);

  const qrUrl = `https://img.vietqr.io/image/${encodeURIComponent(bankId)}-${encodeURIComponent(
    accountNo
  )}-compact2.png?amount=${amount}&addInfo=${encodeURIComponent(
    transferMemo
  )}&accountName=${encodeURIComponent(accountName)}`;

  return {
    bankId,
    bankName,
    accountNo,
    accountName,
    transferMemo,
    amountVnd: amount,
    qrUrl,
    bankConfigured: Boolean(pay.bankConfigured),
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
  let effectivePromo = promoCode;
  const normCode = String(promoCode || "").trim().toUpperCase();
  const promoCfg = normCode ? shopCfg?.promoCodes?.[normCode] : null;
  if (promoCfg && Number(promoCfg.maxUses) > 0) {
    const existingOrders = await listOrders();
    const usedCount = existingOrders.filter(
      (o) => o.status !== "cancelled" && String(o.promoCode || "").toUpperCase() === normCode
    ).length;
    if (usedCount >= Number(promoCfg.maxUses)) {
      effectivePromo = "";
    }
  }
  const pricing = calculatePricing(rawItems, shippingMethod, effectivePromo, shopCfg);
  if (pricing.items.length === 0) {
    const err = new Error("Giỏ hàng của bạn đang trống.");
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

  await saveOrder(order);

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

  // Decrement stock if tracked in adminOverrides
  const trackedItems = pricing.items.filter((it) => {
    const p = getProduct(it.productId, shopCfg);
    return typeof p?.stock === "number" && Number.isFinite(p.stock);
  });
  if (trackedItems.length > 0) {
    await saveAdminOverrides((cur) => {
      const products = { ...(cur.products || {}) };
      for (const it of trackedItems) {
        const curProd = products[it.productId] || {};
        const pCfg = getProduct(it.productId, shopCfg);
        const curStock = typeof curProd.stock === "number" ? curProd.stock : pCfg?.stock ?? 0;
        const nextStock = Math.max(0, curStock - it.quantity);
        products[it.productId] = {
          ...curProd,
          stock: nextStock,
          inStock: nextStock > 0 ? curProd.inStock !== false : false,
        };
      }
      return { ...cur, products };
    }).catch(() => {});
  }

  const vietQr = normalizedPayment === "bank_transfer" ? buildVietQrInfo(order, shopCfg) : null;
  await notifyNewOrder(order);

  return { order, vietQr };
}
