import axios from 'axios';
import { getAccessToken } from '../session';
import { endsSession } from '../utils/sessionExpiry';
import { appName } from '../brand';
import { t } from '../i18n/i18n.ts';
import { createApiCache, requestKey } from './cache';
import { isHealthDeclarationRequiredError } from '../utils/healthDeclaration.ts';
import { ATHLETE_VIEW_HEADER, getAthleteViewEmail } from '../preview/athleteViewRealm.ts';

// Source of truth for the frontend API base URL:
// VITE_API_URL from the active Vite environment files.
const rawBaseUrl = import.meta.env.VITE_API_URL ?? '';
export const apiBaseUrl = rawBaseUrl.replace(/\/+$/, '');

export function joinUrl(baseUrl: string, path: string) {
  const normalizedBaseUrl = baseUrl.replace(/\/+$/, '');
  const normalizedPath = path.replace(/^\/+/, '');
  return `${normalizedBaseUrl}/${normalizedPath}`;
}

export function buildApiUrl(path: string) {
  const normalizedPath = path.trim();
  if (!normalizedPath) {
    return apiBaseUrl;
  }

  if (/^https?:\/\//i.test(normalizedPath)) {
    return normalizedPath;
  }

  if (!apiBaseUrl) {
    return normalizedPath.startsWith('/') ? normalizedPath : `/${normalizedPath}`;
  }

  return joinUrl(apiBaseUrl, normalizedPath);
}

