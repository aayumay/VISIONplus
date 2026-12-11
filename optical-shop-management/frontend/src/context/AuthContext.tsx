import React, { createContext, useCallback, useContext } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import type { AuthUser } from '@/types/api';

interface LoginCredentials {
  email: string;
  password: string;
}

interface RegisterAccountInput {
  name: string;
  email: string;
  phone: string;
  password: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (credentials: LoginCredentials) => Promise<AuthUser>;
  registerAccount: (input: RegisterAccountInput) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  setAuthenticatedUser: (user: AuthUser | null) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const AUTH_ME_KEY = ['auth', 'me'] as const;

async function fetchCurrentUser(): Promise<AuthUser | null> {
  try {
    const response = await api.get<{ user: AuthUser }>('/auth/me');
    return response.data.user;
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'response' in error &&
      (error as { response?: { status?: number } }).response?.status === 401
    ) {
      return null;
    }
    throw error;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();

  const { data: user = null, isLoading } = useQuery({
    queryKey: AUTH_ME_KEY,
    queryFn: fetchCurrentUser,
    retry: (failureCount, error) => {
      if (
        typeof error === 'object' &&
        error !== null &&
        'response' in error &&
        (error as { response?: { status?: number } }).response?.status === 401
      ) {
        return false;
      }
      return failureCount < 2;
    },
    staleTime: 5 * 60 * 1000,
  });

  const setAuthenticatedUser = useCallback(
    (nextUser: AuthUser | null) => {
      queryClient.setQueryData(AUTH_ME_KEY, nextUser);
    },
    [queryClient]
  );

  const login = useCallback(
    async (credentials: LoginCredentials): Promise<AuthUser> => {
      const response = await api.post<{ user: AuthUser }>(
        '/auth/login',
        credentials
      );
      queryClient.setQueryData(AUTH_ME_KEY, response.data.user);
      return response.data.user;
    },
    [queryClient]
  );

  const registerAccount = useCallback(
    async (input: RegisterAccountInput): Promise<AuthUser> => {
      const response = await api.post<{ user: AuthUser }>(
        '/auth/register',
        input
      );
      queryClient.setQueryData(AUTH_ME_KEY, response.data.user);
      return response.data.user;
    },
    [queryClient]
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await api.post('/auth/logout');
    } finally {
      queryClient.setQueryData(AUTH_ME_KEY, null);
      queryClient.clear();
    }
  }, [queryClient]);

  const refreshUser = useCallback(async (): Promise<void> => {
    await queryClient.invalidateQueries({ queryKey: AUTH_ME_KEY });
  }, [queryClient]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: Boolean(user),
        login,
        registerAccount,
        logout,
        refreshUser,
        setAuthenticatedUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
