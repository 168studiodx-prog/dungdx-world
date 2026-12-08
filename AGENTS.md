# AGENTS.md — Dũng D.x Official World

Full-stack web application (Vite bundled Frontend + Node ESM Serverless Backend), configured for **Vercel Hobby (Free)** with zero-exposure compiled frontend assets (`dist/_bundle/`).

## Directory Structure

```text
├── index.html                  # Main SPA entry HTML (Vite builds to dist/index.html)
├── terms.html                  # Legal policies entry HTML (Vite builds to dist/terms.html)
├── vite.config.js              # Vite config: multi-page build + /api dev proxy middleware
├── vercel.json                 # Vercel Hobby deploy config (framework: vite, out: dist)
├── config/
│   └── artist.js               # Single source of truth: bio, socials, gallery, releases, tour, shop
├── src/                        # Private Frontend Source (compiled & minified into dist/_bundle/)
│   ├── main.js                 # App bootstrap, router, homepage hydration, editorial pages
│   ├── terms.js                # Legal policy page entry script
│   ├── lib/api.js              # Typed fetch client + formatVnd / escapeHtml / loc helpers
│   ├── motion/
│   │   ├── hero-shader.js      # WebGL crimson ambient smoke shader
│   │   ├── lanyard-pass.js     # Physics pendulum hanging Lanyard Pass
│   │   └── motion.js           # Scroll reveals, hero parallax, Viewfinder brackets, 2D spatial canvas
│   ├── features/
│   │   ├── shop.js             # Catalog, Product Detail + sticky bar, Cart Drawer, Checkout, Orders
│   │   └── admin.js            # Studio Admin Dashboard (/admin)
│   └── styles/
│       ├── tokens.css          # Red (#FF1212) / Black (#070707) / White tokens & typography
│       └── main.css            # All component & responsive styles
├── public/
│   └── assets/                 # Static binary media ONLY (images/, videos/, gallery/)
├── server/                     # Backend Core & Local Tooling
│   ├── api-middleware.mjs      # Shared /api/* router + .env.local loader for dev & preview
│   ├── preview.mjs             # Local production server (serves dist/ + live /api/*)
│   └── lib/
│       ├── api-utils.js        # JSON, cookies, HMAC signing, email validation
│       ├── store.js            # Dual-mode store: Upstash/Vercel KV REST or JSON fallback
│       ├── notify.js           # Order alerts via Telegram, Webhook, or Resend Email
│       └── order-service.js    # Server-authoritative pricing, promo codes, VietQR, createOrder
└── api/                        # Vercel Serverless Function entry points (/api/*)
    ├── health.js               # GET /api/health
    ├── site-data.js            # GET /api/site-data
    ├── cart.js                 # GET/POST /api/cart
    ├── orders.js               # GET/POST/PATCH /api/orders
    ├── reactions.js            # GET/POST /api/reactions
    ├── waitlist.js             # POST /api/waitlist
    ├── terms.js                # GET /api/terms
    ├── consent.js              # GET/POST/DELETE /api/consent
    ├── admin/orders.js         # GET/PATCH /api/admin/orders (ADMIN_TOKEN protected)
    └── auth/*.js               # Google OAuth 2.0 + session endpoints
```

## Commands

- `npm run dev` — Starts Vite dev server on `http://127.0.0.1:3000` with Frontend HMR + live Backend `/api/*`.
- `npm run build` — Compiles & minifies `src/` into `dist/_bundle/` (`sourcemap: false`, ~0.5s).
- `npm run preview` — Serves the compiled `dist/` bundle + live `/api/*` locally via `server/preview.mjs`.
- `npm run check` — Runs `node --check` across all config, server, api, and frontend JS files.

## Common Agent Upgrade Recipes

1. **Add / Edit Shop Products, Shipping, or Promo Codes**:
   - Edit `ARTIST_CONFIG.shop` in `config/artist.js`.
   - Server pricing in `server/lib/order-service.js` automatically reads `ARTIST_CONFIG.shop.items`, `shipping`, and `promoCodes`.
2. **Add Music/Video Releases, Tour Dates, or Gallery Photos**:
   - Place images in `public/assets/gallery/` or `public/assets/images/` and register entries in `config/artist.js`.
3. **Add a New Backend API Endpoint**:
   - Create `api/<name>.js` exporting `export default async function handler(req, res)`.
   - Shared helpers live in `server/lib/`. Both `vite dev`, `npm run preview`, and Vercel automatically expose `/api/<name>`.
4. **Add a New Frontend Page / Route**:
   - Create module in `src/features/<name>.js`, register the route in `src/main.js` (`normalizeRoute` & `renderSubpage`), and add the rewrite path to `vercel.json` and `SPA_ROUTES` in `server/preview.mjs`.
5. **Modify Colors, Fonts, or Motion Effects**:
   - Colors/tokens: `src/styles/tokens.css`.
   - Component layout/styles: `src/styles/main.css`.
   - Motion modules: `src/motion/*.js`.

## Free Deployment (Vercel Hobby)

1. Push repo to GitHub or deploy directly with `npx vercel --prod`.
2. In Vercel Project Settings → Environment Variables, set (see `.env.example`):
   - **Required for security & admin**: `SESSION_SECRET`, `ADMIN_TOKEN`
   - **Required for durable serverless orders (Upstash Redis Free Tier)**: `KV_REST_API_URL`, `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`)
   - **Optional notifications & VietQR**: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `ORDER_WEBHOOK_URL`, `RESEND_API_KEY`, `ORDER_NOTIFY_EMAIL`, `BANK_ID`, `BANK_ACCOUNT_NO`, `BANK_ACCOUNT_NAME`, `BANK_NAME`
