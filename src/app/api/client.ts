import axios from 'axios';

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
    const message =
      error.response?.data?.message ||
      error.response?.data?.title ||
      error.message ||
      'Request failed';

    return new Error(message);
  }

  if (error instanceof Error) {
    return error;
  }

  return new Error('Unknown error');
}
