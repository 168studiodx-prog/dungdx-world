import { ARTIST_CONFIG } from "../config/artist.js";
import { sendJson } from "../server/lib/api-utils.js";

export default function handler(req, res) {
  if (req.method !== "GET") {
    return sendJson(res, 405, { ok: false, error: "Method not allowed" });
  }
  const section = req.query?.section;
  if (section && Object.prototype.hasOwnProperty.call(ARTIST_CONFIG, section)) {
    return sendJson(res, 200, { ok: true, section, data: ARTIST_CONFIG[section] });
  }
  return sendJson(res, 200, { ok: true, data: ARTIST_CONFIG });
}
