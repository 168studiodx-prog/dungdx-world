export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function sanitizeUrl(raw, fallback = "#") {
  const val = String(raw ?? "").trim();
  if (!val) return fallback;
  if (/^\/(?![\\/])/.test(val)) return val;
  try {
    const u = new URL(val);
    if (u.protocol === "https:" || u.protocol === "http:") {
      return u.toString();
    }
  } catch {}
  return fallback;
}

export function formatVnd(amount) {
  return `${new Intl.NumberFormat("vi-VN").format(Number(amount) || 0)} ₫`;
}

export function loc(val, lang = "vi") {
  if (!val) return "";
  if (typeof val === "string") return val;
  return val[lang] || val.vi || val.en || "";
}

async function requestJson(url, options = {}) {
  const res = await fetch(url, {
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  getSiteData: () => requestJson("/api/site-data", { method: "GET" }),
  getSession: () => requestJson("/api/auth", { method: "GET" }),
  postAuth: (payload) =>
    requestJson("/api/auth", { method: "POST", body: JSON.stringify(payload) }),
  getCart: () => requestJson("/api/cart", { method: "GET" }),
  postCart: (payload) =>
    requestJson("/api/cart", { method: "POST", body: JSON.stringify(payload) }),
  createOrder: (payload) =>
    requestJson("/api/orders", { method: "POST", body: JSON.stringify(payload) }),
  getMyOrders: () => requestJson("/api/orders", { method: "GET" }),
  confirmTransfer: (orderId, contact) =>
    requestJson("/api/orders", {
      method: "PATCH",
      body: JSON.stringify({ action: "confirm_transfer", orderId, contact }),
    }),
  getTerms: (slug, lang = "vi") =>
    requestJson(
      `/api/terms?slug=${encodeURIComponent(slug)}&lang=${encodeURIComponent(lang === "en" ? "en" : "vi")}`,
      { method: "GET" }
    ),
  adminLogout: () =>
    requestJson("/api/admin/orders", {
      method: "POST",
      body: JSON.stringify({ action: "logout" }),
    }),
  adminGetOrders: () => requestJson("/api/admin/orders", { method: "GET" }),
  adminUpdateOrder: (payload) =>
    requestJson("/api/admin/orders", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  adminGetCatalog: () => requestJson("/api/admin/orders?resource=catalog", { method: "GET" }),
  adminUpdateCatalog: (payload) =>
    requestJson("/api/admin/orders?resource=catalog", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  adminGetAudience: () => requestJson("/api/admin/orders?resource=audience", { method: "GET" }),
  adminUpdateUser: (payload) =>
    requestJson("/api/admin/orders?resource=audience", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  adminGetSettings: () => requestJson("/api/admin/orders?resource=settings", { method: "GET" }),
  adminUpdateSettings: (payload) =>
    requestJson("/api/admin/orders?resource=settings", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  adminTestTelegram: () =>
    requestJson("/api/admin/orders?resource=settings", {
      method: "POST",
      body: JSON.stringify({ action: "test_telegram" }),
    }),
  adminTestZalo: () =>
    requestJson("/api/admin/orders?resource=settings", {
      method: "POST",
      body: JSON.stringify({ action: "test_zalo" }),
    }),
  adminTestWebhook: () =>
    requestJson("/api/admin/orders?resource=settings", {
      method: "POST",
      body: JSON.stringify({ action: "test_webhook" }),
    }),
};
