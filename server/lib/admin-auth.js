import crypto from "node:crypto";
import {
  assertSameOrigin,
  parseCookies,
  sendJson,
  serializeCookie,
  signToken,
  verifyToken,
} from "./api-utils.js";
import { checkRateLimit, getClientIp } from "./store.js";

export const ADMIN_COOKIE = "dx_admin_session";
export const ADMIN_TTL_MS = 8 * 60 * 60 * 1000;

export function getExpectedAdminToken() {
  const configured = (process.env.ADMIN_TOKEN || "").trim();
  if (configured) return configured;
  return process.env.VERCEL ? "" : "168168";
}

export function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a || ""));
  const bufB = Buffer.from(String(b || ""));
  return bufA.length > 0 && bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

export function isAdminAuthorized(req) {
  const cookies = parseCookies(req);
  const parsed = verifyToken(cookies[ADMIN_COOKIE]);
  if (parsed && parsed.role === "admin" && Number(parsed.exp) > Date.now()) {
    return true;
  }

  const expected = getExpectedAdminToken();
  if (!expected) return false;
  const authHeader = String(req.headers?.authorization || "");
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const headerToken = String(req.headers?.["x-admin-token"] || "").trim();
  const provided = bearer || headerToken;
  return timingSafeEqualStr(provided, expected);
}

export async function handleAdminAuthAction(req, res, body) {
  if (!assertSameOrigin(req)) {
    return sendJson(res, 403, { ok: false, error: "Forbidden origin." });
  }

  if (body.action === "logout") {
    const clearHeader = serializeCookie(ADMIN_COOKIE, "", {
      httpOnly: true,
      sameSite: "Strict",
      maxAge: 0,
    });
    return sendJson(
      res,
      200,
      { ok: true, authenticated: false },
      { "Set-Cookie": clearHeader }
    );
  }

  if (body.action === "login") {
    const rl = await checkRateLimit(`admin_login:${getClientIp(req)}`, 5, 900);
    if (!rl.allowed) {
      return sendJson(res, 429, {
        ok: false,
        error: "Quá nhiều lần thử sai. Vui lòng thử lại sau 15 phút.",
      });
    }
    const expected = getExpectedAdminToken();
    if (!expected) {
      return sendJson(res, 503, {
        ok: false,
        error: "ADMIN_TOKEN chưa được cấu hình trên máy chủ.",
      });
    }
    const provided = String(body.token || "").trim();
    if (!timingSafeEqualStr(provided, expected)) {
      return sendJson(res, 401, { ok: false, error: "Mã Studio Admin không chính xác." });
    }
    const token = signToken({
      role: "admin",
      iat: Date.now(),
      exp: Date.now() + ADMIN_TTL_MS,
    });
    if (!token) {
      return sendJson(res, 500, {
        ok: false,
        error: "Chưa cấu hình khóa phiên Studio Admin trên server.",
      });
    }
    const cookieHeader = serializeCookie(ADMIN_COOKIE, token, {
      httpOnly: true,
      sameSite: "Strict",
      maxAge: Math.floor(ADMIN_TTL_MS / 1000),
    });
    return sendJson(
      res,
      200,
      { ok: true, authenticated: true },
      { "Set-Cookie": cookieHeader }
    );
  }

  return sendJson(res, 400, { ok: false, error: "Hành động không hợp lệ." });
}
