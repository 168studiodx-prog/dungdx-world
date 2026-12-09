import { ARTIST_CONFIG } from "../../config/artist.js";
import { isAdminAuthorized } from "../../server/lib/admin-auth.js";
import { assertSameOrigin, readJsonBody, sendJson } from "../../server/lib/api-utils.js";
import {
  getReactions,
  listOrders,
  listWaitlist,
  removeWaitlistEntry,
} from "../../server/lib/store.js";

function aggregateCustomers(orders) {
  const byKey = new Map();
  for (const o of orders) {
    const key = String(o.email || o.phoneNormalized || o.phone || "").trim().toLowerCase();
    if (!key) continue;
    const prev = byKey.get(key) || {
      key,
      name: o.customerName || "",
      email: o.email || "",
      phone: o.phone || "",
      address: o.address || "",
      orderCount: 0,
      cancelledCount: 0,
      totalSpentVnd: 0,
      lastOrderAt: o.createdAt || "",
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
    if (new Date(o.createdAt || 0).getTime() > new Date(prev.lastOrderAt || 0).getTime()) {
      prev.lastOrderAt = o.createdAt;
      if (o.customerName) prev.name = o.customerName;
      if (o.address) prev.address = o.address;
    }
    byKey.set(key, prev);
  }
  return Array.from(byKey.values()).sort((a, b) => b.totalSpentVnd - a.totalSpentVnd);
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

export default async function handler(req, res) {
  if (!isAdminAuthorized(req)) {
    return sendJson(res, 401, { ok: false, error: "Mã truy cập Studio Admin không hợp lệ." });
  }

  if (req.method === "GET") {
    const [waitlist, orders, reactions] = await Promise.all([
      listWaitlist(),
      listOrders(),
      getReactions(),
    ]);
    return sendJson(res, 200, {
      ok: true,
      waitlist,
      customers: aggregateCustomers(orders),
      reactions: summarizeReactions(reactions),
    });
  }

  if (req.method === "DELETE") {
    if (!assertSameOrigin(req)) {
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
