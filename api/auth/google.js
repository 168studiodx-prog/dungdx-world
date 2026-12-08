import crypto from "node:crypto";
import { getOrigin, redirect, serializeCookie, signToken } from "../../server/lib/api-utils.js";

const OAUTH_STATE_COOKIE = "dx_oauth_state";

function base64UrlSha256(str) {
  return crypto.createHash("sha256").update(str).digest("base64url");
}

export default function handler(req, res) {
  if (req.method !== "GET") {
    res.statusCode = 405;
    res.end("Method not allowed");
    return;
  }

  const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
  if (!clientId || !clientSecret) {
    return redirect(res, "/my?oauth_error=missing_config");
  }

  const origin = getOrigin(req);
  const redirectUri = (process.env.GOOGLE_REDIRECT_URI || `${origin}/api/auth/callback`).trim();
  const state = crypto.randomBytes(24).toString("base64url");
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = base64UrlSha256(codeVerifier);

  const rawReturn = typeof req.query?.returnTo === "string" ? req.query.returnTo : "/my";
  const returnTo = rawReturn.startsWith("/") && !rawReturn.startsWith("//") ? rawReturn : "/my";

  const stateToken = signToken({
    state,
    codeVerifier,
    redirectUri,
    returnTo,
    exp: Date.now() + 10 * 60 * 1000,
  });

  const stateCookie = serializeCookie(OAUTH_STATE_COOKIE, stateToken, {
    httpOnly: true,
    sameSite: "Lax",
    maxAge: 600,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  });

  return redirect(res, `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`, stateCookie);
}
