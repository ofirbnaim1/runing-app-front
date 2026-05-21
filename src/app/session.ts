const ATHLETE_EMAIL_KEY = 'runcompare_athlete_email';
const GARMIN_CONNECTED_KEY = 'garmin_connected';
const COACH_EMAIL_KEY = 'runcompare_coach_email';
const ACCESS_TOKEN_KEY = 'runcompare_access_token';

export function getAthleteEmail() {
  return localStorage.getItem(ATHLETE_EMAIL_KEY)?.trim() ?? '';
}

export function setAthleteEmail(email: string) {
  localStorage.setItem(ATHLETE_EMAIL_KEY, email.trim());
}

export function setGarminConnected(connected: boolean) {
  if (connected) {
    localStorage.setItem(GARMIN_CONNECTED_KEY, 'true');
    return;
  }

  localStorage.removeItem(GARMIN_CONNECTED_KEY);
}

export function isGarminConnected() {
  return localStorage.getItem(GARMIN_CONNECTED_KEY) === 'true';
}

export function isFrontendAuthenticated() {
  return Boolean(getAthleteEmail());
}

export function clearFrontendSession() {
  localStorage.removeItem(ATHLETE_EMAIL_KEY);
  localStorage.removeItem(GARMIN_CONNECTED_KEY);
}

export function syncFrontendAthleteEmail(email: string | null | undefined) {
  const normalized = email?.trim() ?? '';

  if (!normalized) {
    localStorage.removeItem(ATHLETE_EMAIL_KEY);
    return;
  }

  localStorage.setItem(ATHLETE_EMAIL_KEY, normalized);
}

export function getCoachEmail() {
  return localStorage.getItem(COACH_EMAIL_KEY)?.trim() ?? '';
}

export function setCoachEmail(email: string) {
  const normalized = email.trim();

  if (!normalized) {
    localStorage.removeItem(COACH_EMAIL_KEY);
    return;
  }

  localStorage.setItem(COACH_EMAIL_KEY, normalized);
}

export function clearCoachEmail() {
  localStorage.removeItem(COACH_EMAIL_KEY);
}

export function getAccessToken() {
  return localStorage.getItem(ACCESS_TOKEN_KEY)?.trim() ?? '';
}

export function setAccessToken(token: string) {
  const normalized = token.trim();
  if (!normalized) {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    return;
  }

  localStorage.setItem(ACCESS_TOKEN_KEY, normalized);
}

export function clearAccessToken() {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
}
