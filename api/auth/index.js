import crypto from "node:crypto";
import {
  assertSameOrigin,
  hasUnexpectedFields,
  parseCookies,
  readJsonBody,
  sendJson,
  serializeCookie,
  signToken,
  verifyToken,
} from "../../server/lib/api-utils.js";
import {
  checkRateLimit,
  getClientIp,
  getUserProfile,
  isSessionIdRevoked,
  listUserNotifications,
  revokeSessionId,
  saveUserProfile,
} from "../../server/lib/store.js";
import { isValidVnPhone } from "../../server/lib/order-service.js";
import { isUserAdmin } from "../../server/lib/admin-auth.js";

const SESSION_COOKIE = "stm_session";
const ORDERS_COOKIE = "dx_orders";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export default async function handler(req, res) {
  const googleConfigured = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  );

  if (req.method === "GET") {
    const cookies = parseCookies(req);
    const session = verifyToken(cookies[SESSION_COOKIE]);
    const sidRevoked =
      session?.sid &&
      (await isSessionIdRevoked(
        crypto.createHash("sha256").update(String(session.sid)).digest("hex")
      ));
    if (!session || sidRevoked) {
      return sendJson(res, 200, {
        ok: true,
        authenticated: false,
        googleConfigured,
        user: null,
      });
    }
    const [saved, notifications] = await Promise.all([
      getUserProfile(session.email).catch(() => null),
      listUserNotifications(session.email).catch(() => []),
    ]);
    if (saved?.status === "blocked" && !isUserAdmin(session.email, saved)) {
      return sendJson(res, 200, {
        ok: true,
        authenticated: false,
        blocked: true,
        googleConfigured,
        user: null,
      });
    }
    const isAdmin = isUserAdmin(session.email, saved);
    return sendJson(res, 200, {
      ok: true,
      authenticated: true,
      googleConfigured,
      notifications,
      user: {
        email: session.email,
        displayName: saved?.displayName || session.displayName,
        avatar: session.avatar || "",
        phone: saved?.phone ?? session.phone ?? "",
        province: saved?.province ?? session.province ?? "",
        address: saved?.address ?? session.address ?? "",
        role: isAdmin ? "admin" : "user",
        isAdmin,
        provider: session.provider || "google",
        signedInAt: session.signedInAt,
      },
    });
  }

  if (req.method === "POST") {
    if (!assertSameOrigin(req)) {
      return sendJson(res, 403, { ok: false, error: "Forbidden origin." });
    }
    const rl = await checkRateLimit(`auth_post:${getClientIp(req)}`, 10, 600);
    if (!rl.allowed) {
      return sendJson(res, 429, { ok: false, error: "Too many requests." });
    }

    let body = {};
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { ok: false, error: "Invalid request body." });
    }
    if (hasUnexpectedFields(body, ["action", "displayName", "phone", "province", "address"])) {
      return sendJson(res, 400, { ok: false, error: "Unexpected fields in request." });
    }

    if (body.action === "logout") {
      const cookies = parseCookies(req);
      const current = verifyToken(cookies[SESSION_COOKIE]);
      if (current?.sid) {
        const sidHash = crypto.createHash("sha256").update(String(current.sid)).digest("hex");
        await revokeSessionId(sidHash, Math.floor(SESSION_TTL_MS / 1000));
      }
      const clearSession = serializeCookie(SESSION_COOKIE, "", {
        httpOnly: true,
        maxAge: 0,
      });
      const clearOrders = serializeCookie(ORDERS_COOKIE, "", {
        httpOnly: true,
        maxAge: 0,
      });
      return sendJson(
        res,
        200,
        { ok: true, authenticated: false, googleConfigured, user: null },
        { "Set-Cookie": [clearSession, clearOrders] }
      );
    }

    if (body.action === "updateProfile") {
      const cookies = parseCookies(req);
      const current = verifyToken(cookies[SESSION_COOKIE]);
      const sidRevoked =
        current?.sid &&
        (await isSessionIdRevoked(
          crypto.createHash("sha256").update(String(current.sid)).digest("hex")
        ));
      if (!current || sidRevoked) {
        return sendJson(res, 401, { ok: false, error: "Vui lòng đăng nhập lại." });
      }
      const existingProfile = await getUserProfile(current.email).catch(() => null);
      if (existingProfile?.status === "blocked") {
        return sendJson(res, 403, {
          ok: false,
          error: "Tài khoản của bạn hiện đang bị hạn chế.",
        });
      }

      const displayName = String(body.displayName ?? current.displayName ?? "")
        .trim()
        .slice(0, 100);
      const phone = String(body.phone ?? current.phone ?? "")
        .trim()
        .slice(0, 20);
      const province = String(body.province ?? current.province ?? "")
        .trim()
        .slice(0, 100);
      const address = String(body.address ?? current.address ?? "")
        .trim()
        .slice(0, 400);

      if (displayName.length < 2) {
        return sendJson(res, 400, { ok: false, error: "Họ và tên phải có ít nhất 2 ký tự." });
      }
      if (phone && !isValidVnPhone(phone)) {
        return sendJson(res, 400, {
          ok: false,
          error: "Vui lòng nhập số điện thoại Việt Nam hợp lệ (VD: 0901234567).",
        });
      }

      await saveUserProfile(current.email, {
        displayName,
        phone,
        province,
        address,
      });

      const updatedUser = {
        sid: current.sid || crypto.randomBytes(16).toString("hex"),
        sub: current.sub || "",
        email: current.email,
        displayName,
        avatar: current.avatar || "",
        phone,
        province,
        address,
        provider: current.provider || "google",
        signedInAt: current.signedInAt,
      };

      const token = signToken({
        ...updatedUser,
        exp: current.exp || Date.now() + SESSION_TTL_MS,
      });

      const sessionCookie = serializeCookie(SESSION_COOKIE, token, {
        httpOnly: true,
        sameSite: "Lax",
        maxAge: Math.floor(SESSION_TTL_MS / 1000),
      });

      return sendJson(
        res,
        200,
        { ok: true, authenticated: true, googleConfigured, user: updatedUser },
        { "Set-Cookie": sessionCookie }
      );
    }

    return sendJson(res, 400, {
      ok: false,
      error: "Sign in is only available via Google OAuth (/api/auth/google).",
    });
  }

  return sendJson(res, 405, { ok: false, error: "Method not allowed" });
}
