import axios from 'axios';

export const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

const PUBLIC_AUTH_ROUTES = [
  '/auth/login',
  '/auth/register-shop',
  '/auth/forgot-password',
  '/auth/verify-otp',
  '/auth/reset-password',
];

api.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const requestUrl = error.config?.url ?? '';
      const isPublicAuthRequest = PUBLIC_AUTH_ROUTES.some((route) =>
        requestUrl.includes(route)
      );
      if (!isPublicAuthRequest) {
        unauthorizedHandler?.();
      }
    }
    return Promise.reject(error);
  }
);

interface ApiErrorPayload {
  error?: {
    code?: string;
    message?: string;
    details?: {
      issues?: Array<{ path: string; message: string }>;
    };
  };
}

export function getApiErrorMessage(error: unknown): string {
  if (axios.isAxiosError<ApiErrorPayload>(error)) {
    const apiErr = error.response?.data?.error;
    if (apiErr?.details?.issues && apiErr.details.issues.length > 0) {
      return apiErr.details.issues
        .map((issue) =>
          issue.path ? `${issue.path}: ${issue.message}` : issue.message
        )
        .join('; ');
    }
    if (apiErr?.message) {
      return apiErr.message;
    }
    if (error.message) {
      return error.message;
    }
  }
  if (error instanceof Error) {
    return error.message;
  }
  return 'An unexpected error occurred';
}
