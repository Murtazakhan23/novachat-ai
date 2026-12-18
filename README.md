# NovaChat AI
**A New Light in AI Conversations**
Created & Developed by **Mustafa Khan** (Creator & Developer of NovaChat AI) - TikTok **@iem_mk23**
Copyright (c) 2026 NovaChat AI

A full-stack AI chat app: React + Vite frontend, Node/Express API, SQLite database. OpenAI, Google Gemini and Anthropic Claude. Installable as an app (PWA) on PC and mobile.

## Features
- Chat with streaming answers, stop, regenerate, edit, copy, Markdown and code blocks, 7 AI modes, model picker
- Accounts: sign up, login, logout, forgot/reset password, email verification, Google login, profile editing
- Chat history in the database (rename, pin, delete, search, automatic titles, available on every device)
- File uploads (PDF, TXT, DOCX, images) with preview, document Q&A and image understanding
- Voice input (microphone) and read-aloud; web search with source links
- Free and Premium plans with usage limits, plan comparison, subscription status, billing history
- Admin dashboard (users, search, suspend/activate, usage, subscriptions, requests, app settings, activity log)
- PWA: install button, app icons, splash, offline page

## 1. Quick start on your PC
1. Install **Node.js 20 or newer** (https://nodejs.org).
2. In this folder run: `npm install`
3. Copy `.env.example` to `.env` and put in at least one AI key (`OPENAI_API_KEY`, `GEMINI_API_KEY` or `ANTHROPIC_API_KEY`). Add `ADMIN_EMAILS=your@email.com` to get the admin dashboard.
4. Run `npm run dev` and open http://localhost:5173
5. Sign up. Without SMTP, the verification link is printed in the terminal: open it in your browser. (Admins need a verified email.)

The database is created automatically in `data/` on first start. There is nothing else to install or set up.

## 2. Environment variables (`.env`)
| Variable | Purpose |
|---|---|
| `OPENAI_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY` | AI providers (set at least one). Keys stay on the server |
| `OPENAI_MODELS`, `GEMINI_MODELS`, `ANTHROPIC_MODELS` | Optional model lists (comma separated) |
| `PREMIUM_MODELS` | Models only Premium users can use |
| `APP_URL` | Public address of the app (use `https://...` in production; controls secure cookies and email links) |
| `PORT` | API port (default 3001) |
| `ADMIN_EMAILS` | Emails that become admins (must be verified) |
| `SMTP_HOST/PORT/USER/PASS`, `MAIL_FROM` | Email sending (otherwise links print in the console) |
| `GOOGLE_CLIENT_ID` | Enables "Continue with Google" |
| `TAVILY_API_KEY` | Better web search (otherwise a basic DuckDuckGo lookup) |
| `FREE_DAILY_LIMIT` | Default free messages per day (admins can change limits in the dashboard) |
| `REQUIRE_VERIFIED` | `true` = users must verify email before chatting |
| `TRUST_PROXY` | `1` when running behind nginx or a hosting proxy |
| `JWT_SECRET`, `DATA_DIR` | Optional secret and data folder |

## 3. Database
SQLite file `data/novachat.db` (uploads in `data/uploads/`). Tables and upgrades from Part 2 are created automatically at startup (`server/schema.js`). Backup: `npm run backup` (safe while running) and copy `data/uploads/`. Make an admin from the terminal: `npm run make-admin -- someone@example.com`.

## 4. Scripts
`npm run dev` (API + app) · `npm run build` · `npm start` (production, serves app and API on port 3001) · `npm test` (unit tests) · `npm run smoke` (end-to-end test against a running server) · `npm run backup` · `npm run make-admin`

## 5. Build and run in production
```
npm install
npm run build
NODE_ENV=production npm start        # Windows PowerShell: $env:NODE_ENV="production"; npm start
```
Open http://localhost:3001. The server serves the built frontend, the API and the PWA files.

## 6. Deployment
Use a host that gives you a **persistent disk** (SQLite needs one). Static-only hosts (Netlify, Vercel) cannot run the backend by themselves: for Netlify + Render see **DEPLOY.md** (`netlify.toml` proxies `/api/*` to the backend). Always use **HTTPS** (required for install, microphone and secure cookies).
- **VPS (Ubuntu)**: install Node 20, copy the project to `/opt/novachat-ai`, `npm install && npm run build`, fill `.env` (`APP_URL=https://chat.example.com`, `TRUST_PROXY=1`), use `deploy/novachat.service` (systemd) and `deploy/nginx.conf` (nginx + certbot). Keep `proxy_buffering off` so answers stream.
- **Docker**: `docker compose up -d --build` (uses `.env`, stores data in `./data`).
- **Render / Railway / Fly.io**: create a web service from this folder (build `npm install && npm run build`, start `npm start`), attach a persistent disk mounted at `data` (or set `DATA_DIR`), add the env vars above.
After deploying: sign up with your admin email, verify it, open **Admin Dashboard** from the sidebar.

## 7. Plans and payments
Free and Premium limits are enforced on the server (messages, uploads, file size, web searches, conversation memory, advanced models) and editable by admins. **No payment provider is integrated**, so nothing is charged. "Upgrade" sends a request that an admin approves; the billing history shows plan changes. To take real payments later, add a provider (for example Stripe Checkout + webhook) that calls `setPlan()` in `server/plans.js`.

## 8. Security summary
Passwords hashed (bcrypt), httpOnly SameSite cookies, CSRF header check, API keys server-side only, zod validation on every route, rate limits (global, login per account, chat, uploads, admin), per-user data isolation, content-checked uploads stored under random names and served only to their owner, admin routes checked on every request (role + verified email), suspended users are signed out, security headers and CSP (helmet), admin cannot read chat content.

## 9. Testing
- `npm test`: 18 unit tests (AI adapters for all three providers incl. streaming and errors, web search parsing, database migration from Part 2, plan limits and usage, admin statistics, SQL-injection-safe user search).
- `npm run smoke`: 50+ end-to-end checks (accounts, settings, chat history, search, data isolation, uploads and rejects, plans, admin protection). Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` to include admin checks.
- Real AI answers, email sending, Google login and installing the PWA depend on your own keys, SMTP and browser, so test those once after setup.

## 10. Troubleshooting
- "Cannot reach the server": the API is not running (`npm run dev`).
- AI error "key rejected" or "not configured": check the key in `.env` and restart.
- Microphone blocked: allow it in the browser's site settings (needs HTTPS or localhost; voice input works best in Chrome/Edge/Safari).
- Install button missing: the browser must support PWAs and the site must use HTTPS (or localhost); on iPhone use Share > Add to Home Screen.
- No streaming behind a proxy: disable proxy buffering (see nginx.conf).
