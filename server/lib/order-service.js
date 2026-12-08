import crypto from "node:crypto";
import { ARTIST_CONFIG } from "../../config/artist.js";
import { isValidEmail } from "./api-utils.js";
import { notifyNewOrder } from "./notify.js";
import { saveOrder } from "./store.js";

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

export function getProduct(productId) {
  return ARTIST_CONFIG.shop.items.find((item) => item.id === productId) || null;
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

export function calculatePricing(rawItems, shippingMethod = "standard", promoCode = "") {
  const items = [];
  let subtotalVnd = 0;
  let totalQuantity = 0;

  for (const entry of Array.isArray(rawItems) ? rawItems : []) {
    const product = getProduct(entry.productId);
    if (!product || product.inStock === false) continue;
    const qty = Math.max(1, Math.min(20, Number(entry.quantity) || 1));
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

  const shipCfg = ARTIST_CONFIG.shop.shipping || {
    standardFeeVnd: 30000,
    expressFeeVnd: 50000,
    freeThresholdVnd: 1000000,
  };

  const normalizedMethod = shippingMethod === "express" ? "express" : "standard";
  let shippingFeeVnd =
    items.length === 0
      ? 0
      : normalizedMethod === "express"
      ? shipCfg.expressFeeVnd
      : shipCfg.standardFeeVnd;

  if (
    items.length > 0 &&
    normalizedMethod === "standard" &&
    subtotalVnd >= shipCfg.freeThresholdVnd
  ) {
    shippingFeeVnd = 0;
  }

  const code = String(promoCode || "").trim().toUpperCase();
  const promoDef = code ? ARTIST_CONFIG.shop.promoCodes?.[code] : null;
  let discountVnd = 0;
  let appliedPromo = null;

  if (promoDef && items.length > 0) {
    if (promoDef.type === "percent") {
      discountVnd = Math.round((subtotalVnd * promoDef.value) / 100);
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

export function buildVietQrInfo(order) {
  const pay = ARTIST_CONFIG.shop.payment || {};
  const bankId = pay.bankId || "MB";
  const accountNo = pay.accountNo || "0168168168";
  const accountName = pay.accountName || "168 STUDIO DUNG DX";
  const bankName = pay.bankName || "MB Bank";
  const transferMemo = `${order.orderId} ${normalizePhone(order.phone)}`.trim();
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
  const rand = crypto.randomBytes(2).toString("hex").toUpperCase();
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
  const pricing = calculatePricing(rawItems, shippingMethod, promoCode);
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
  const vietQr = normalizedPayment === "bank_transfer" ? buildVietQrInfo(order) : null;
  await notifyNewOrder(order);

  return { order, vietQr };
}
