# Deploying retrohodl.xyz to Cloudflare

One Cloudflare **Worker** named `retrohodl` does everything: it serves `dist/` as static assets, answers `GET /api/prices`, and runs the daily price cron. Config is `wrangler.jsonc`; the Worker code is `worker/index.ts`.

## 1. KV namespace (automatic)

Nothing to create by hand. `wrangler.jsonc` declares the `PRICES_KV` binding without an id, so the first `wrangler deploy` (4.45.0 or later) creates the namespace and links it to the Worker. Later deploys keep using it. The id is visible in the dashboard and is not written back to the repo.

To use an existing namespace instead, add its `"id"` to the binding.

## 2. Workers Builds project

Workers & Pages > Create > Import a repository, then:

| Setting | Value |
|---|---|
| Repository | `acbalaga/retrohodl` |
| Production branch | `main`. It must still exist; a deleted branch fails at "Cloning" |
| Root directory | `/` (blank). A folder path, not a branch name |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Build variable | `NODE_VERSION` = `22.23.4` |

The build runs the copy check, the Vitest suite and `astro check` first, so a failing test blocks the deploy. `wrangler deploy` also registers the cron trigger (`20 1 * * *`, daily 01:20 UTC) and the KV binding. No secrets are needed.

`run_worker_first` is set to `["/api/*"]`, so only the API runs Worker code. Pages and data files are served straight from assets and read `public/_headers` for the CSP and caching.

## 3. Custom domain

1. Worker > Settings > Domains & Routes > Add > **Custom domain** > `retrohodl.xyz`. Use a Custom domain, not a Route (a Route of `retrohodl.xyz/` covers only the root path).
2. Add `www.retrohodl.xyz` the same way.
3. Remove leftover `A`, `AAAA` and `CNAME` records for the apex or `www` pointing at a parking or forwarding host, and turn off registrar URL forwarding or parking.
4. Rules > Redirect Rules: if hostname equals `www.retrohodl.xyz`, redirect to `https://retrohodl.xyz${http.request.uri.path}`, status 301, **Preserve query string** on. Share links carry state in the query.
5. Wait for the certificate to show Active.
6. The `*.workers.dev` URL is not covered by the `*.pages.dev` noindex rule in `_headers`. Disable it under Settings > Domains & Routes, or treat it as private.

## 4. Web Analytics

Turn **on** Cloudflare Web Analytics for retrohodl.xyz (Analytics & Logs > Web Analytics). It is cookieless. Cloudflare injects `static.cloudflareinsights.com/beacon.min.js`; the CSP in `public/_headers` allows exactly that script host and `cloudflareinsights.com` for the beacon request.

## Local run and cron test

```bash
npm run build
npx wrangler dev --test-scheduled
curl "http://localhost:8787/api/prices?coin=btc" | head -c 120
curl "http://localhost:8787/cdn-cgi/handler/scheduled?cron=20+1+*+*+*"   # runs the cron once
```

Turning the cron off (remove the trigger, or disable it in the dashboard) leaves the site working: the page shows "Data as of" with the last good date.

## Caching

`public/_headers` sets `Cache-Control: no-cache` on the HTML pages so browsers pick up new hashed assets after a deploy. `/_astro/*` is immutable for a year. `/data/prices/*` is cached for an hour. `/api/prices` sets `s-maxage=21600` (6 hours) and the Worker also uses the edge cache API.

## Verify after a deploy

```bash
for u in / /what-if-i-held/ /calculator/ /lab/ /robots.txt "/api/prices?coin=btc"; do echo "== $u"; curl -sSI "https://retrohodl.xyz$u" | grep -iE "^HTTP|content-type|location|cache-control"; done
curl -s "https://retrohodl.xyz/api/prices?coin=btc" | head -c 120
```

- Pages return `200`; `/api/prices?coin=btc` returns JSON with `start`, `closes` and `asOf`; `?coin=bnb` returns `400`.
- `asOf` is yesterday (UTC) once the cron has run. If it is older, check the Worker's cron logs.
- `https://retrohodl.xyz/?dca_amt=500` redirects to `/calculator/?dca_amt=500` (old share links).
- The Network panel shows requests to `retrohodl.xyz` and `cloudflareinsights.com` only, and no API key.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Build fails at **Cloning** | The configured branch was deleted, or Root directory is set to a branch name. Set branch to `main`, Root to `/` |
| Build passes, **Deploy** step fails | `wrangler.jsonc` is missing from the branch, a KV `id` in it does not exist on the account, or the build's API token cannot create KV namespaces. The build log names which |
| Build fails with an engine or version error | `NODE_VERSION` is not set. Set it to `22.23.4` for Production and Preview |
| Page loads unstyled; CSS and JS return `307` or `404` | The domain is partly answered by another server (leftover DNS records, registrar parking, or a Worker Route matching only `/`). Remove the old records and use a Custom domain |
| `/api/prices` returns the backfill only, `asOf` stuck | KV binding wrong or the cron is failing. Check Worker logs for `price cron failures` |
