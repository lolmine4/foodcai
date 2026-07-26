# FOODCAI — Deployment

**FOODCAI — AI-powered Nutrition Tracker**

## Architecture in one paragraph

FOODCAI is a Vite/React SPA served by a Node origin server (`server.mjs`). The
server owns every `/api/*` route, which is what keeps the OpenRouter API key out
of the browser. It also uses `node:sqlite` (`data/nutrition.db`) to store AI
settings and response caches. Food, weight and goal data live in Supabase when
`SUPABASE_URL` / `SUPABASE_ANON_KEY` are set, and in the same SQLite file when
they are not.

That means **the app needs a Node runtime with a writable disk.** See the
platform matrix below before picking a host.

## Platform matrix

| Platform | Frontend | `/api/*` | Verdict |
|---|---|---|---|
| Render / Railway / Fly.io | ✅ | ✅ | **Recommended.** `render.yaml` included. Runs unchanged. |
| Docker (any host) | ✅ | ✅ | **Recommended.** `Dockerfile` included. Mount a volume at `/app/data`. |
| Vercel | ✅ static | ⚠️ proxy | Frontend only. Set the API proxy in `vercel.json`. |
| Netlify | ✅ static | ⚠️ proxy | Frontend only. Set the API proxy in `netlify.toml`. |
| Cloudflare Pages | ✅ static | ❌ | `_redirects` gives SPA routing, but Pages cannot proxy `/api/*` to an external origin — you would need a Pages Function. |

Vercel, Netlify and Cloudflare Pages are static + serverless hosts. They cannot
run `server.mjs` as-is: it calls `server.listen()` and opens a SQLite file at
import time, and their function filesystems are ephemeral. Deploy the Node
server somewhere from the top two rows and point the static host at it.

## Option A — single origin (recommended)

Everything on one host, no CORS, no proxy.

```bash
docker build -t foodcai .
docker run -p 5173:5173 --env-file .env -v foodcai-data:/app/data foodcai
```

Or on Render: connect the repo, `render.yaml` is picked up automatically. Set the
secret env vars in the dashboard.

## Option B — split (static frontend + Node API)

1. Deploy `server.mjs` to a Node host (Option A) and note its origin.
2. In `vercel.json` or `netlify.toml`, replace `https://YOUR-API-HOST` with it.
3. Set build-time env vars on the static host so Supabase auth works without
   calling `/api/client-config`:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`

The proxy rewrite keeps the browser on one origin, so **no CORS headers are
needed** — the server does not send any.

## Environment variables

Server-side only (never exposed to the browser):

| Variable | Required | Notes |
|---|---|---|
| `OPENROUTER_API_KEY` | for AI | Operator-wide fallback. Users may also save their own key in Settings. |
| `OPENROUTER_SITE_URL` | no | Sent as `HTTP-Referer` to OpenRouter. |
| `OPENROUTER_APP_NAME` | no | Defaults to `FOODCAI`. |
| `SUPABASE_URL` | for cloud | Omit for single-user local mode. |
| `SUPABASE_ANON_KEY` | for cloud | Anon key only — never the service-role key. |
| `PORT` / `HOST` | no | Default `5173` / `0.0.0.0`. Most hosts inject `PORT`. |

Build-time, exposed to the browser (static-host deploys only):
`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. Both are public by design —
Supabase row-level security is what protects the data.

**Never set `SUPABASE_SERVICE_ROLE_KEY` or any `VITE_OPENROUTER_*` variable.**

## Pre-flight checklist

- [ ] `npm run build` succeeds
- [ ] `/api/health` returns `{"ok":true}`
- [ ] `OPENROUTER_API_KEY` set server-side, absent from the client bundle
- [ ] Supabase row-level security enabled on `food_entries`, `weight_entries`,
      `nutrition_settings`
- [ ] Supabase Auth redirect URLs include the production origin
- [ ] Persistent volume mounted at `data/`
- [ ] Hard refresh on a deep path returns the app, not a 404
- [ ] PWA installs and the manifest resolves
