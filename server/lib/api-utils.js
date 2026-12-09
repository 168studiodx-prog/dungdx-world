import crypto from "node:crypto";

const FALLBACK_SECRET = crypto
  .createHash("sha256")
  .update("dungdx-world-dev-session-secret-change-in-vercel-env")
  .digest("hex");

function getSessionSecret() {
  const configured = (process.env.SESSION_SECRET || "").trim();
  if (configured) return configured;

  const isProd = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
  if (!isProd) return FALLBACK_SECRET;

  const derivedSeed = [
    (process.env.GOOGLE_CLIENT_SECRET || "").trim(),
    (process.env.KV_REST_API_TOKEN || "").trim(),
    (process.env.UPSTASH_REDIS_REST_TOKEN || "").trim(),
    (process.env.ADMIN_TOKEN || "").trim(),
  ]
    .filter(Boolean)
    .join(":");
  if (!derivedSeed) return "";
  return crypto.createHash("sha256").update(`dx-prod-derived:${derivedSeed}`).digest("hex");
}

export function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  for (const [k, v] of Object.entries(extraHeaders)) {
    res.setHeader(k, v);
  }
  res.end(body);
}

export function redirect(res, location, setCookieHeader = null) {
  res.statusCode = 302;
  res.setHeader("Location", location);
  res.setHeader("Cache-Control", "no-store");
  if (setCookieHeader) {
    res.setHeader("Set-Cookie", setCookieHeader);
  }
  res.end();
}

const ALLOWED_HOSTS = new Set([
  "dungdx-world.vercel.app",
  "dungdx.world",
  "www.dungdx.world",
  "127.0.0.1:3000",
  "localhost:3000",
]);

function isAllowedHost(host) {
  if (!host || typeof host !== "string") return false;
  const clean = host.split(",")[0].trim().toLowerCase();
  if (ALLOWED_HOSTS.has(clean)) return true;
  if (/^dungdx-world-[a-z0-9-]+\.vercel\.app$/.test(clean)) return true;
  if (/^(127\.0\.0\.1|localhost)(:\d{2,5})?$/.test(clean)) return true;
  return false;
}

export function getOrigin(req) {
  const protoHeader = req.headers?.["x-forwarded-proto"];
  const protoRaw =
    typeof protoHeader === "string" ? protoHeader.split(",")[0].trim().toLowerCase() : "";
  const proto =
    protoRaw === "https" || protoRaw === "http"
      ? protoRaw
      : process.env.VERCEL
      ? "https"
      : "http";
  const candidate = String(req.headers?.["x-forwarded-host"] || req.headers?.host || "")
    .split(",")[0]
    .trim();
  if (isAllowedHost(candidate)) {
    return `${proto}://${candidate}`;
  }
  return process.env.VERCEL ? "https://dungdx-world.vercel.app" : "http://127.0.0.1:3000";
}

export function assertSameOrigin(req) {
  const secFetch = String(req.headers?.["sec-fetch-site"] || "").toLowerCase();
  if (secFetch === "cross-site") return false;
  const origin = String(req.headers?.origin || "").trim();
  if (origin) {
    try {
      const u = new URL(origin);
      return (u.protocol === "https:" || u.protocol === "http:") && isAllowedHost(u.host);
    } catch {
      return false;
    }
  }
  const referer = String(req.headers?.referer || "").trim();
  if (referer) {
    try {
      const u = new URL(referer);
      return (u.protocol === "https:" || u.protocol === "http:") && isAllowedHost(u.host);
    } catch {
      return false;
    }
  }
  return true;
}

export async function readJsonBody(req, maxBytes = 65536) {
  if (req.body && typeof req.body === "object" && !Array.isArray(req.body)) {
    if (Buffer.byteLength(JSON.stringify(req.body), "utf8") > maxBytes) {
      throw new Error("Payload too large");
    }
    return req.body;
  }
  if (typeof req.body === "string") {
    if (Buffer.byteLength(req.body, "utf8") > maxBytes) {
      throw new Error("Payload too large");
    }
    const parsed = req.body.trim() ? JSON.parse(req.body) : {};
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Invalid JSON body");
    }
    return parsed;
  }
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          reject(new Error("Invalid JSON body"));
          return;
        }
        resolve(parsed);
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

export function parseCookies(req) {
  const header = req.headers?.cookie || "";
  const out = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function serializeCookie(name, value, options = {}) {
  const {
    maxAge = 31536000,
    path = "/",
    httpOnly = true,
    sameSite = "Lax",
    secure = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL),
  } = options;

  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, `SameSite=${sameSite}`];
  if (typeof maxAge === "number") parts.push(`Max-Age=${maxAge}`);
  if (httpOnly) parts.push("HttpOnly");
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function signToken(payload) {
  const secret = getSessionSecret();
  if (!secret) {
    throw new Error("SESSION_SECRET is required in production.");
  }
  const data = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(data).digest("base64url");
  return `${data}.${sig}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== "string") return null;
  const secret = getSessionSecret();
  if (!secret) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expected = crypto.createHmac("sha256", secret).update(data).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function isValidEmail(email) {
  return typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}
