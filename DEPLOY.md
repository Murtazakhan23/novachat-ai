# Deploying NovaChat AI (Netlify + backend)

**Why "Cannot reach the server" appeared:** Netlify only hosts static files. NovaChat's API, accounts,
SQLite database and uploads need a running Node server, which was not deployed anywhere, so every
`/api/...` call on your Netlify site failed. The fix is two parts:

1. **Backend** (Node server + database + your API key) runs on Render (or any Node host with a persistent disk).
2. **Frontend** stays on Netlify. `netlify.toml` forwards `/api/*` to the backend, so the browser still talks to ONE address and login cookies work.

## Step 1: Get an API key (Gemini is the easy start)
- Gemini (free tier): https://aistudio.google.com -> "Get API key" -> "Create API key".
- Claude (paid): https://console.anthropic.com -> Billing (add credit) -> "API Keys" -> "Create key".

## Step 2: Put the project on GitHub
Create a private repository and upload the project folder contents. `.gitignore` already excludes
`node_modules`, `dist`, `data` and `.env`. Never upload a `.env` file.

## Step 3: Deploy the backend on Render
1. https://render.com -> New -> **Blueprint** -> pick your repo (it reads `render.yaml`).
2. When asked, paste your key into `GEMINI_API_KEY` (and/or `ANTHROPIC_API_KEY`) and set `ADMIN_EMAILS` to your email.
3. Keep the **Starter** plan: SQLite needs the persistent disk, and the free plan has none (data would be lost).
4. Deploy. When it is live, open `https://YOUR-SERVICE.onrender.com/api/health`. You should see `{"ok":true}`.

Keys live ONLY in Render's Environment tab. They are never in the frontend or in GitHub.

## Step 4: Point Netlify at the backend
1. Open `netlify.toml` and replace `https://YOUR-BACKEND.onrender.com` with your real Render address. Commit.
2. Netlify -> your site -> Deploys. (Or Add new site -> Import from Git -> same repo.) Build command `npm run build`, publish directory `dist` (already in netlify.toml).
3. After the deploy finishes, hard-refresh your site (the old version is cached by the service worker).

## Step 5: Test
Open your Netlify address, sign up, check the verification link in Render's Logs (until SMTP is set), send a message.
Make yourself admin: set `ADMIN_EMAILS`, verify your email, redeploy.

## Notes
- If long AI answers get cut off when using the Netlify address, use your Render address directly. It serves the full app by itself.
- Change models any time with `GEMINI_MODELS`, `ANTHROPIC_MODELS` in Render's environment.
