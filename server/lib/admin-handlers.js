import { ARTIST_CONFIG } from "../../config/artist.js";
import { assertAdminOrigin, DEFAULT_ADMIN_EMAIL, isUserAdmin } from "./admin-auth.js";
import { readJsonBody, sendJson } from "./api-utils.js";
import {
  getEffectiveNotifyConfig,
  postWithTimeout,
  sendOrderWebhook,
  sendZaloMessage,
  validateSafeWebhookUrl,
} from "./notify.js";
import { getEffectiveShopConfig } from "./order-service.js";
import {
  getAdminOverrides,
  getStorageMode,
  listOrders,
  listUserProfiles,
  resetStore,
  saveAdminOverrides,
  saveUserProfile,
} from "./store.js";

function buildPromoUsage(orders) {
  const usage = {};
  for (const o of orders) {
    if (o.status === "cancelled" || !o.promoCode) continue;
    const code = String(o.promoCode).toUpperCase();
    usage[code] = (usage[code] || 0) + 1;
  }
  return usage;
}

export async function handleAdminCatalog(req, res) {
  if (req.method === "GET") {
    const [shopCfg, orders, overrides] = await Promise.all([
      getEffectiveShopConfig(),
      listOrders(),
      getAdminOverrides(),
    ]);
    return sendJson(res, 200, {
      ok: true,
      items: shopCfg.items || [],
      promoCodes: shopCfg.promoCodes || {},
      promoUsage: buildPromoUsage(orders),
      shipping: shopCfg.shipping,
      payment: shopCfg.payment,
      updatedAt: overrides.updatedAt,
    });
  }

  if (req.method === "PATCH") {
    if (!assertAdminOrigin(req)) {
      return sendJson(res, 403, { ok: false, error: "Forbidden origin." });
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }

    if (body.kind === "product") {
      const productId = String(body.productId || "").trim();
      if (!productId) {
        return sendJson(res, 400, { ok: false, error: "Thiếu mã sản phẩm." });
      }
      await saveAdminOverrides((cur) => {
        const products = { ...(cur.products || {}) };
        const entry = { ...(products[productId] || {}) };
        if (typeof body.inStock === "boolean") entry.inStock = body.inStock;
        if (typeof body.comingSoon === "boolean") entry.comingSoon = body.comingSoon;
        if (body.priceVnd !== undefined && body.priceVnd !== null && body.priceVnd !== "") {
          const price = Math.round(Number(body.priceVnd));
          if (Number.isFinite(price) && price >= 0) entry.priceVnd = price;
        }
        if (body.stock === "" || body.stock === null) {
          delete entry.stock;
        } else if (body.stock !== undefined) {
          const stk = Math.max(0, Math.trunc(Number(body.stock) || 0));
          entry.stock = stk;
          if (stk <= 0) entry.inStock = false;
        }
        products[productId] = entry;
        return { ...cur, products };
      });
    } else if (body.kind === "promo") {
      const code = String(body.code || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
      if (!code || code.length < 2) {
        return sendJson(res, 400, { ok: false, error: "Mã giảm giá phải từ 2 ký tự (A-Z, 0-9)." });
      }
      await saveAdminOverrides((cur) => {
        const promoCodes = { ...(cur.promoCodes || {}) };
        if (body.deleted) {
          promoCodes[code] = { deleted: true };
        } else {
          const type = ["percent", "fixed", "freeship"].includes(body.type)
            ? body.type
            : "percent";
          const value = Math.max(0, Math.round(Number(body.value) || 0));
          const minSubtotalVnd = Math.max(0, Math.round(Number(body.minSubtotalVnd) || 0));
          const maxUses = Math.max(0, Math.trunc(Number(body.maxUses) || 0));
          const expiresAt = String(body.expiresAt || "").trim().slice(0, 10);
          const enabled = body.enabled !== false;
          const labelVi =
            String(body.label || "").trim() ||
            (type === "freeship"
              ? "Miễn phí vận chuyển"
              : type === "fixed"
              ? `Giảm ${value.toLocaleString("vi-VN")} ₫`
              : `Giảm ${value}% đơn hàng`);
          promoCodes[code] = {
            code,
            type,
            value: type === "percent" ? Math.min(90, value) : value,
            minSubtotalVnd,
            maxUses,
            expiresAt,
            enabled,
            label: { vi: labelVi, en: labelVi },
          };
        }
        return { ...cur, promoCodes };
      });
    } else {
      return sendJson(res, 400, { ok: false, error: "Loại cập nhật không hợp lệ." });
    }

    const [shopCfg, orders] = await Promise.all([getEffectiveShopConfig(), listOrders()]);
    return sendJson(res, 200, {
      ok: true,
      items: shopCfg.items || [],
      promoCodes: shopCfg.promoCodes || {},
      promoUsage: buildPromoUsage(orders),
    });
  }

  return sendJson(res, 405, { ok: false, error: "Method not allowed" });
}

function aggregateUsers(orders, profiles) {
  const byKey = new Map();

  for (const prof of profiles || []) {
    const email = String(prof.email || "").trim().toLowerCase();
    if (!email) continue;
    byKey.set(email, {
      key: email,
      email,
      name: prof.displayName || "",
      phone: prof.phone || "",
      address: prof.address || "",
      province: prof.province || "",
      hasProfile: true,
      role: isUserAdmin(email, prof) ? "admin" : "user",
      isDefaultAdmin: email === DEFAULT_ADMIN_EMAIL,
      status: prof.status === "blocked" ? "blocked" : "active",
      adminNote: prof.adminNote || "",
      orderCount: 0,
      cancelledCount: 0,
      totalSpentVnd: 0,
      lastOrderAt: "",
      updatedAt: prof.updatedAt || "",
      orders: [],
    });
  }

  for (const o of orders || []) {
    const email = String(o.userEmail || o.email || "").trim().toLowerCase();
    const key = email || String(o.phoneNormalized || o.phone || "").trim();
    if (!key) continue;

    const prev = byKey.get(key) || {
      key,
      email: email || "",
      name: o.customerName || "",
      phone: o.phone || "",
      address: o.address || "",
      province: o.province || "",
      hasProfile: false,
      role: isUserAdmin(email, null) ? "admin" : "user",
      isDefaultAdmin: email === DEFAULT_ADMIN_EMAIL,
      status: "active",
      adminNote: "",
      orderCount: 0,
      cancelledCount: 0,
      totalSpentVnd: 0,
      lastOrderAt: "",
      updatedAt: o.createdAt || "",
      orders: [],
    };

    prev.orderCount += 1;
    if (o.status === "cancelled") {
      prev.cancelledCount += 1;
    } else {
      prev.totalSpentVnd += Number(o.totalVnd) || 0;
    }
    if (!prev.name && o.customerName) prev.name = o.customerName;
    if (!prev.phone && o.phone) prev.phone = o.phone;
    if (!prev.address && o.address) prev.address = o.address;
    if (!prev.lastOrderAt || new Date(o.createdAt || 0) > new Date(prev.lastOrderAt || 0)) {
      prev.lastOrderAt = o.createdAt;
    }
    prev.orders.push({
      orderId: o.orderId,
      createdAt: o.createdAt,
      status: o.status,
      paymentStatus: o.paymentStatus,
      totalVnd: o.totalVnd,
    });
    byKey.set(key, prev);
  }

  return Array.from(byKey.values()).sort((a, b) => {
    if (b.totalSpentVnd !== a.totalSpentVnd) return b.totalSpentVnd - a.totalSpentVnd;
    return new Date(b.updatedAt || b.lastOrderAt || 0) - new Date(a.updatedAt || a.lastOrderAt || 0);
  });
}

function summarizeReactions(rawReactions) {
  const releaseMap = new Map();
  for (const r of ARTIST_CONFIG.releases || []) {
    releaseMap.set(r.id, r);
  }
  const rows = [];
  for (const [contentId, counts] of Object.entries(rawReactions || {})) {
    const total = Object.values(counts || {}).reduce((sum, n) => sum + (Number(n) || 0), 0);
    if (total <= 0) continue;
    const rel = releaseMap.get(contentId);
    rows.push({
      contentId,
      title: rel?.title || contentId,
      year: rel?.year || "",
      counts,
      total,
    });
  }
  return rows.sort((a, b) => b.total - a.total);
}

export async function handleAdminAudience(req, res) {
  if (req.method === "GET") {
    const [orders, profiles] = await Promise.all([
      listOrders(),
      listUserProfiles(),
    ]);
    const users = aggregateUsers(orders, profiles);
    return sendJson(res, 200, {
      ok: true,
      waitlist: [],
      users,
      customers: users,
      reactions: [],
    });
  }

  if (req.method === "PATCH") {
    if (!assertAdminOrigin(req)) {
      return sendJson(res, 403, { ok: false, error: "Forbidden origin." });
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
    const email = String(body.email || "").trim().toLowerCase();
    if (!email || !email.includes("@")) {
      return sendJson(res, 400, { ok: false, error: "Cần email hợp lệ để lưu hồ sơ người dùng." });
    }
    await saveUserProfile(email, {
      displayName: body.displayName ?? body.name,
      phone: body.phone,
      address: body.address,
      role: body.role === "admin" || body.role === "user" ? body.role : undefined,
      status: body.status,
      adminNote: body.adminNote,
    });
    const [orders, profiles] = await Promise.all([listOrders(), listUserProfiles()]);
    const users = aggregateUsers(orders, profiles);
    return sendJson(res, 200, { ok: true, users });
  }

  if (req.method === "DELETE") {
    if (!assertAdminOrigin(req)) {
      return sendJson(res, 403, { ok: false, error: "Forbidden origin." });
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
    const email = String(body.email || "").trim().toLowerCase();
    const topic = String(body.topic || "general").trim();
    if (!email) {
      return sendJson(res, 400, { ok: false, error: "Thiếu email cần xoá." });
    }
    await removeWaitlistEntry(email, topic);
    const waitlist = await listWaitlist();
    return sendJson(res, 200, { ok: true, waitlist });
  }

  return sendJson(res, 405, { ok: false, error: "Method not allowed" });
}

function sanitizeWebhookUrl(raw) {
  const val = String(raw || "").trim();
  if (!val) return "";
  try {
    const u = new URL(val);
    if (u.protocol !== "https:") return "";
    if (u.username || u.password) return "";
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!host) return "";
    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host === "0.0.0.0" ||
      host === "::" ||
      host === "::1" ||
      host.startsWith("fe80:") ||
      host.startsWith("fc") ||
      host.startsWith("fd") ||
      host.startsWith("::ffff:") ||
      host.startsWith("127.") ||
      host.startsWith("169.254.") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host) ||
      /^\d+$/.test(host) ||
      /^0x[0-9a-f]+$/i.test(host)
    ) {
      return "";
    }
    return u.toString();
  } catch {
    return "";
  }
}

