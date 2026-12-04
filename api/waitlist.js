import crypto from "node:crypto";
import { isValidEmail, readJsonBody, sendJson } from "../lib/api-utils.js";

const ALLOWED_TOPICS = new Set(["tour", "shop", "general"]);

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return sendJson(res, 405, { ok: false, error: "Method not allowed" });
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
    return sendJson(res, 400, { ok: false, error: "Please provide a valid email address." });
  }

  const confirmationId = crypto
    .createHash("sha256")
    .update(`${topic}:${email}:${Date.now()}`)
    .digest("hex")
    .slice(0, 12);

  return sendJson(res, 200, {
    ok: true,
    topic,
    email,
    confirmationId,
    subscribedAt: new Date().toISOString(),
    message: `You are registered for ${topic} updates.`,
  });
}
