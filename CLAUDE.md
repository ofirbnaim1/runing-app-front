# Ofir's Running Club Frontend — Claude Code Instructions

**The app has one name: Ofir's Running Club** (`DEFAULT_APP_NAME` in `src/app/brand.ts`). "RunCompare" is only an old internal code name that survives in identifiers (file names, storage keys). Never write it in anything a person reads: UI text, file names a user downloads, reports, sketches, page titles, messages to the owner.

The owner's standing rules for both repositories live in the backend repository and load here too:
@C:/Dev/running-app-lambda-aws/docs/claude/rules.md
@C:/Dev/running-app-lambda-aws/docs/claude/rules-training.md

The rules in this file are mandatory. Consult `docs/agents.md` when a task needs the detailed project roles, sequencing, product invariants, release discipline, or prompt templates. Read `docs/HANDOFF.md` when starting maintenance, feature, release, or cross-repository work; it is a dated snapshot, so verify it against Git before relying on it.

## Repository scope

- This repository is the React/Vite/PWA frontend of the app Ofir's Running Club.
- The cooperating backend is the sibling repository documented as `C:\Dev\running-app-lambda-aws`.
- Keep frontend and backend changes separate. When an API contract must change, inspect both repositories and state which side is unverified.
- Never call Garmin directly from the browser. The frontend talks only to the app's backend.

## Start every task safely

1. Run `git status --short --branch` and inspect relevant diffs before editing.
2. Preserve all pre-existing local changes; never reset, discard, stage, or reformat them without explicit approval.
3. Read the nearest implementation, API contract, tests, and relevant docs before proposing a change.
4. Treat `.env` and all credentials/tokens as sensitive. Never print, copy, commit, or document their values.
5. Commit every completed change locally (one focused commit per logical change, after `npm test` and `npm run build`). Do not push, deploy, change production/test data, add dependencies, or trigger external side effects without explicit approval — pushing `main` triggers a Cloudflare Pages production deploy (`.github/workflows/deploy-cloudflare.yml`).

## Architecture map

- Runtime entry: `index.html` -> `src/main.tsx` -> `src/app/App.tsx`.
- Routing and role guards: `src/app/routes.tsx`.
- Auth/session and role resolution: `src/app/session-provider.tsx`, `src/app/session.ts`, `src/app/planning-auth-provider.tsx`, and `src/app/planning-session.ts`.
- HTTP client and safe error conversion: `src/app/api/client.ts`.
- Athlete/owner API wrappers and DTOs: `src/app/api/runcompare.ts` and `src/app/api/contracts.ts`.
- Coach/planning API wrappers and DTOs: `src/app/api/coach.ts` and `src/app/api/planning-contracts.ts`.
- Page-level UI: `src/app/screens/`; shared UI: `src/app/components/`; primitives: `src/app/components/ui/`.
- Shared presentation/business helpers: `src/app/utils/`.
- Global styling and tokens: `src/styles/`.
- PWA configuration: `vite.config.ts`, `src/registerSW.ts`, and `public/`.

## Implementation rules

- Preserve the project invariants: exactly one global owner, at most one club per user, and no cross-club data access. The owner may also have a coach workspace.
- Completed Garmin history must remain visible when planning data is empty/unavailable; `reconnect_required` must not hide already stored workouts.
- Preserve Athlete, Coach/Admin, Owner, forced-password-change, and club/planning permission routing.
- Use the existing API modules and typed contracts; do not scatter ad-hoc HTTP calls through screens.
- Keep `VITE_API_URL` as the API base URL source. Do not hard-code environment-specific endpoints in product code.
- Convert request failures through `toApiError`; never expose raw backend, AWS, stack, table, role, path, or credential details. Retain safe request IDs for support when supplied.
- Keep screen states explicit: loading, empty, error, disconnected/reconnect-required, and syncing/stale where applicable.
- Keep server-owned aggregation, Garmin lifecycle decisions, authorization, and club isolation out of the browser.
- Reuse existing components, Tailwind/theme tokens, date/pace formatters, navigation helpers, and workout-origin helpers.
- UI wording, one milky Card, one dropdown, RTL, dvh/safe-area and process rules live in `docs/ui-conventions.md` (mandatory for any UI change).
- Avoid unrelated cleanup, especially legacy-looking files, unless usage has been proved and cleanup is requested.
- New dependencies require explicit approval and a clear reason.

## Tests and responsive quality

- Add behavior-focused tests for changed helpers and flows.
- Many current UI tests assert source strings/markup. If intentional markup changes invalidate them, update those assertions in the same change rather than weakening coverage.
- `npm test` runs an explicit file list. Add new test files to the script or explain why they are invoked separately.
- Run `npm test` and `npm run build` before declaring code work complete.
- For UI changes, live-check 390 px and 360 px widths, keyboard/accessibility behavior, and page-level horizontal overflow.
- Exercise Athlete, Coach, and Owner paths when the changed behavior is role-sensitive.
- Clearly separate static inspection, automated checks, and live/browser verification in the report.

## Standard commands

```powershell
npm ci
npm run dev
npm test
npm run build
npm run preview -- --host 0.0.0.0
```

The standalone planning assignment regression check is not currently included in `npm test`:

```powershell
node --test scripts/planningAssignmentsRegression.test.mjs
```

There is currently no package script for linting or a standalone TypeScript type-check. Do not invent a passing check; report exactly what was run.

## Documentation discipline

- `docs/HANDOFF.md` records current repository state and known gaps; refresh it at meaningful handoffs.
- `docs/frontend-integration.md`, `AUTH_FLOW.md` and `README.md` contain useful history but may lag implementation. Verify claims against code and the backend.
- Never put secret values, access tokens, passwords, private URLs, or temporary credentials in documentation.
