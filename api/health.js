import { sendJson } from "../server/lib/api-utils.js";

export default function handler(req, res) {
  if (req.method !== "GET") {
    return sendJson(res, 405, { ok: false, error: "Method not allowed" });
  }
  return sendJson(res, 200, {
    ok: true,
    service: "dungdx-world",
    status: "healthy",
    timestamp: new Date().toISOString(),
  });
}
