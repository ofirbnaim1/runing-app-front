import axios from 'axios';

// Source of truth for the frontend API base URL:
// VITE_API_URL from the active Vite environment files.
const rawBaseUrl = import.meta.env.VITE_API_URL ?? '';

export const apiClient = axios.create({
  baseURL: rawBaseUrl.replace(/\/+$/, ''),
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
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

    if (status >= 500) {
      return new Error(`Could not save athlete. Server returned ${status}. Check backend logs.`);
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
