# Security Policy & Secrets Management

## Where Secrets Live

All secrets and credentials MUST be stored **only** in:
- **Production / Preview:** Vercel Project Settings → Environment Variables.
- **Local Development:** `.env.local` (gitignored via `.env*` in `.gitignore`).

Client-side code (`src/`) never receives secrets. Never commit `.env*` (except `.env.example` with empty values), `data/`, or `dist/`.

## Environment Variables Inventory

| Variable | Sensitivity | Purpose |
|---|---|---|
| `SESSION_SECRET` | **Secret** | HMAC-SHA256 signing key for `stm_session`, `dx_admin_session`, `dx_oauth_state`, `dx_cart`, `dx_orders` (min 32 random bytes). |
| `ADMIN_TOKEN` | **Secret** | Static credential for `/admin` login and Bearer API access. |
| `GOOGLE_CLIENT_ID` | Public ID | Google OAuth 2.0 Client ID. |
| `GOOGLE_CLIENT_SECRET` | **Secret** | Google OAuth 2.0 Client Secret. |
| `GOOGLE_REDIRECT_URI` | Config | Optional explicit OAuth callback URL override. |
| `KV_REST_API_URL` / `UPSTASH_REDIS_REST_URL` | Config | Upstash / Vercel KV REST endpoint. |
| `KV_REST_API_TOKEN` / `UPSTASH_REDIS_REST_TOKEN` | **Secret** | Upstash / Vercel KV REST bearer token. |
| `TELEGRAM_BOT_TOKEN` | **Secret** | Telegram Bot API token for order alerts. |
| `TELEGRAM_CHAT_ID` | Config | Target Telegram chat ID for order alerts. |
| `ORDER_WEBHOOK_URL` | **Secret/Config** | HTTPS webhook URL for order alerts. |
| `ZALO_WEBHOOK_URL` | **Secret/Config** | HTTPS webhook URL for Zalo order alerts. |
| `ZALO_OA_ACCESS_TOKEN` | **Secret** | Zalo OA v3.0 access token (can also be set in KV via Admin). |
| `ZALO_USER_ID` | Config | Target Zalo user ID. |
| `RESEND_API_KEY` | **Secret** | Resend email API key. |
| `ORDER_NOTIFY_EMAIL` | Config | Destination email for order alerts. |
| `RESEND_FROM_EMAIL` | Config | Sender address for Resend emails. |
| `BANK_ID`, `BANK_ACCOUNT_NO`, `BANK_ACCOUNT_NAME`, `BANK_NAME` | Config | Public VietQR bank transfer details. |
