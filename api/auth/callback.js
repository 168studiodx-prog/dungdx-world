import crypto from "node:crypto";
import {
  parseCookies,
  redirect,
  serializeCookie,
  signToken,
  verifyToken,
} from "../../server/lib/api-utils.js";
import { getUserProfile } from "../../server/lib/store.js";

const OAUTH_STATE_COOKIE = "dx_oauth_state";
const SESSION_COOKIE = "stm_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function timingSafeEqualStr(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.statusCode = 405;
    res.end("Method not allowed");
    return;
  }

  const clearStateCookie = serializeCookie(OAUTH_STATE_COOKIE, "", {
    httpOnly: true,
    maxAge: 0,
  });

  if (req.query?.error) {
    return redirect(
      res,
      `/my?oauth_error=${encodeURIComponent(String(req.query.error))}`,
      clearStateCookie
    );
  }

  const code = typeof req.query?.code === "string" ? req.query.code : "";
  const returnedState = typeof req.query?.state === "string" ? req.query.state : "";
  const cookies = parseCookies(req);
  const stored = verifyToken(cookies[OAUTH_STATE_COOKIE]);

  if (!code || !stored || !timingSafeEqualStr(returnedState, stored.state)) {
    return redirect(res, "/my?oauth_error=invalid_state", clearStateCookie);
  }

  const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
  if (!clientId || !clientSecret) {
    return redirect(res, "/my?oauth_error=missing_config", clearStateCookie);
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: stored.redirectUri,
        grant_type: "authorization_code",
        code_verifier: stored.codeVerifier,
      }),
    });

    const tokenJson = await tokenRes.json();
    if (!tokenRes.ok || !tokenJson.access_token) {
      return redirect(res, "/my?oauth_error=token_exchange_failed", clearStateCookie);
    }

    const userRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const profile = await userRes.json();
    if (!userRes.ok || !profile.email) {
      return redirect(res, "/my?oauth_error=userinfo_failed", clearStateCookie);
    }
    // M5: admin identity is email-based, so the email must be verified.
    if (profile.email_verified !== true) {
      return redirect(res, "/my?oauth_error=email_not_verified", clearStateCookie);
    }

    const existingSession = verifyToken(cookies[SESSION_COOKIE]);
    const email = String(profile.email).toLowerCase();
    const sameUser = existingSession && existingSession.email === email;
    const saved = await getUserProfile(email).catch(() => null);

    const now = Date.now();
    const sid = crypto.randomBytes(16).toString("hex");
    const user = {
      sid,
      sub: profile.sub || "",
      email,
      displayName:
        saved?.displayName ||
        (sameUser && existingSession.displayName) ||
        profile.name ||
        email.split("@")[0],
      avatar: profile.picture || "",
      phone: saved?.phone ?? (sameUser && existingSession.phone) ?? "",
      province: saved?.province ?? (sameUser && existingSession.province) ?? "",
      address: saved?.address ?? (sameUser && existingSession.address) ?? "",
      provider: "google",
      signedInAt: new Date(now).toISOString(),
    };

    const sessionToken = signToken({
      ...user,
      exp: now + SESSION_TTL_MS,
    });

    const sessionCookie = serializeCookie(SESSION_COOKIE, sessionToken, {
      httpOnly: true,
      sameSite: "Lax",
      maxAge: Math.floor(SESSION_TTL_MS / 1000),
    });

    const rawDest = typeof stored.returnTo === "string" ? stored.returnTo.trim() : "";
    const dest = /^\/(?![\\/])/.test(rawDest) ? rawDest : "/my";

    return redirect(res, dest, [clearStateCookie, sessionCookie]);
  } catch {
    return redirect(res, "/my?oauth_error=oauth_network_error", clearStateCookie);
  }
}
