import { getAdminOverrides } from "./store.js";

function formatMoney(amount) {
  return `${new Intl.NumberFormat("vi-VN").format(Number(amount) || 0)} ₫`;
}

async function postWithTimeout(url, options, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    return { ok: res.ok, status: res.status };
  } catch (err) {
    return { ok: false, status: 0, error: err?.message || "network_error" };
  } finally {
    clearTimeout(timer);
  }
}

export function buildOrderMessage(order) {
  const lines = [
    `NEW ORDER — ${order.orderId}`,
    `Khách hàng: ${order.customerName}`,
    `SĐT: ${order.phone} | Email: ${order.email}`,
    `Địa chỉ: ${order.address}${order.province ? `, ${order.province}` : ""}`,
    `Thanh toán: ${order.paymentMethod === "bank_transfer" ? "Chuyển khoản VietQR" : "COD"}`,
    `Sản phẩm:`,
    ...(order.items || []).map((item) => {
      const variant = [
        item.colorLabel?.vi || item.colorLabel?.en || item.color || "",
        item.size || "",
      ]
        .filter(Boolean)
        .join(" · ");
      return `  - ${item.name?.vi || item.name?.en || item.productId}${
        variant ? ` (${variant})` : ""
      } x${item.quantity} = ${formatMoney(item.lineTotalVnd)}`;
    }),
    `Tổng cộng: ${formatMoney(order.totalVnd)}`,
  ];
  if (order.note) {
    lines.push(`Ghi chú: ${order.note}`);
  }
  return lines.join("\n");
}

export async function getEffectiveNotifyConfig() {
  const overrides = await getAdminOverrides().catch(() => ({}));
  const ov = overrides?.notify && typeof overrides.notify === "object" ? overrides.notify : {};

  return {
    webhookUrl: String(ov.webhookUrl || process.env.ORDER_WEBHOOK_URL || "").trim(),
    zaloWebhookUrl: String(ov.zaloWebhookUrl || process.env.ZALO_WEBHOOK_URL || "").trim(),
    zaloOaAccessToken: String(
      ov.zaloOaAccessToken || process.env.ZALO_OA_ACCESS_TOKEN || ""
    ).trim(),
    zaloUserId: String(ov.zaloUserId || process.env.ZALO_USER_ID || "").trim(),
  };
}

export async function sendZaloMessage(text, payload = null, cfgOverride = null) {
  const cfg = cfgOverride || (await getEffectiveNotifyConfig());
  const results = [];

  if (cfg.zaloWebhookUrl) {
    const r = await postWithTimeout(cfg.zaloWebhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        channel: "zalo",
        event: payload?.event || "order.created",
        text,
        content: text,
        ...(payload || {}),
      }),
    });
    results.push({ via: "zalo_webhook", ...r });
  }

  if (cfg.zaloOaAccessToken && cfg.zaloUserId) {
    const r = await postWithTimeout("https://openapi.zalo.me/v3.0/oa/message/cs", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        access_token: cfg.zaloOaAccessToken,
      },
      body: JSON.stringify({
        recipient: { user_id: cfg.zaloUserId },
        message: { text: String(text).slice(0, 1900) },
      }),
    });
    results.push({ via: "zalo_oa", ...r });
  }

  return results;
}

export async function sendOrderWebhook(text, payload = null, cfgOverride = null) {
  const cfg = cfgOverride || (await getEffectiveNotifyConfig());
  if (!cfg.webhookUrl) return { ok: false, status: 0, error: "not_configured" };
  return postWithTimeout(cfg.webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      content: text,
      text,
      event: payload?.event || "order.created",
      ...(payload || {}),
    }),
  });
}

export async function notifyNewOrder(order) {
  const sent = [];
  const tasks = [];
  const text = buildOrderMessage(order);
  const cfg = await getEffectiveNotifyConfig();

  const tgToken = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const tgChat = (process.env.TELEGRAM_CHAT_ID || "").trim();
  if (tgToken && tgChat) {
    tasks.push(
      postWithTimeout(`https://api.telegram.com/bot${tgToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: tgChat,
          text,
        }),
      }).then((r) => {
        if (r.ok) sent.push("telegram");
      })
    );
  }

  if (cfg.webhookUrl) {
    tasks.push(
      sendOrderWebhook(text, { event: "order.created", order }, cfg).then((r) => {
        if (r.ok) sent.push("webhook");
      })
    );
  }

  if (cfg.zaloWebhookUrl || (cfg.zaloOaAccessToken && cfg.zaloUserId)) {
    tasks.push(
      sendZaloMessage(text, { event: "order.created", order }, cfg).then((list) => {
        for (const r of list) {
          if (r.ok) sent.push(r.via);
        }
      })
    );
  }

  const resendKey = (process.env.RESEND_API_KEY || "").trim();
  const notifyEmail = (process.env.ORDER_NOTIFY_EMAIL || "").trim();
  const fromEmail = (process.env.RESEND_FROM_EMAIL || "orders@dungdx.world").trim();
  if (resendKey && notifyEmail) {
    tasks.push(
      postWithTimeout("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [notifyEmail],
          subject: `[168 Studio] Đơn hàng mới ${order.orderId} — ${formatMoney(order.totalVnd)}`,
          text,
        }),
      }).then((r) => {
        if (r.ok) sent.push("email");
      })
    );
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }

  return { sent };
}
