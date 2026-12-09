import { ARTIST_CONFIG } from "../../config/artist.js";
import { isAdminAuthorized } from "../../server/lib/admin-auth.js";
import { assertSameOrigin, readJsonBody, sendJson } from "../../server/lib/api-utils.js";
import { getEffectiveShopConfig } from "../../server/lib/order-service.js";
import {
  getAdminOverrides,
  getStorageMode,
  saveAdminOverrides,
} from "../../server/lib/store.js";

function getDiagnostics() {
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
    webhookConfigured: Boolean(process.env.ORDER_WEBHOOK_URL),
    resendConfigured: Boolean(process.env.RESEND_API_KEY && process.env.ORDER_NOTIFY_EMAIL),
    sessionSecretConfigured: Boolean(process.env.SESSION_SECRET),
    adminTokenConfigured: Boolean(process.env.ADMIN_TOKEN),
  };
}

export default async function handler(req, res) {
  if (!isAdminAuthorized(req)) {
    return sendJson(res, 401, { ok: false, error: "Mã truy cập Studio Admin không hợp lệ." });
  }

  if (req.method === "GET") {
    const [overrides, shopCfg] = await Promise.all([
      getAdminOverrides(),
      getEffectiveShopConfig(),
    ]);
    const notifications = Array.isArray(overrides.notifications)
      ? overrides.notifications
      : ARTIST_CONFIG.notifications || [];

    return sendJson(res, 200, {
      ok: true,
      notifications,
      shipping: shopCfg.shipping,
      payment: shopCfg.payment,
      diagnostics: getDiagnostics(),
    });
  }

  if (req.method === "PATCH") {
    if (!assertSameOrigin(req)) {
      return sendJson(res, 403, { ok: false, error: "Forbidden origin." });
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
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
      if (Array.isArray(body.notifications)) {
        next.notifications = body.notifications
          .slice(0, 20)
          .map((n, idx) => ({
            id: String(n.id || `notif-${Date.now()}-${idx}`).trim().slice(0, 60),
            date: String(n.date || new Date().toISOString().slice(0, 10)).slice(0, 20),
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

    const shopCfg = await getEffectiveShopConfig();
    return sendJson(res, 200, {
      ok: true,
      notifications: updated.notifications || ARTIST_CONFIG.notifications || [],
      shipping: shopCfg.shipping,
      payment: shopCfg.payment,
    });
  }

  if (req.method === "POST") {
    if (!assertSameOrigin(req)) {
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
      const resTg = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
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

    return sendJson(res, 400, { ok: false, error: "Hành động không hợp lệ." });
  }

  return sendJson(res, 405, { ok: false, error: "Method not allowed" });
}
