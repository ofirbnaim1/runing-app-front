# Authentication and Garmin Connection Flow

## Current Development Model

The current frontend still uses lightweight local storage state for development:

- `runcompare_athlete_email`
- `garmin_connected`

This is only a development bridge while the backend/frontend contract is being aligned.

The real source of truth for Garmin connection is the backend.

## Target Screen Flow

### 1. Welcome
- user lands on `/welcome`
- CTA sends user to `/login`

### 2. Login
- user enters email
- frontend stores `runcompare_athlete_email`
- user moves to `/connect-garmin`

### 3. ConnectGarmin
- frontend reads stored athlete email
- frontend opens:
  - `GET /api/garmin/connect/start?athleteEmail=<email>&requestHistoricalExport=true`
- browser is redirected to Garmin

### 4. Garmin callback
- Garmin redirects to backend callback
- backend saves:
  - tokens
  - Garmin user id
  - permissions
  - historical export flag
- backend starts initial backfill if needed

### 5. GarminLoading
The frontend should eventually poll a backend status endpoint and wait for one of:

- connected + syncing
- connected + ready
- error

### 6. GarminSuccess
Shown when:
- Garmin connection exists
- backend confirms usable connected state

### 7. GarminError
Shown when:
- OAuth failed
- callback failed
- connection state is invalid

## Important Notes

### What is implemented now
- backend connect/start
- backend callback
- backend disconnect
- backend ingestion and local workout persistence

### What is still a frontend bridge
- local route protection using `garmin_connected`
- mock email/session storage

### What should replace the bridge later
- backend-driven session/auth state
- backend connection status endpoint for GarminLoading/GarminSuccess/GarminError

## Route Protection Guidance

For current development, protected routes may continue using:
- `garmin_connected === "true"`
- `runcompare_athlete_email` exists

Longer-term, route protection should be based on a real backend session or authenticated user context.
