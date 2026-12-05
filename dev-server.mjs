import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "public");
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "127.0.0.1";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".mp4": "video/mp4",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};

function serveStaticFile(req, res, filePath) {
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.statusCode = 404;
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.end("Not Found");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    res.setHeader("Content-Type", contentType);
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("X-Content-Type-Options", "nosniff");

    const range = req.headers.range;
    if (range && ext === ".mp4") {
      const match = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (match) {
        const start = Number(match[1]);
        const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
        if (start <= end && start < stat.size) {
          res.statusCode = 206;
          res.setHeader("Content-Range", `bytes ${start}-${end}/${stat.size}`);
          res.setHeader("Content-Length", end - start + 1);
          fs.createReadStream(filePath, { start, end }).pipe(res);
          return;
        }
      }
    }

    res.statusCode = 200;
    res.setHeader("Content-Length", stat.size);
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
  const pathname = decodeURIComponent(url.pathname);

  if (pathname.startsWith("/api/")) {
    const rel = pathname.slice(5).replace(/^\/+|\/+$/g, "");
    const safeRel = rel.split("/").filter((seg) => seg && seg !== "." && seg !== "..").join("/");
    const apiDir = path.join(__dirname, "api");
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
      const mod = await import(`${pathToFileURL(apiFile).href}?t=${Date.now()}`);
      await mod.default(req, res);
    } catch (err) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ ok: false, error: err.message || "Internal server error" }));
    }
    return;
  }

  const spaRoutes = new Set(["/", "/contents", "/gallery", "/tour", "/shop", "/about", "/my"]);
  let targetRel = spaRoutes.has(pathname) ? "/index.html" : pathname;
  if (pathname.startsWith("/terms/")) {
    targetRel = "/terms.html";
  }

  const resolved = path.resolve(PUBLIC_DIR, `.${targetRel}`);
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.statusCode = 403;
    res.end("Forbidden");
    return;
  }

  serveStaticFile(req, res, resolved);
});

server.listen(PORT, HOST, () => {
  console.log(`Server listening at http://${HOST}:${PORT}`);
});
