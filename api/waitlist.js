import crypto from "node:crypto";
import { assertSameOrigin, isValidEmail, readJsonBody, sendJson } from "../server/lib/api-utils.js";
import { addWaitlistEntry, checkRateLimit, getClientIp } from "../server/lib/store.js";

const ALLOWED_TOPICS = new Set(["tour", "shop", "general"]);

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return sendJson(res, 405, { ok: false, error: "Method not allowed" });
  }
  if (!assertSameOrigin(req)) {
    return sendJson(res, 403, { ok: false, error: "Forbidden origin." });
  }
  const rl = await checkRateLimit(`waitlist:${getClientIp(req)}`, 10, 300);
  if (!rl.allowed) {
    return sendJson(res, 429, { ok: false, error: "Bạn thao tác quá nhanh. Vui lòng thử lại sau." });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    return sendJson(res, 400, { ok: false, error: err.message });
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const topic = ALLOWED_TOPICS.has(body.topic) ? body.topic : "general";

  if (!isValidEmail(email)) {
    return sendJson(res, 400, { ok: false, error: "Vui lòng nhập địa chỉ email hợp lệ." });
  }

  const confirmationId = crypto
    .createHash("sha256")
    .update(`${topic}:${email}:${Date.now()}`)
    .digest("hex")
    .slice(0, 12)
    .toUpperCase();

  const entry = {
    confirmationId,
    topic,
    email,
    subscribedAt: new Date().toISOString(),
  };

  await addWaitlistEntry(entry);

  return sendJson(res, 200, {
    ok: true,
    ...entry,
    message: `You are registered for ${topic} updates.`,
  });
}
