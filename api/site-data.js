import { sendJson } from "../server/lib/api-utils.js";
import { getEffectiveSiteData } from "../server/lib/order-service.js";

// M13: short CDN/browser cache — site-data is public catalog content
// (promo codes are stripped server-side, H1).
const CACHE_HEADERS = {
  "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
};

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return sendJson(res, 405, { ok: false, error: "Method not allowed" });
  }
  const siteData = await getEffectiveSiteData();
  const section = req.query?.section;
  if (section && Object.prototype.hasOwnProperty.call(siteData, section)) {
    return sendJson(res, 200, { ok: true, section, data: siteData[section] }, CACHE_HEADERS);
  }
  return sendJson(res, 200, { ok: true, data: siteData }, CACHE_HEADERS);
}
