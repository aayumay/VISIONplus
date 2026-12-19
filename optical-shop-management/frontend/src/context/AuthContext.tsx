import React, { createContext, useCallback, useContext, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, setUnauthorizedHandler } from '@/services/api';
import type { AuthUser } from '@/types/api';

interface LoginCredentials {
  email: string;
  password: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (credentials: LoginCredentials) => Promise<AuthUser>;
  logout: () => Promise<void>;
  logoutAll: (scope?: 'self' | 'shop') => Promise<void>;
  refreshUser: () => Promise<void>;
  setAuthenticatedUser: (user: AuthUser | null) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const AUTH_ME_KEY = ['auth', 'me'] as const;
const PRESERVED_LOCAL_KEYS = new Set(['visionplus_pwa_install_dismissed_at']);

function purgeOfflineAndAuthCaches(): void {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && !PRESERVED_LOCAL_KEYS.has(key)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
    window.sessionStorage.clear();
  } catch {
  }

  if (typeof window.indexedDB !== 'undefined') {
    const idb = window.indexedDB as IDBFactory & {
      databases?: () => Promise<Array<{ name?: string }>>;
    };
    if (typeof idb.databases === 'function') {
      void idb
        .databases()
        .then((dbs) => {
          for (const db of dbs) {
            if (db.name && db.name.toLowerCase().includes('vision')) {
              window.indexedDB.deleteDatabase(db.name);
            }
          }
        })
        .catch(() => undefined);
    }
  }
}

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

  const clearClientSession = useCallback(() => {
    purgeOfflineAndAuthCaches();
    queryClient.clear();
    queryClient.setQueryData(AUTH_ME_KEY, null);
  }, [queryClient]);

  useEffect(() => {
    setUnauthorizedHandler(clearClientSession);
    return () => setUnauthorizedHandler(null);
  }, [clearClientSession]);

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
      queryClient.clear();
      if (!nextUser) {
        purgeOfflineAndAuthCaches();
      }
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
      queryClient.clear();
      queryClient.setQueryData(AUTH_ME_KEY, response.data.user);
      return response.data.user;
    },
    [queryClient]
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await api.post('/auth/logout');
    } finally {
      clearClientSession();
    }
  }, [clearClientSession]);

  const logoutAll = useCallback(
    async (scope: 'self' | 'shop' = 'self'): Promise<void> => {
      try {
        await api.post('/auth/logout-all', { scope });
      } finally {
        clearClientSession();
      }
    },
    [clearClientSession]
  );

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
        logout,
        logoutAll,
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
