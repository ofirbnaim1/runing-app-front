# RunCompare Frontend-Backend Integration

## Purpose
This document defines the intended integration contract between the React frontend and the Lambda backend.
It replaces the previous mock-only flow and establishes a local-data-first model:

- the frontend talks only to the RunCompare backend
- the backend is the source of truth for Garmin connection state and persisted workouts
- Garmin is never queried directly by the frontend
- screens should prefer one screen-shaped backend call over several small calls

## Screen Support Matrix

| Screen | Backend dependency | Current contract status |
| --- | --- | --- |
| Welcome | none | implemented in frontend only |
| Login | local email capture now, backend auth later | partial |
| ConnectGarmin | Garmin connect start endpoint | partial |
| GarminLoading | Garmin connection status polling | design target |
| GarminSuccess | connection status confirmation | design target |
| GarminError | no backend dependency, optional status read | design target |
| Home | dashboard aggregate endpoint | implemented |
| Workouts | local workout list/search endpoint | implemented |
| WorkoutDetails | workout details endpoint | implemented |
| WorkoutComparison | comparison aggregate endpoint | missing |
| WeeklyComparison | weekly comparison aggregate endpoint | missing |
| Coach | cohort/coaching endpoint | missing |
| DevTools | optional debug/session endpoints | partial |

## Integration Principles

### 1. Local-first
All workout list, workout details, dashboard, and future comparison screens must use locally persisted data in DynamoDB.
Garmin should be involved only for:

- OAuth connect/disconnect
- initial backfill / targeted retrieval
- incoming activity webhooks

### 2. Screen-shaped responses
The backend should return DTOs that match screen needs closely enough that the frontend performs only presentational mapping.

### 3. Stable frontend contract
Public API fields should use:

- stable ids
- ISO 8601 dates/timestamps for new fields
- consistent naming
- explicit pagination envelopes for list-style endpoints

Legacy date fields may remain temporarily for backward compatibility, but the frontend should prefer ISO fields.

### 4. Minimal API calls per screen
- Home: 1 call
- Workouts: 1 call to fetch list, then local UI filtering when practical
- WorkoutDetails: 1 call
- Comparison screens: 1 aggregated call per screen

## Current Implemented Contracts

### Dashboard
`GET /api/dashboard/home?athleteEmail=<email>&range=this-week|last-week|this-month`

Returns:
- current period metrics
- comparison period metrics
- daily mileage series
- recent workouts
- sync state
- insight text

### Workouts list/search
`GET /api/workouts?athleteEmail=<email>&activityId=<id>&workoutName=<name>&date=<yyyy-MM-dd>&dateFrom=<yyyy-MM-dd>&dateTo=<yyyy-MM-dd>`

Notes:
- no filters means "list my workouts"
- response is paginated in structure, even if current backend returns all items in one page
- frontend should prefer `activityDate`

### Workout details
`GET /api/workouts/{activityId}?athleteEmail=<email>`

Returns:
- summary
- splits
- laps

## Planned Contracts Not Yet Implemented

### Garmin connection status
Target endpoint:
`GET /api/garmin/connection-status?athleteEmail=<email>`

Purpose:
- drive GarminLoading / GarminSuccess / GarminError
- surface `connected`, `syncStatus`, and `initialBackfillCompleted`

### Workout comparison
Target endpoint:
`POST /api/comparisons/workouts`

Body:
- athleteEmail
- workoutIds[]

Returns:
- comparison-ready metrics
- split progression series
- lap/step comparison summary
- backend-generated insights

### Weekly comparison
Target endpoint:
`POST /api/comparisons/weekly`

Body:
- athleteEmail
- periods[]

Returns:
- weekly totals
- deltas
- trend series
- comparison insights

### Coach
Target endpoint:
`GET /api/coach/groups?athleteEmail=<email>&workoutType=<type>`

This remains a future feature and should not block workout integration.

## Frontend State Model

### Session state
Current frontend session state is local-only:

- `runcompare_athlete_email`
- `garmin_connected`

This is acceptable for current development, but should later be replaced by backend-managed session/auth.

### Query state
Use cached API responses per screen:

- dashboard cache by `range`
- workouts cache by `athleteEmail`
- workout details cache by `activityId`

### Error model
Each screen must distinguish:

- loading
- empty
- error
- disconnected Garmin
- stale/syncing

## Frontend Rules

The frontend MAY do:
- formatting
- chart mapping
- local filter UX on already-fetched lists
- route/state orchestration

The frontend MUST NOT do:
- Garmin business logic
- backfill lifecycle decisions
- sync status inference from raw workout data
- heavy aggregation for comparison screens when a backend aggregate endpoint exists

## Validation Expectations

Before connecting a screen, verify:

1. backend endpoint exists
2. DTO shape is documented
3. loading/empty/error states are defined
4. the response uses local persisted data
5. the screen does not require multiple avoidable API calls
