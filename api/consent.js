import {
  assertSameOrigin,
  hasUnexpectedFields,
  parseCookies,
  readJsonBody,
  sendJson,
  serializeCookie,
} from "../server/lib/api-utils.js";

const CONSENT_COOKIE = "stm_cookie_consent";

export default async function handler(req, res) {
  if (req.method === "GET") {
    const cookies = parseCookies(req);
    const raw = cookies[CONSENT_COOKIE];
    if (!raw) {
      return sendJson(res, 200, { ok: true, consented: false, preferences: null });
    }
    try {
      const preferences = JSON.parse(raw);
      return sendJson(res, 200, { ok: true, consented: true, preferences });
    } catch {
      return sendJson(res, 200, { ok: true, consented: false, preferences: null });
    }
  }

  if (req.method === "POST") {
    if (!assertSameOrigin(req)) {
      return sendJson(res, 403, { ok: false, error: "Forbidden origin." });
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { ok: false, error: "Invalid request body." });
    }
    if (hasUnexpectedFields(body, ["analytics", "personalization"])) {
      return sendJson(res, 400, { ok: false, error: "Unexpected fields in request." });
    }

    const preferences = {
      necessary: true,
      analytics: Boolean(body.analytics),
      personalization: Boolean(body.personalization),
      updatedAt: new Date().toISOString(),
    };

    const cookieHeader = serializeCookie(CONSENT_COOKIE, JSON.stringify(preferences), {
      httpOnly: false,
      maxAge: 31536000,
    });

    return sendJson(
      res,
      200,
      { ok: true, consented: true, preferences },
      { "Set-Cookie": cookieHeader }
    );
  }

  if (req.method === "DELETE") {
    if (!assertSameOrigin(req)) {
      return sendJson(res, 403, { ok: false, error: "Forbidden origin." });
    }
    const clearHeader = serializeCookie(CONSENT_COOKIE, "", {
      httpOnly: false,
      maxAge: 0,
    });
    return sendJson(
      res,
      200,
      { ok: true, consented: false, preferences: null },
      { "Set-Cookie": clearHeader }
    );
  }

  return sendJson(res, 405, { ok: false, error: "Method not allowed" });
}
