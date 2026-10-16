# RunCompare Frontend Handoff for Claude Code

Snapshot date: 2026-10-14 (Asia/Jerusalem)

> **Update 2026-10-14 (later the same day):** the Workout Details work in progress described below was accepted and committed as `4f3741e` (`feat(ui): simplify workout details analysis surface`) with updated source-contract tests and unit tests for `summarizeSupportingActuals`; `npm test` is 172/172 passing. Production debug logging (including a hardcoded personal email check) was removed in `a09f9af`. The rest of this snapshot is unchanged.

## How to read this snapshot

- **Verified** means observed in this repository or from a command run during this handoff.
- **Inferred** means a likely intent derived from the diff/history; confirm it with the owner before changing direction.
- **Not live-tested** means no browser, deployed frontend, backend, Garmin, AWS, Netlify, or real-account flow was exercised.

This handoff covers only `C:\Dev\runing-app-front`. No product code, Git staging, commits, deployments, backend state, or external services were changed.

## Immediate status

### Git snapshot before these handoff files were created

- **Verified:** branch `main` tracked `origin/main` with no reported ahead/behind divergence.
- **Verified:** HEAD was `33ea5d60938769896c2b5e9f34d088985b5a9417` (`style(ui): refine workout details mobile layout`, 2026-10-13).
- **Verified:** only one local branch (`main`) and one configured remote name (`origin`) were observed. The remote URL was intentionally not copied here.
- **Verified:** there were no staged changes.
- **Verified:** two pre-existing product files were modified:
  - `src/app/screens/WorkoutDetails.tsx`
  - `src/app/utils/workoutDetailsPresentation.ts`
- **Verified:** the product diff was 35 insertions and 111 deletions. Git also warned that LF may be replaced by CRLF in those two working-copy files; avoid line-ending churn.
- **Important:** the edits above predate this handoff and must be preserved. Their author/approval status is unknown.

After this documentation task, `CLAUDE.md` and `docs/HANDOFF.md` are expected to appear as new handoff files as well.

### Pre-existing work in progress

- **Verified:** `WorkoutDetails.tsx` removes the workout-step filter, chart/table toggle, pagination, and the detailed supporting-parts/extra-laps section. It now renders every Run group in the main table and shows a compact three-metric "Other workout summary."
- **Verified:** `workoutDetailsPresentation.ts` adds `summarizeSupportingActuals`, aggregating distance/time across non-Run groups and unassigned laps and deriving average pace.
- **Inferred:** this is an unfinished simplification of the Workout Details analysis surface.
- **Verified:** no corresponding test edits were present, and the current `npm test` result fails six source/markup assertions that still require the removed controls and supporting section.
- **Do not guess the resolution:** confirm whether the UI simplification is desired, then either update the implementation or update/add tests to match the approved behavior. Add direct unit coverage for `summarizeSupportingActuals` if it remains.

### Recent committed direction

| Commit | Date | Subject |
| --- | --- | --- |
| `33ea5d6` | 2026-10-13 | `style(ui): refine workout details mobile layout` |
| `34346d7` | 2026-10-13 | `feat(ui): redesign production workout details` |
| `7309baa` | 2026-10-11 | `style(poc): simplify workout details summary` |
| `920211d` | 2026-10-11 | `feat(poc): redesign workout details main set` |
| `4ed9626` | 2026-10-11 | `feat(ui): show run avg pace in athlete workouts` |

Recent history also includes workout source filtering, coach VDOT targets, actual Run pace display, coach navigation, and comparison-table work.

## Verified technology and commands

- Vite 6, React 18, TypeScript/TSX, Tailwind CSS 4, Material UI, Radix UI primitives, Axios, Recharts, Motion, and `vite-plugin-pwa`.
- npm lockfile version 3 is present. `package-lock.json` is the dependency lock source.
- The audit environment used Node `v24.15.0` and npm `11.12.1`; `package.json` does not declare an engines requirement.
- TypeScript options are strict and no-emit, but there is no standalone type-check package script.
- There is no lint script in `package.json`.

Standard workflow:

```powershell
npm ci
npm run dev
npm test
npm run build
npm run preview -- --host 0.0.0.0
```

The standalone regression script below is not part of `npm test`:

```powershell
node --test scripts/planningAssignmentsRegression.test.mjs
```

`npm test` enumerates test files explicitly and uses Node's test runner with `--experimental-strip-types`. A mix of pure helper tests and source-text/markup contract tests is used. A newly created test file will not run unless the package script is updated or the file is invoked separately.

## Verification performed during this handoff

### Automated

- **Ran:** `npm test`.
- **Result:** failed: 170 tests total, 164 passed, 6 failed, 0 skipped/cancelled.
- **Failing assertions:**
  1. `src/app/screens/planning-ui-copy.test.ts` — `workout table uses the full-width V2 Main Set layout`
  2. `src/app/screens/workout-comparison-table-poc.test.ts` — `keeps the comparison-table POC isolated while production uses the approved V2 layout`
  3. `src/app/screens/workout-details-summary-columns-ui.test.ts` — `real production groups drive repeat, non-repeat, pace, and actual mapping`
  4. same file — `supporting parts remain accessible below Main Set`
  5. same file — `Main Set and supporting sections are directly visible without section disclosures`
  6. same file — `filters, chart, pagination, and lap expansion remain available`
