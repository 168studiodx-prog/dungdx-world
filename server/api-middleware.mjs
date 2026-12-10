import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export function loadEnvLocal(rootDir) {
  const envPath = path.join(rootDir, ".env.local");
  if (!fs.existsSync(envPath)) return;
  try {
    const raw = fs.readFileSync(envPath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (key && !(key in process.env)) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore malformed .env.local lines
  }
}

export async function handleApiRequest(req, res, rootDir, { bustCache = false } = {}) {
  const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
  const pathname = decodeURIComponent(url.pathname);
  const rel = pathname.slice(5).replace(/^\/+|\/+$/g, "");
  const safeRel = rel
    .split("/")
    .filter((seg) => seg && seg !== "." && seg !== "..")
    .join("/");

  const apiDir = path.join(rootDir, "api");
  const candidates = safeRel
    ? [path.join(apiDir, `${safeRel}.js`), path.join(apiDir, safeRel, "index.js")]
    : [];
  const apiFile = candidates.find((p) => p.startsWith(apiDir) && fs.existsSync(p));

  if (!apiFile) {
    res.statusCode = 404;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ ok: false, error: "API route not found" }));
    return;
  }

  req.query = Object.fromEntries(url.searchParams.entries());
  try {
    const modUrl = bustCache
      ? `${pathToFileURL(apiFile).href}?t=${Date.now()}`
      : pathToFileURL(apiFile).href;
    const mod = await import(modUrl);
    await mod.default(req, res);
  } catch (err) {
    console.error(`[API Error] ${safeRel}:`, err);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ ok: false, error: "Internal server error" }));
  }
}
