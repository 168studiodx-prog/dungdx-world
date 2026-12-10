import crypto from "node:crypto";
import {
  assertSameOrigin,
  parseCookies,
  sendJson,
  serializeCookie,
  signToken,
  verifyToken,
} from "./api-utils.js";
import {
  checkRateLimit,
  getClientIp,
  isKeyLocked,
  isSessionIdRevoked,
  revokeSessionId,
  setKeyLock,
} from "./store.js";

export const ADMIN_COOKIE = "dx_admin_session";
export const ADMIN_TTL_MS = 8 * 60 * 60 * 1000;
const GENERIC_AUTH_ERROR = "Invalid credentials.";

function hashSha256(val) {
  return crypto.createHash("sha256").update(String(val || "")).digest();
}

export function getExpectedAdminToken() {
  const configured = (process.env.ADMIN_TOKEN || "").trim();
  if (configured) return configured;
  const isProd = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
  return isProd ? "" : "168168";
}

export function timingSafeEqualStr(a, b) {
  const strA = String(a || "");
  const strB = String(b || "");
  if (!strA || !strB) return false;
  return crypto.timingSafeEqual(hashSha256(strA), hashSha256(strB));
}

export function hasValidAdminHeaderToken(req) {
  const expected = getExpectedAdminToken();
  if (!expected) return false;
  const authHeader = String(req.headers?.authorization || "");
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const headerToken = String(req.headers?.["x-admin-token"] || "").trim();
  const provided = bearer || headerToken;
  return timingSafeEqualStr(provided, expected);
}

export async function isAdminAuthorized(req) {
  const cookies = parseCookies(req);
  const parsed = verifyToken(cookies[ADMIN_COOKIE]);
  if (parsed && parsed.role === "admin" && Number(parsed.exp) > Date.now() && parsed.sid) {
    const sidHash = crypto.createHash("sha256").update(String(parsed.sid)).digest("hex");
    if (!(await isSessionIdRevoked(sidHash))) {
      return true;
    }
  }

  return hasValidAdminHeaderToken(req);
}

export function assertAdminOrigin(req) {
  if (hasValidAdminHeaderToken(req)) return true;
  return assertSameOrigin(req);
}

export async function handleAdminAuthAction(req, res, body) {
  if (!assertSameOrigin(req)) {
    return sendJson(res, 403, { ok: false, error: "Forbidden origin." });
  }

  if (body?.action === "logout") {
    const cookies = parseCookies(req);
    const parsed = verifyToken(cookies[ADMIN_COOKIE]);
    if (parsed?.sid) {
      const sidHash = crypto.createHash("sha256").update(String(parsed.sid)).digest("hex");
      await revokeSessionId(sidHash, Math.ceil(ADMIN_TTL_MS / 1000));
    }
    const clearApiCookie = serializeCookie(ADMIN_COOKIE, "", {
      httpOnly: true,
      sameSite: "Lax",
      path: "/api",
      maxAge: 0,
    });
    const clearRootCookie = serializeCookie(ADMIN_COOKIE, "", {
      httpOnly: true,
      sameSite: "Lax",
      path: "/",
      maxAge: 0,
    });
    return sendJson(
      res,
      200,
      { ok: true, authenticated: false },
      { "Set-Cookie": [clearRootCookie, clearApiCookie] }
    );
  }

  if (body?.action === "login") {
    const ip = getClientIp(req);
    if (await isKeyLocked(`admin_login:${ip}`)) {
      console.warn(`[ADMIN AUTH FAIL] ts=${new Date().toISOString()} ip=${ip} reason=locked`);
      return sendJson(res, 429, { ok: false, error: GENERIC_AUTH_ERROR });
    }

    const expected = getExpectedAdminToken();
    const provided = typeof body.token === "string" ? body.token.trim() : "";
    if (!expected || !provided || !timingSafeEqualStr(provided, expected)) {
      console.warn(`[ADMIN AUTH FAIL] ts=${new Date().toISOString()} ip=${ip}`);
      const failRl = await checkRateLimit(`admin_login_fail:${ip}`, 5, 600);
      if (!failRl.allowed) {
        await setKeyLock(`admin_login:${ip}`, 900);
        return sendJson(res, 429, { ok: false, error: GENERIC_AUTH_ERROR });
      }
      return sendJson(res, 401, { ok: false, error: GENERIC_AUTH_ERROR });
    }

    const sid = crypto.randomBytes(16).toString("hex");
    const token = signToken({
      role: "admin",
      sid,
      iat: Date.now(),
      exp: Date.now() + ADMIN_TTL_MS,
    });
    const clearOldApiCookie = serializeCookie(ADMIN_COOKIE, "", {
      httpOnly: true,
      sameSite: "Lax",
      path: "/api",
      maxAge: 0,
    });
    const cookieHeader = serializeCookie(ADMIN_COOKIE, token, {
      httpOnly: true,
      sameSite: "Lax",
      path: "/",
      maxAge: Math.floor(ADMIN_TTL_MS / 1000),
    });
    return sendJson(
      res,
      200,
      { ok: true, authenticated: true },
      { "Set-Cookie": [cookieHeader, clearOldApiCookie] }
    );
  }

  return sendJson(res, 401, { ok: false, error: GENERIC_AUTH_ERROR });
}