- **Interpretation:** the failures align with the pre-existing `WorkoutDetails.tsx` removals. They are not caused by these Markdown handoff files.
- **Ran:** `git diff --check` after creating the handoff files.
- **Result:** it reported `src/app/screens/WorkoutDetails.tsx:183: new blank line at EOF` in the pre-existing product diff, plus the already noted LF-to-CRLF warnings. The handoff did not alter that file.

### Not run or not verified

- `npm run build` was not run during this documentation-only handoff.
- The standalone planning assignment regression script was not run.
- No dev server, preview server, browser, responsive viewport, accessibility tool, API request, login, role flow, PWA install/update, Garmin connection, or deployed environment was exercised.
- Backend endpoint availability and DTO compatibility were not checked against the backend repository or a live API.

Do not describe the application as working based only on the static inspection or the 164 passing tests.

## Runtime architecture

### Entry and providers

1. `index.html` loads `src/main.tsx`.
2. `src/main.tsx` applies dark mode, registers the service worker, and renders `src/app/App.tsx`.
3. `App.tsx` nests `SessionProvider`, `CoachSessionProvider`, and `PlanningAuthProvider`, then mounts the router and install prompt.
4. `src/app/routes.tsx` owns BrowserRouter routes, shell/navigation, and protected/coach/owner guards.

### Route families

- Public/auth: `/login` (old `/welcome` links redirect there), Garmin connect/loading/success/error, and password change.
- Athlete: Home/dashboard, Workouts, Calendar, workout details, scheduled workout details, Compare, Weekly, Profile, and Settings.
- Coach/planning: dashboard, athletes, members, groups, templates, planned workouts, assignments, and athlete view.
- Owner: `/owner` and club/coach management UI.
- Development: `/dev`; the comparison table POC route is rendered only when `import.meta.env.DEV` is true.

Role selection is not a simple route prefix. It depends on authenticated role, global-owner status, active club, planning permissions, Garmin state, and forced password change. Preserve the helpers and guard behavior in `session-provider.tsx` and `routes.tsx` when changing navigation.

### Source layout

- `src/app/screens/`: page-level flows.
- `src/app/components/`: reusable domain UI; `components/ui/` contains general primitives.
- `src/app/api/`: HTTP client, wrappers, and frontend DTO contracts.
- `src/app/utils/`: formatting and presentation/domain helpers with many direct unit tests.
- `src/app/navigation/`: deterministic route-based back navigation.
- `src/styles/`: global imports, Tailwind source configuration, theme tokens, fonts, safe-area and overflow rules.
- `vite.config.ts` defines a custom `figma:asset/...` resolver targeting `src/assets/`; that directory was not present in this snapshot.

The active Vite entry is `src/main.tsx`. Files such as `src/index.js`, `src/App.js`, `src/App.test.js`, `src/setupTests.js`, and `src/reportWebVitals.js` look like an older Create React App scaffold and are not referenced by the current entry graph found during inspection. Treat them as cleanup candidates only, not safe-to-delete files, until a dedicated verification confirms no tooling depends on them.

## Frontend/backend integration

### HTTP and error handling

- `src/app/api/client.ts` reads only the `VITE_API_URL` key, strips a trailing slash, and configures a shared Axios client.
- Requests use `withCredentials: true`; when present, the access token stored by the frontend is also attached as a Bearer token.
- `toApiError` hides messages that look like AWS/internal exceptions, converts unsafe/server failures to generic copy, and appends a backend request ID when available.
- Use `src/app/api/runcompare.ts` for athlete/auth/profile/owner/Garmin calls and `src/app/api/coach.ts` for coach/planning calls. Keep DTOs synchronized with `contracts.ts` and `planning-contracts.ts`.

### API areas represented in code

- Auth/session: login, forgot password, current user, password change, bootstrap, logout.
- Athlete: dashboard, weekly target, combined planned/completed workout list, workout search/details, workout and weekly comparisons.
- Garmin: connection status, authorization start, disconnect. The browser receives an authorization URL from the backend; it does not call Garmin APIs directly.
- Profile/club/owner: profile and goal, image upload preparation, members, owner clubs, and club coaches.
- Planning: athletes, groups, templates, planned workouts, previews/assignments, reschedule/cancel/batch operations, Garmin send, and athlete planned-workout detail.

### Session and browser storage

The current frontend stores session-related values under these key names: `runcompare_access_token`, `runcompare_athlete_email`, `garmin_connected`, `runcompare_coach_email`, `runcompare_planning_club_id`, and `runcompare_planning_coach_email`. Never log or document stored values. Changes to this model require coordination with backend auth, logout, bootstrap, role routing, and security behavior.

### Contract source of truth

