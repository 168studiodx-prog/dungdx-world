import dns from "node:dns/promises";
import net from "node:net";
import { getAdminOverrides } from "./store.js";

function formatMoney(amount) {
  return `${new Intl.NumberFormat("vi-VN").format(Number(amount) || 0)} ₫`;
}

export function isPrivateOrReservedIp(rawIp) {
  const ip = String(rawIp || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  const kind = net.isIP(ip);
  if (!kind) return true;

  if (kind === 4) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8
    if (a === 169 && b === 254) return true; // 169.254.0.0/16
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  // IPv6
  if (ip === "::" || ip === "::1") return true;
  if (ip.startsWith("::ffff:")) {
    return isPrivateOrReservedIp(ip.slice(7));
  }
  const firstHextet = parseInt(ip.split(":")[0] || "0", 16);
  if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
  if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((firstHextet & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  return false;
}

export async function validateSafeWebhookUrl(raw) {
  const val = String(raw || "").trim();
  if (!val) return "";
  try {
    const u = new URL(val);
    if (u.protocol !== "https:") return "";
    if (u.username || u.password) return "";
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (
      !host ||
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      /^\d+$/.test(host) ||
      /^0x[0-9a-f]+$/i.test(host)
    ) {
      return "";
    }
    if (net.isIP(host)) {
      return isPrivateOrReservedIp(host) ? "" : u.toString();
    }
    const records = await dns.lookup(host, { all: true });
    if (!Array.isArray(records) || records.length === 0) return "";
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) return "";
    }
    return u.toString();
  } catch {
    return "";
  }
}

export async function postWithTimeout(url, options, timeoutMs = 5000, validateExternal = false) {
  if (validateExternal) {
    const safeUrl = await validateSafeWebhookUrl(url);
    if (!safeUrl) {
      return { ok: false, status: 400, error: "unsafe_webhook_url" };
    }
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      redirect: "manual",
      signal: controller.signal,
    });
    if (res.status >= 300 && res.status < 400) {
      return { ok: false, status: res.status, error: "redirect_blocked" };
    }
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
    const r = await postWithTimeout(
      cfg.zaloWebhookUrl,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: "zalo",
          event: payload?.event || "order.created",
          text,
          content: text,
          ...(payload || {}),
        }),
      },
      5000,
      true
    );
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
  return postWithTimeout(
    cfg.webhookUrl,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content: text,
        text,
        event: payload?.event || "order.created",
        ...(payload || {}),
      }),
    },
    5000,
    true
  );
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
