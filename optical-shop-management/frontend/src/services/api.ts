import axios from 'axios';

export const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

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
