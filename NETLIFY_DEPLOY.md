# Netlify Deploy

> **Superseded (2026-10-16):** the frontend now deploys to Cloudflare Pages. See `CLOUDFLARE_DEPLOY.md`. This file is kept for history.

## 1. Purpose

This is the first HTTPS deployment guide for testing RunCompare as a mobile-installable PWA on real Android and iPhone devices, without publishing to the App Store or Google Play.

The goal is to:

- host the React/Vite frontend over HTTPS
- verify the Garmin redirect flow against a real frontend URL
- test Add to Home Screen / installed PWA behavior on mobile

## 2. Netlify setup

Create a new Netlify site for this repository and use these settings:

- Build command: `npm run build`
- Publish directory: `dist`

Set this environment variable in Netlify:

- `VITE_API_URL=https://h9wnw55awd.execute-api.eu-central-1.amazonaws.com/Prod`

## 3. SPA routing

This repo already includes `public/_redirects` with:

```txt
/*    /index.html   200
```

This is required because the app uses React BrowserRouter-style routing and deep links must not return `404` when refreshed directly.

Examples of routes that need SPA fallback:

- `/login`
- `/workouts`
- `/workout-details`
- `/garmin-loading`
- `/garmin-error`

Without the rewrite, loading one of those URLs directly in Netlify would request a physical file instead of returning the SPA entry page.

## 4. Backend values to update after Netlify gives a URL

After Netlify provides a stable HTTPS frontend URL, update backend configuration to use that exact origin:

- `Frontend_BaseUrl=https://<your-netlify-site>`
- `Frontend_AllowedOrigins=https://<your-netlify-site>`

If you later use both the Netlify site URL and a custom domain, `Frontend_AllowedOrigins` should include both exact origins, comma-separated.

Example:

```txt
Frontend_AllowedOrigins=https://your-site.netlify.app,https://app.example.com
```

## 5. Garmin redirect note

Changing the frontend URL does **not** necessarily require changing `Garmin_RedirectUri`.

`Garmin_RedirectUri` only needs to change if the **backend callback URL** changes.

However, `Frontend_BaseUrl` **does** need to change after the Netlify site URL is known, because the backend redirects users back to frontend routes such as:

- `/garmin-loading`
- `/garmin-error`

after the Garmin callback completes.

## 6. Android test checklist

- Open the Netlify HTTPS URL in Chrome
- Login
- Verify API calls work
- Start Garmin connect flow
- Verify redirect back to the app
- Install app / Add to Home Screen
- Launch from the home screen
- Test refresh / deep link on `/workouts`

## 7. iPhone test checklist

- Open the Netlify HTTPS URL in Safari
- Login
- Verify API calls work
- Start Garmin connect flow
- Verify redirect back to the app
- Use Share → Add to Home Screen
- Launch from the home screen
- Confirm the app opens in standalone-like mode
- Test refresh / deep link
- Re-test login / session because Safari may behave differently with cross-site cookies

## 8. Remaining cleanup

- `dist` is now ignored, but some `dist` files may still be tracked in git
- To stop tracking `dist` later, after approval, run:

```bash
git rm -r --cached dist
```

Do not run that command yet unless explicitly approved.

## 9. Final note

After the first Netlify deploy works, the next step is to update backend config and then test mobile PWA behavior on real Android and iPhone devices.
