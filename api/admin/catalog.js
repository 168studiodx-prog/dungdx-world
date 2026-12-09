import { isAdminAuthorized } from "../../server/lib/admin-auth.js";
import { assertSameOrigin, readJsonBody, sendJson } from "../../server/lib/api-utils.js";
import { getEffectiveShopConfig } from "../../server/lib/order-service.js";
import { getAdminOverrides, listOrders, saveAdminOverrides } from "../../server/lib/store.js";

function buildPromoUsage(orders) {
  const usage = {};
  for (const o of orders) {
    if (o.status === "cancelled" || !o.promoCode) continue;
    const code = String(o.promoCode).toUpperCase();
    usage[code] = (usage[code] || 0) + 1;
  }
  return usage;
}

export default async function handler(req, res) {
  if (!isAdminAuthorized(req)) {
    return sendJson(res, 401, { ok: false, error: "Mã truy cập Studio Admin không hợp lệ." });
  }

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
    if (!assertSameOrigin(req)) {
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
