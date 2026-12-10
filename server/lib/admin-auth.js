import crypto from "node:crypto";
import {
  assertSameOrigin,
  parseCookies,
  sendJson,
  serializeCookie,
  verifyToken,
} from "./api-utils.js";
import {
  DEFAULT_ADMIN_EMAIL,
  getUserProfile,
  isSessionIdRevoked,
  revokeSessionId,
} from "./store.js";

export const SESSION_COOKIE = "stm_session";
export const ORDERS_COOKIE = "dx_orders";
export const ADMIN_COOKIE = "dx_admin_session";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export { DEFAULT_ADMIN_EMAIL };

function sha256Hex(val) {
  return crypto.createHash("sha256").update(String(val || "")).digest("hex");
}

export function isUserAdmin(email, profile = null) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!cleanEmail) return false;
  if (cleanEmail === DEFAULT_ADMIN_EMAIL) return true;
  if (profile?.status === "blocked") return false;
  return profile?.role === "admin";
}

export async function getAdminAuthContext(req) {
  const cookies = parseCookies(req);
  const session = verifyToken(cookies[SESSION_COOKIE]);
  if (!session || !session.email) {
    return { authenticated: false, isAdmin: false, session: null, profile: null };
  }
  if (session.sid && (await isSessionIdRevoked(sha256Hex(session.sid)))) {
    return { authenticated: false, isAdmin: false, session: null, profile: null };
  }
  const profile = await getUserProfile(session.email).catch(() => null);
  const isAdmin = isUserAdmin(session.email, profile);
  return { authenticated: true, isAdmin, session, profile };
}

export async function isAdminAuthorized(req) {
  const ctx = await getAdminAuthContext(req);
  return Boolean(ctx.authenticated && ctx.isAdmin);
}

export function assertAdminOrigin(req) {
  return assertSameOrigin(req);
}

export async function handleAdminAuthAction(req, res, body) {
  if (!assertSameOrigin(req)) {
    return sendJson(res, 403, { ok: false, error: "Forbidden origin." });
  }

  if (body?.action === "logout") {
    const cookies = parseCookies(req);
    const session = verifyToken(cookies[SESSION_COOKIE]);
    if (session?.sid) {
      await revokeSessionId(sha256Hex(session.sid), Math.floor(SESSION_TTL_MS / 1000));
    }
    const clearSession = serializeCookie(SESSION_COOKIE, "", {
      httpOnly: true,
      maxAge: 0,
    });
    const clearOrders = serializeCookie(ORDERS_COOKIE, "", {
      httpOnly: true,
      maxAge: 0,
    });
    const clearLegacyAdminApi = serializeCookie(ADMIN_COOKIE, "", {
      httpOnly: true,
      sameSite: "Lax",
      path: "/api",
      maxAge: 0,
    });
    const clearLegacyAdminRoot = serializeCookie(ADMIN_COOKIE, "", {
      httpOnly: true,
      sameSite: "Lax",
      path: "/",
      maxAge: 0,
    });
    return sendJson(
      res,
      200,
      { ok: true, authenticated: false },
      {
        "Set-Cookie": [clearSession, clearOrders, clearLegacyAdminRoot, clearLegacyAdminApi],
      }
    );
  }

  return sendJson(res, 400, {
    ok: false,
    error: `Đăng nhập admin sử dụng tài khoản Google (${DEFAULT_ADMIN_EMAIL}).`,
  });
}
