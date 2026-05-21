import axios from 'axios';
import { getAccessToken } from '../session';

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
  const isAuthMeCall = typeof config.url === 'string' && config.url.includes('/api/auth/me');
  if (accessToken) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  if (isAuthMeCall) {
    console.info('[auth-debug] Authorization header attached', Boolean(accessToken));
  }

  return config;
});

export function toApiError(error: unknown): Error {
  if (axios.isAxiosError(error)) {
    if (!error.response) {
      return new Error('Could not reach the API. Check API URL or network connection.');
    }

    const { status, data } = error.response;
    const backendMessage =
      (typeof data === 'string' ? data.trim() : '') ||
      (typeof data?.message === 'string' ? data.message.trim() : '') ||
      (typeof data?.title === 'string' ? data.title.trim() : '') ||
      '';

    if (status === 409 && /already exists/i.test(backendMessage)) {
      return new Error(backendMessage || 'An athlete with this email already exists.');
    }

    if (status === 409) {
      return new Error(backendMessage || 'Request conflict.');
    }

    if (status === 403) {
      if (/belongs to another club/i.test(backendMessage)) {
        return new Error('User already belongs to another club.');
      }
      if (/multiple active memberships|supports exactly one/i.test(backendMessage)) {
        return new Error('User has multiple active memberships.');
      }
      if (/not permitted|forbidden|not allowed|permission/i.test(backendMessage)) {
        return new Error(backendMessage || 'You do not have permission for this action.');
      }
      return new Error(backendMessage || 'Forbidden.');
    }

    if (status >= 500) {
      return new Error(`Server returned ${status}. Check backend logs.`);
    }

    if (status === 400) {
      return new Error(backendMessage || 'Validation failed.');
    }

    const message =
      backendMessage ||
      error.message ||
      'Request failed';

    return new Error(message);
  }

  if (error instanceof Error) {
    return error;
  }

  return new Error('Unknown error');
}
