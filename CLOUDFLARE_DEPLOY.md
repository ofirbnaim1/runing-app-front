# Cloudflare Pages Deploy

The frontend is a static Vite/PWA build served by Cloudflare Pages. The backend stays on AWS (API Gateway + Lambda); Cloudflare only hosts the files in `dist`.

- Production URL: `https://running-app1.pages.dev`
- Pages project: `running-app1` (Direct Upload project, deployed by GitHub Actions)
- Workflow: `.github/workflows/deploy-cloudflare.yml`

## How deploys happen

| Trigger | Result |
|---|---|
| Push to `main` | `npm ci`, `npm test`, `npm run build`, then a production deploy |
| Pull request from this repository | Same checks, then a preview deploy at `https://<branch>.running-app1.pages.dev` |
| Actions tab → *Run workflow* | Manual deploy of the selected branch |

A failed test or build stops the deploy, so production never receives a broken build.

## Repository configuration (GitHub → Settings → Secrets and variables → Actions)

| Name | Kind | Value |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | Secret | Cloudflare API token with **Account → Cloudflare Pages → Edit** |
| `CLOUDFLARE_ACCOUNT_ID` | Secret | Cloudflare account ID |
| `VITE_API_URL` | Variable | `https://<api-id>.execute-api.<region>.amazonaws.com/Prod` |
| `VITE_TERMS_URL`, `VITE_PRIVACY_URL` | Variable (optional) | Legal page URLs once published |

`VITE_*` values are compiled into the public bundle, so they are variables, not secrets.

## SPA routing and caching

- Cloudflare Pages serves `index.html` for unknown paths when the build has no top-level `404.html`, so deep links such as `/workouts` work on refresh. Do not add a `/* /index.html 200` `_redirects` rule; Pages flags it as an infinite loop and ignores it.
- `public/_headers` keeps `index.html`, `sw.js` and the manifest uncached and `assets/*` immutable. Cloudflare reads the same format Netlify did.

## Backend values that must match the frontend origin

In the backend stack (`GarminLambdaStack`, `serverless.template`):

- `FrontendBaseUrl` — origin used in password-reset/invite links and Garmin redirects back to the app.
- `FrontendAllowedOrigins` — CORS allow-list; must contain the production origin.
- The profile-image S3 bucket CORS (`cors-profile-images.json`) must contain the production origin.

If a custom domain is added later, add it to both allow-lists first, then switch `FrontendBaseUrl`.

## Moving hosts: what users notice

A new origin is a new browser site. Installed PWAs, local storage (remembered email, client id) and web-push subscriptions belong to the old origin, so users reinstall the app and re-enable notifications once.
