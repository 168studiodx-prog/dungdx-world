import {
  assertSameOrigin,
  hasUnexpectedFields,
  readJsonBody,
  sendJson,
} from "../server/lib/api-utils.js";
import { checkRateLimit, getClientIp, getReactions, incrementReaction } from "../server/lib/store.js";

const ALLOWED_EMOJIS = new Set(["fire", "heart", "music", "bolt", "clap"]);

export default async function handler(req, res) {
  if (req.method === "GET") {
    const reactions = await getReactions();
    return sendJson(res, 200, { ok: true, reactions });
  }

  if (req.method === "POST") {
    if (!assertSameOrigin(req)) {
      return sendJson(res, 403, { ok: false, error: "Forbidden origin." });
    }
    const rl = await checkRateLimit(`reactions:${getClientIp(req)}`, 30, 60);
    if (!rl.allowed) {
      return sendJson(res, 429, { ok: false, error: "Too many reactions." });
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { ok: false, error: "Invalid request body." });
    }
    if (hasUnexpectedFields(body, ["contentId", "emoji"])) {
      return sendJson(res, 400, { ok: false, error: "Unexpected fields in request." });
    }

    const contentId = typeof body.contentId === "string" ? body.contentId.trim() : "";
    const emoji = typeof body.emoji === "string" ? body.emoji.trim() : "";

    if (!contentId || contentId.length > 64) {
      return sendJson(res, 400, { ok: false, error: "Invalid contentId." });
    }
    if (!ALLOWED_EMOJIS.has(emoji)) {
      return sendJson(res, 400, { ok: false, error: "Unsupported reaction emoji." });
    }

    const counts = await incrementReaction(contentId, emoji);
    return sendJson(res, 200, { ok: true, contentId, counts });
  }

  return sendJson(res, 405, { ok: false, error: "Method not allowed" });
}