export const apiClient = axios.create({
  baseURL: apiBaseUrl,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const accessToken = getAccessToken();
  if (accessToken) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${accessToken}`;
  }

  // Coach screenshot preview: reads as the athlete, and nothing is ever written from the preview.
  const viewAs = getAthleteViewEmail();
  if (viewAs) {
    const method = (config.method ?? 'get').toLowerCase();
    if (method !== 'get' && method !== 'head') {
      return Promise.reject(new axios.CanceledError('Athlete preview is read-only.'));
    }
    config.headers = config.headers ?? {};
    config.headers[ATHLETE_VIEW_HEADER] = viewAs;
  }

  return config;
});

let sessionEndedHandler: (() => void) | null = null;

// The session provider registers this so a rejected token signs the person out once,
// instead of every screen showing its own error.
export function setSessionEndedHandler(handler: (() => void) | null) {
  sessionEndedHandler = handler;
}

let healthDeclarationRequiredHandler: (() => void) | null = null;

// S10-02: the session provider registers this. A 428 health_declaration_required from any call closes the
// gate again (the route guard then sends the athlete to /health-declaration) instead of every screen
// showing its own error.
export function setHealthDeclarationRequiredHandler(handler: (() => void) | null) {
  healthDeclarationRequiredHandler = handler;
}

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (endsSession(error)) {
      sessionEndedHandler?.();
    }
    if (isHealthDeclarationRequiredError(error)) {
      healthDeclarationRequiredHandler?.();
    }

    return Promise.reject(error);
  },
);

const genericErrorMessage = () => t('Something went wrong. Please try again.');
export const networkErrorMessage = () => t('Could not reach {app}. Check your internet connection and try again.', { app: appName() });

function looksInternal(message: string) {
  return [
    'amazon.',
    'amazondynamodbexception',
    'accessdeniedexception',
    'resourcenotfoundexception',
    'conditionalcheckfailedexception',
    'validationexception',
    'arn:aws:',
    'dynamodb:',
    'lambda:',
    'iam:',
    ' is not authorized to perform ',
    'exception:',
    'stacktrace',
    'innerexception',
    ' at ',
    ' in c:\\',
    'garminworkoutstore.',
    'services\\',
    'table/',
    '-index',
    'traceback',
    'sqlstate',
  ].some((marker) => message.toLowerCase().includes(marker));
}

function normalizeMessage(candidate: unknown) {
  return typeof candidate === 'string' ? candidate.trim() : '';
}

function sanitizeApiErrorMessage(candidate: unknown) {
  const message = normalizeMessage(candidate);
  if (!message || looksInternal(message)) {
    return '';
  }

  return message;
}

function extractBackendMessage(data: unknown) {
  if (!data || typeof data !== 'object') {
    return sanitizeApiErrorMessage(data);
  }

  const body = data as {
    error?: { message?: unknown };
    message?: unknown;
    title?: unknown;
  };

  return (
    sanitizeApiErrorMessage(body.error?.message) ||
    sanitizeApiErrorMessage(body.message) ||
    sanitizeApiErrorMessage(isReasonPhrase(body.title) ? '' : body.title)
  );
}

// An empty NotFound()/Forbid() sends ProblemDetails whose title is only the HTTP reason phrase ("Not Found"):
// that is not a message, so the Hebrew wording of the status is shown instead (full-chain robot, 2026-10-30).
function isReasonPhrase(title: unknown) {
  return typeof title === 'string' && /^(Bad Request|Unauthorized|Forbidden|Not Found|Method Not Allowed|Conflict|Gone|Unprocessable Entity)$/i.test(title.trim());
}

// Backend error codes with their own user-facing wording. The code wins over the status-based message.
const ERROR_CODE_MESSAGES: Record<string, () => string> = {
  // S10 endpoints send lowercase codes in { error: { code } }; extractErrorCode upper-cases them.
  GUARDIAN_REQUIRED: () => t('A parent or guardian must also sign because you are under 18.'),
  ATHLETE_DELETE_GARMIN_CLEANUP_FAILED: () => t("Couldn't delete the athlete's Garmin data. Please try again."),
  ATHLETE_DELETE_MULTIPLE_MEMBERSHIPS: () => t("This athlete belongs to more than one club, so they can't be deleted here."),
  ATHLETE_DELETE_OTHER_CLUB: () => t('This athlete belongs to another club, so they can not be deleted from this one.'),
};

function extractErrorCode(data: unknown) {
  if (!data || typeof data !== 'object') {
    return '';
  }

  const body = data as { errorCode?: unknown; code?: unknown; error?: { code?: unknown; errorCode?: unknown } };
  return (
    normalizeMessage(body.errorCode) ||
    normalizeMessage(body.error?.errorCode) ||
    normalizeMessage(body.code) ||
    normalizeMessage(body.error?.code)
  ).toUpperCase();
}

function extractRequestId(data: unknown, headers?: Record<string, unknown>) {
  if (data && typeof data === 'object') {
    const body = data as {
      error?: { requestId?: unknown };
      requestId?: unknown;
    };

    const bodyRequestId =
      normalizeMessage(body.error?.requestId) ||
      normalizeMessage(body.requestId);

    if (bodyRequestId) {
      return bodyRequestId;
    }
  }

  return (
    normalizeMessage(headers?.['x-request-id']) ||
    normalizeMessage(headers?.['x-amzn-requestid']) ||
    normalizeMessage(headers?.['request-id'])
  );
}

/** An API error whose message is for people; the server request ID stays out of it. */
export type ApiError = Error & { requestId?: string };

// The request ID helps support find the server log, so it goes to the console, never into
// the message people read. Screens that want it can read `error.requestId`.
function createApiError(message: string, requestId: string): ApiError {
  const error: ApiError = new Error(message.trim());
  const trimmedRequestId = requestId.trim();
  if (trimmedRequestId) {
    error.requestId = trimmedRequestId;
    console.warn(`[api] ${error.message} (request ID: ${trimmedRequestId})`);
  }
  return error;
}

function isSafeStatusForBackendMessage(status: number) {
  return status === 400 || status === 403 || status === 404 || status === 409;
}

function getDefaultStatusMessage(status: number) {
  if (status === 400) return t('Some details are not valid. Check them and try again.');
  if (status === 403) return t('You do not have permission for this action.');
  if (status === 404) return t('We could not find that. It may have been removed.');
  if (status === 409) return t('This changed in the meantime. Refresh and try again.');
  return genericErrorMessage();
}

function getPreferredBusinessMessage(status: number, backendMessage: string) {
  if (!backendMessage) {
    return '';
  }

  if (status === 403) {
    if (/belongs to another club/i.test(backendMessage)) {
      return t('User already belongs to another club.');
    }
    if (/multiple active memberships|supports exactly one/i.test(backendMessage)) {
      return t('User has multiple active memberships.');
    }
  }

  // A backend message with a Hebrew entry is shown in Hebrew; any other falls back to itself.
  if (status === 409 && /already exists/i.test(backendMessage)) {
    return t(backendMessage);
  }

  return t(backendMessage);
}

function buildSafeErrorMessage(status: number, backendMessage: string) {
  if (status >= 500 || !isSafeStatusForBackendMessage(status)) {
    return genericErrorMessage();
  }

  return getPreferredBusinessMessage(status, backendMessage) || getDefaultStatusMessage(status);
}

export function toApiError(error: unknown): ApiError {
  if (axios.isAxiosError(error)) {
    if (!error.response) {
      return new Error(networkErrorMessage());
    }

    const { status, data, headers } = error.response;
    const codeMessage = ERROR_CODE_MESSAGES[extractErrorCode(data)];
    const backendMessage = extractBackendMessage(data);
    const requestId = extractRequestId(data, headers as Record<string, unknown> | undefined);
    return createApiError(codeMessage ? codeMessage() : buildSafeErrorMessage(status, backendMessage), requestId);
  }

  return new Error(genericErrorMessage());
}

// Shared GET cache (see cache.ts). Every non-GET request drops the cached reads it can change, both
// when it is sent and when it completes.
export const apiCache = createApiCache();

apiClient.interceptors.request.use((config) => {
  apiCache.noteMutation(config.method ?? 'get', config.url ?? '');
  return config;
});

apiClient.interceptors.response.use(
  (response) => {
    apiCache.noteMutation(response.config?.method ?? 'get', response.config?.url ?? '');
    return response;
  },
  (error) => {
    if (endsSession(error)) apiCache.clear();
    const config = (error as { config?: { method?: string; url?: string } } | null)?.config;
    if (config) apiCache.noteMutation(config.method ?? 'get', config.url ?? '');
    return Promise.reject(error);
  },
);

/** Drops every cached read (sign-out, account switch). */
export function clearApiCache() {
  apiCache.clear();
}

/**
 * GET through the shared cache, keyed by the signed-in user plus the URL and params. Same result shape
 * as apiClient.get (only `data` is kept), so wrappers keep their signatures.
 */
export async function cachedGet<T>(url: string, config?: { params?: unknown }): Promise<{ data: T }> {
  const data = await apiCache.get<T>(getAccessToken(), requestKey(url, config?.params), async () => {
    const response = await apiClient.get<T>(url, config as Parameters<typeof apiClient.get>[1]);
    return response.data;
  });
  // A copy per caller, so a screen that sorts or edits its data cannot change what the next screen gets.
  return { data: typeof structuredClone === 'function' ? structuredClone(data) : data };
}