async function getDiagnostics() {
  const notifyCfg = await getEffectiveNotifyConfig();
  return {
    storageMode: getStorageMode(),
    kvConfigured: Boolean(
      (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL) &&
        (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN)
    ),
    googleOAuthConfigured: Boolean(
      process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    ),
    telegramConfigured: Boolean(
      process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID
    ),
    zaloConfigured: Boolean(
      notifyCfg.zaloWebhookUrl || (notifyCfg.zaloOaAccessToken && notifyCfg.zaloUserId)
    ),
    webhookConfigured: Boolean(notifyCfg.webhookUrl),
    resendConfigured: Boolean(process.env.RESEND_API_KEY && process.env.ORDER_NOTIFY_EMAIL),
    sessionSecretConfigured: Boolean(process.env.SESSION_SECRET),
    defaultAdminEmail: DEFAULT_ADMIN_EMAIL,
  };
}

function publicNotifySummary(cfg) {
  return {
    hasWebhookUrl: Boolean(cfg.webhookUrl),
    hasZaloWebhookUrl: Boolean(cfg.zaloWebhookUrl),
    zaloUserId: cfg.zaloUserId || "",
    hasZaloToken: Boolean(cfg.zaloOaAccessToken),
  };
}

export async function handleAdminSettings(req, res) {
  if (req.method === "GET") {
    const [overrides, shopCfg, notifyCfg, diagnostics] = await Promise.all([
      getAdminOverrides(),
      getEffectiveShopConfig(),
      getEffectiveNotifyConfig(),
      getDiagnostics(),
    ]);
    const notifications = Array.isArray(overrides.notifications)
      ? overrides.notifications
      : ARTIST_CONFIG.notifications || [];

    return sendJson(res, 200, {
      ok: true,
      notifications,
      shipping: shopCfg.shipping,
      payment: shopCfg.payment,
      notify: publicNotifySummary(notifyCfg),
      diagnostics,
    });
  }

  if (req.method === "PATCH") {
    if (!assertAdminOrigin(req)) {
      return sendJson(res, 403, { ok: false, error: "Forbidden origin." });
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }

    let safeWebhookUrl = null;
    let safeZaloWebhookUrl = null;
    if (body.notify && typeof body.notify === "object") {
      if (typeof body.notify.webhookUrl === "string" && body.notify.webhookUrl.trim()) {
        safeWebhookUrl = await validateSafeWebhookUrl(body.notify.webhookUrl);
        if (!safeWebhookUrl) {
          return sendJson(res, 400, {
            ok: false,
            error: "Order Webhook URL phải là URL https công khai hợp lệ.",
          });
        }
      }
      if (typeof body.notify.zaloWebhookUrl === "string" && body.notify.zaloWebhookUrl.trim()) {
        safeZaloWebhookUrl = await validateSafeWebhookUrl(body.notify.zaloWebhookUrl);
        if (!safeZaloWebhookUrl) {
          return sendJson(res, 400, {
            ok: false,
            error: "Zalo Webhook URL phải là URL https công khai hợp lệ.",
          });
        }
      }
    }

    const updated = await saveAdminOverrides((cur) => {
      const next = { ...cur };
      if (body.shipping && typeof body.shipping === "object") {
        next.shipping = {
          standardFeeVnd: Math.max(0, Math.round(Number(body.shipping.standardFeeVnd) || 0)),
          freeThresholdVnd: Math.max(
            0,
            Math.round(Number(body.shipping.freeThresholdVnd) || 0)
          ),
        };
      }
      if (body.payment && typeof body.payment === "object") {
        next.payment = {
          bankId: String(body.payment.bankId || "").trim().slice(0, 32),
          bankName: String(body.payment.bankName || "").trim().slice(0, 64),
          accountNo: String(body.payment.accountNo || "").trim().slice(0, 40),
          accountName: String(body.payment.accountName || "").trim().slice(0, 80),
        };
      }
      if (body.notify && typeof body.notify === "object") {
        const prevNotify = cur.notify && typeof cur.notify === "object" ? cur.notify : {};
        const nextNotify = {
          webhookUrl:
            body.notify.clearWebhookUrl
              ? ""
              : safeWebhookUrl !== null
              ? safeWebhookUrl
              : prevNotify.webhookUrl || "",
          zaloWebhookUrl:
            body.notify.clearZaloWebhookUrl
              ? ""
              : safeZaloWebhookUrl !== null
              ? safeZaloWebhookUrl
              : prevNotify.zaloWebhookUrl || "",
          zaloUserId:
            body.notify.zaloUserId !== undefined
              ? String(body.notify.zaloUserId || "").trim().slice(0, 80)
              : prevNotify.zaloUserId || "",
          zaloOaAccessToken: prevNotify.zaloOaAccessToken || "",
        };
        if (typeof body.notify.zaloOaAccessToken === "string" && body.notify.zaloOaAccessToken.trim()) {
          nextNotify.zaloOaAccessToken = body.notify.zaloOaAccessToken.trim().slice(0, 512);
        }
        if (body.notify.clearZaloToken) {
          nextNotify.zaloOaAccessToken = "";
        }
        next.notify = nextNotify;
      }
      if (Array.isArray(body.notifications)) {
        next.notifications = body.notifications
          .slice(0, 20)
          .map((n, idx) => ({
            id: String(n.id || `notif-${Date.now()}-${idx}`).trim().slice(0, 60),
            date: String(n.date || new Date().toISOString().slice(0, 10)).slice(0, 20),
            category: {
              vi: String(n.category?.vi ?? n.category ?? "Studio").trim().slice(0, 40),
              en: String(n.category?.en ?? n.category ?? "Studio").trim().slice(0, 40),
            },
            title: {
              vi: String(n.title?.vi ?? n.title ?? "").trim().slice(0, 160),
              en: String(n.title?.en ?? n.title ?? "").trim().slice(0, 160),
            },
            body: {
              vi: String(n.body?.vi ?? n.body ?? "").trim().slice(0, 400),
              en: String(n.body?.en ?? n.body ?? "").trim().slice(0, 400),
            },
            href: String(n.href || "/").trim().slice(0, 120),
            active: n.active !== false,
          }))
          .filter((n) => n.title.vi || n.body.vi);
      }
      return next;
    });

    const [shopCfg, notifyCfg, diagnostics] = await Promise.all([
      getEffectiveShopConfig(),
      getEffectiveNotifyConfig(),
      getDiagnostics(),
    ]);
    return sendJson(res, 200, {
      ok: true,
      notifications: updated.notifications || ARTIST_CONFIG.notifications || [],
      shipping: shopCfg.shipping,
      payment: shopCfg.payment,
      notify: publicNotifySummary(notifyCfg),
      diagnostics,
    });
  }

  if (req.method === "POST") {
    if (!assertAdminOrigin(req)) {
      return sendJson(res, 403, { ok: false, error: "Forbidden origin." });
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }

    if (body.action === "test_telegram") {
      const botToken = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
      const chatId = (process.env.TELEGRAM_CHAT_ID || "").trim();
      if (!botToken || !chatId) {
        return sendJson(res, 400, {
          ok: false,
          error: "Chưa cấu hình TELEGRAM_BOT_TOKEN hoặc TELEGRAM_CHAT_ID.",
        });
      }
      const resTg = await postWithTimeout(`https://api.telegram.com/bot${botToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: `🔔 [168 STUDIO ADMIN] Kiểm tra kết nối thông báo đơn hàng thành công (${new Date().toLocaleString("vi-VN")}).`,
        }),
      });
      if (!resTg.ok) {
        return sendJson(res, 502, {
          ok: false,
          error: `Telegram trả về lỗi HTTP ${resTg.status}.`,
        });
      }
      return sendJson(res, 200, { ok: true, message: "Đã gửi tin nhắn kiểm tra tới Telegram." });
    }

    if (body.action === "test_zalo") {
      const text = `🔔 [168 STUDIO ADMIN] Kiểm tra kết nối Zalo nhận đơn thành công (${new Date().toLocaleString("vi-VN")}).`;
      const results = await sendZaloMessage(text, { event: "admin.test" });
      if (results.length === 0) {
        return sendJson(res, 400, {
          ok: false,
          error: "Chưa cấu hình Zalo Webhook hoặc Zalo OA Token + User ID.",
        });
      }
      const ok = results.some((r) => r.ok);
      if (!ok) {
        return sendJson(res, 502, {
          ok: false,
          error: `Gửi Zalo thất bại (HTTP ${results.map((r) => r.status).join(", ")}).`,
        });
      }
      return sendJson(res, 200, { ok: true, message: "Đã gửi tin nhắn kiểm tra tới Zalo." });
    }

    if (body.action === "test_webhook") {
      const text = `🔔 [168 STUDIO ADMIN] Kiểm tra Order Webhook thành công (${new Date().toLocaleString("vi-VN")}).`;
      const r = await sendOrderWebhook(text, { event: "admin.test" });
      if (r.error === "not_configured") {
        return sendJson(res, 400, {
          ok: false,
          error: "Chưa cấu hình Order Webhook URL.",
        });
      }
      if (!r.ok) {
        return sendJson(res, 502, {
          ok: false,
          error: `Order Webhook trả về lỗi HTTP ${r.status}.`,
        });
      }
      return sendJson(res, 200, { ok: true, message: "Đã gửi dữ liệu kiểm tra tới Order Webhook." });
    }

    if (body.action === "reset_store") {
      if (body.confirm !== "RESET_ALL_DATA") {
        return sendJson(res, 400, { ok: false, error: "Thiếu xác nhận reset dữ liệu." });
      }
      const result = await resetStore();
      return sendJson(res, 200, { ok: true, ...result });
    }

    return sendJson(res, 400, { ok: false, error: "Hành động không hợp lệ." });
  }

  return sendJson(res, 405, { ok: false, error: "Method not allowed" });
}