- The frontend code and backend implementation together are the effective contract; do not assume a frontend type proves the backend endpoint exists.
- The backend path documented by this project is `C:\Dev\running-app-lambda-aws`.
- `docs/frontend-integration.md` states the intended local-data-first and screen-shaped-response principles, but parts of its status matrix are stale: it marks Garmin connection status and comparison endpoints as planned/missing while the current frontend has wrappers and screens calling those endpoints.
- `AUTH_FLOW.md` still describes auth/session as mostly a local-storage bridge. Current code performs password login, stores an access token, calls `/api/auth/me`, loads profile context, and resolves backend role/club permissions. Use the document as history, not current proof.

## UI, styling, and PWA behavior

- The UI is intentionally dark and mobile-first. Tailwind/theme values live in `src/styles/`; icon semantic colors are centralized in `src/app/design/iconSemantics.ts`.
- App-level CSS reserves bottom-navigation/safe-area space and contains horizontal overflow globally. Feature changes must still be checked at 390 px and 360 px.
- `vite-plugin-pwa` generates `manifest.webmanifest`, auto-registers an updating service worker, claims clients, and checks registration for updates every minute while running.
- Hosting is Cloudflare Pages (see `CLOUDFLARE_DEPLOY.md`). Cache headers are in `public/_headers`; SPA fallback is built in (no top-level `404.html`), so there is no `_redirects` file.
- `public/manifest.json` also exists, while `index.html` points to `/manifest.webmanifest` generated from `vite.config.ts`. Avoid editing only one manifest source without verifying the generated result.
- PWA caching can make a stale client look like a code regression. During live QA, record the build version logged by `src/main.tsx`, verify service-worker refresh behavior, and retest after clearing/updating the installed app when appropriate.

## Documentation drift

- `README.md` is still the minimal Figma-export-era setup note and does not describe the present role-aware product architecture.
- `AUTH_FLOW.md` and parts of `docs/frontend-integration.md` lag the current code, as described above.
- `NETLIFY_DEPLOY.md` contains useful SPA/PWA deployment guidance, but its note that `dist` might still be tracked is currently stale: `git ls-files -- dist/**` returned no tracked files, and `/dist` is ignored.
- `guidelines/Guidelines.md` is an unfilled template, not an active project standard.

Update those documents in a separate, intentional documentation change after verifying the backend contract; do not silently rewrite historical claims while implementing unrelated UI work.

## Security/configuration issue requiring deliberate follow-up

- **Verified:** `.env` is tracked by Git. `.env.production.example` is also tracked. `.gitignore` ignores environment-specific variants but not the root `.env` file.
- The `.env` value was deliberately not read or copied into this handoff. Only the key name `VITE_API_URL` was inventoried.
- A `VITE_` value is bundled for browser use and must never be a secret, but tracking `.env` is still a configuration-leak risk and creates an unsafe precedent.
- Before removing or rewriting anything, audit the repository history privately for credentials or sensitive endpoints. If any credential has ever been committed, rotate/invalidate it first; history rewriting alone does not revoke it.
- With explicit approval, plan a coordinated change to stop tracking `.env`, add the appropriate ignore rule, retain a sanitized example file, and communicate any history rewrite/force-push impact to collaborators.
- No credential rotation, history rewrite, untracking, ignore change, or environment edit was performed in this handoff.
- **Update 2026-10-14:** `.env` is no longer tracked and is ignored; `.env.example` holds the key for local setup, and Netlify provides `VITE_API_URL` at build time. The history only ever held `VITE_API_URL` (three commits, no credentials), so no rotation or history rewrite is needed. After pulling this change, recreate a local `.env` from `.env.example`, because Git removes the formerly tracked file.

## Known risks and next decisions

1. **Resolve the Workout Details work in progress.** Confirm the desired UX; bring implementation and source-contract tests back into agreement; add direct tests for the new supporting-summary helper; then run the full suite.
2. **Run the full verification ladder after code is settled.** `npm test`, `npm run build`, the standalone regression script if relevant, then live checks at 390 px and 360 px across affected roles.
3. **Verify cross-repository contracts.** Check the backend controller/DTO/auth implementation before modifying API wrappers or declaring an endpoint supported.
4. **Handle the tracked `.env` separately and safely.** Treat rotation and any history rewrite as an explicit security/release operation.
5. **Reconcile stale docs.** Refresh README/auth/integration/deploy claims only after static and live verification.
6. **Be careful with source-text tests.** They intentionally pin important UI structure, but they are brittle. Prefer behavioral unit tests for helpers and maintain explicit structural assertions only for agreed contracts.
7. **Do not confuse build success with live readiness.** Garmin OAuth, role/club isolation, PWA update behavior, mobile layout, backend errors/request IDs, and deployed CORS still require live testing.

## Definition of a clean continuation

Before handing this frontend off again, report:

- exact files changed and whether any pre-existing edits were preserved;
- `git status --short --branch` and relevant diff summary;
- exact automated commands and pass/fail counts;
- browser widths and role flows tested live;
- backend/API behavior verified versus merely inferred;
- build/deploy status, with no deploy unless explicitly approved;
- remaining risks, especially secrets/configuration, PWA cache, auth, and untested cross-repository behavior.
