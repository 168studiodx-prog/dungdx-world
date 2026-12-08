function formatMoney(amount) {
  return `${new Intl.NumberFormat("vi-VN").format(Number(amount) || 0)} ₫`;
}

async function postWithTimeout(url, options, timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function buildOrderMessage(order) {
  const lines = [
    `NEW ORDER — ${order.orderId}`,
    `Khách hàng: ${order.customerName}`,
    `SĐT: ${order.phone} | Email: ${order.email}`,
    `Địa chỉ: ${order.address}${order.province ? `, ${order.province}` : ""}`,
    `Thanh toán: ${order.paymentMethod === "bank_transfer" ? "Chuyển khoản VietQR" : "COD"}`,
    `Vận chuyển: ${order.shippingMethod === "express" ? "Hỏa tốc" : "Tiêu chuẩn"}`,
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

export async function notifyNewOrder(order) {
  const sent = [];
  const tasks = [];
  const text = buildOrderMessage(order);

  const tgToken = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const tgChat = (process.env.TELEGRAM_CHAT_ID || "").trim();
  if (tgToken && tgChat) {
    tasks.push(
      postWithTimeout(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: tgChat,
          text,
        }),
      }).then((ok) => {
        if (ok) sent.push("telegram");
      })
    );
  }

  const webhookUrl = (process.env.ORDER_WEBHOOK_URL || "").trim();
  if (webhookUrl) {
    tasks.push(
      postWithTimeout(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: text,
          event: "order.created",
          order,
        }),
      }).then((ok) => {
        if (ok) sent.push("webhook");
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
      }).then((ok) => {
        if (ok) sent.push("email");
      })
    );
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }

  return { sent };
}
