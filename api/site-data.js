import { sendJson } from "../server/lib/api-utils.js";
import { getEffectiveSiteData } from "../server/lib/order-service.js";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return sendJson(res, 405, { ok: false, error: "Method not allowed" });
  }
  const siteData = await getEffectiveSiteData();
  const section = req.query?.section;
  if (section && Object.prototype.hasOwnProperty.call(siteData, section)) {
    return sendJson(res, 200, { ok: true, section, data: siteData[section] });
  }
  return sendJson(res, 200, { ok: true, data: siteData });
}
