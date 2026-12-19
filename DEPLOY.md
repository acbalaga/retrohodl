# Deploying retrohodl.xyz to Cloudflare

The site is a Cloudflare **Pages** project (static `dist/` plus Pages Functions in `functions/`) and one small separate **Worker** that runs the daily price cron. They share one Workers KV namespace.

## 1. KV namespace (once)

```bash
npx wrangler kv namespace create PRICES_KV
```

Put the returned id in both `wrangler.jsonc` (Pages) and `workers/price-cron/wrangler.jsonc`, replacing `REPLACE_WITH_KV_NAMESPACE_ID`. In the Pages project, Settings > Bindings > add a KV namespace binding named `PRICES_KV` pointing at the same namespace (production and preview).

## 2. Pages project

Workers & Pages > Create > Pages tab > Connect to Git.

| Setting | Value |
|---|---|
| Repository | `acbalaga/retrohodl` |
| Production branch | `main` (must still exist; a deleted branch fails at "Cloning") |
| Framework preset | `Astro` (or `None`) |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Root directory | `/` (blank) |
| Environment variable (Production and Preview) | `NODE_VERSION` = `22.23.4` |

Pages picks up `functions/api/prices.ts` as `/api/prices` and reads `public/_headers` for the CSP. The build runs the copy check, the Vitest suite and `astro check` first, so a failing test blocks the deploy.

If the old Workers static-assets project named `retrohodl` still exists, move the custom domain to the new Pages project first (remove it from the Worker, then add it in Pages), then delete the Worker.

## 3. Cron Worker

```bash
cd workers/price-cron
npx wrangler deploy
```

It runs at 01:20 UTC daily and needs no secrets. To smoke-test: `npx wrangler dev --test-scheduled`, then `curl "http://localhost:8787/__scheduled?cron=20+1+*+*+*"`. Turning it off leaves the site working; the page shows "Data as of" with the last good date.

## 4. Custom domain

1. Pages project > Custom domains > Set up a domain: `retrohodl.xyz` and `www.retrohodl.xyz`.
2. Remove leftover `A`, `AAAA` and `CNAME` records for the apex or `www` pointing at a parking or forwarding host, and turn off registrar URL forwarding or parking.
3. Rules > Redirect Rules: if hostname equals `www.retrohodl.xyz`, redirect to `https://retrohodl.xyz${http.request.uri.path}`, status 301, **Preserve query string** on. Share links carry state in the query.
4. Wait for the certificate to show Active.

## 5. Web Analytics

Turn **on** Cloudflare Web Analytics for retrohodl.xyz (Analytics & Logs > Web Analytics). It is cookieless. Cloudflare injects `static.cloudflareinsights.com/beacon.min.js`, and the CSP in `public/_headers` allows exactly that script host and `cloudflareinsights.com` for the beacon request.

## Caching

`public/_headers` sets `Cache-Control: no-cache` on the HTML pages so browsers pick up new hashed assets after a deploy. `/_astro/*` is immutable for a year. `/data/prices/*` is cached for an hour. `/api/prices` sets `s-maxage=21600` (6 hours) and the Function also uses the edge cache API.

## Verify after a deploy

```bash
for u in / /what-if-i-held/ /calculator/ /lab/ /robots.txt "/api/prices?coin=btc"; do echo "== $u"; curl -sSI "https://retrohodl.xyz$u" | grep -iE "^HTTP|content-type|location|cache-control"; done
curl -s "https://retrohodl.xyz/api/prices?coin=btc" | head -c 120
```

- Pages return `200`; `/api/prices?coin=btc` returns JSON with `start`, `closes` and `asOf`; `?coin=bnb` returns `400`.
- `asOf` is yesterday (UTC) once the cron has run. If it is older, check the cron Worker's logs.
- `https://retrohodl.xyz/?dca_amt=500` redirects to `/calculator/?dca_amt=500` (old share links).
- The Network panel shows requests to `retrohodl.xyz` and `cloudflareinsights.com` only, and no API key.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Build fails at **Cloning** | The configured branch was deleted, or Root directory is set to a branch name. Set branch to `main`, Root to `/` |
| Build fails with an engine or version error | `NODE_VERSION` is not set. Set it to `22.23.4` for Production and Preview |
| Page loads unstyled; CSS and JS return `307` or `404` | The domain is partly answered by another server (leftover DNS records, registrar parking, or a Worker Route matching only `/`). Remove the old records and use a Pages custom domain |
| `/api/prices` returns the backfill only, `asOf` stuck | KV binding missing or the cron Worker is failing. Check the `PRICES_KV` binding and `wrangler tail` on the cron Worker |
| `/api/prices` returns 404 | Functions were not deployed. Confirm `functions/` is at the repo root and the project is a Pages project |
