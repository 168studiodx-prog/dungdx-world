import { readJsonBody, sendJson } from "../server/lib/api-utils.js";
import { getReactions, incrementReaction } from "../server/lib/store.js";

const ALLOWED_EMOJIS = new Set(["fire", "heart", "music", "bolt", "clap"]);

export default async function handler(req, res) {
  if (req.method === "GET") {
    const reactions = await getReactions();
    return sendJson(res, 200, { ok: true, reactions });
  }

  if (req.method === "POST") {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }

    const contentId = String(body.contentId || "").trim();
    const emoji = String(body.emoji || "").trim();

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
