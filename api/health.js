import { sendJson } from "../lib/api-utils.js";

export default function handler(req, res) {
  if (req.method !== "GET") {
    return sendJson(res, 405, { ok: false, error: "Method not allowed" });
  }
  return sendJson(res, 200, {
    ok: true,
    service: "dungdx-world",
    artist: "Dũng D.x",
    runtime: process.env.VERCEL ? "vercel" : "local-node",
    timestamp: new Date().toISOString(),
    endpoints: [
      "/api/health",
      "/api/consent",
      "/api/site-data",
      "/api/auth",
      "/api/auth/google",
      "/api/auth/callback",
      "/api/cart",
      "/api/waitlist",
      "/api/terms",
    ],
  });
}
