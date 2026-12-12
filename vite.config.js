import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { handleApiRequest, loadEnvLocal } from "./server/api-middleware.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function dxFullstackDevPlugin() {
  return {
    name: "dx-fullstack-dev",
    configureServer(server) {
      loadEnvLocal(__dirname);
      server.middlewares.use(async (req, res, next) => {
        const pathname = (req.url || "/").split("?")[0];
        if (pathname.startsWith("/api/")) {
          await handleApiRequest(req, res, __dirname, { bustCache: true });
          return;
        }
        if (pathname === "/terms/cookies") {
          res.statusCode = 301;
          res.setHeader("Location", "/terms/cookie");
          res.end();
          return;
        }
        if (pathname.startsWith("/terms/")) {
          req.url = "/terms.html";
        } else if (pathname === "/admin" || pathname === "/admin/") {
          req.url = "/admin.html";
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [dxFullstackDevPlugin()],
  publicDir: "public",
  build: {
    outDir: "dist",
    assetsDir: "_bundle",
    emptyOutDir: true,
    sourcemap: false,
    minify: true,
    target: "es2020",
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, "index.html"),
        terms: path.resolve(__dirname, "terms.html"),
        admin: path.resolve(__dirname, "admin.html"),
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 3000,
  },
});
