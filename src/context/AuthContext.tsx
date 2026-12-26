import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { authApi, type ApiUser } from '../services/api';
import {
  ApiError,
  getStoredToken,
  setStoredToken,
  setUnauthorizedHandler,
} from '../services/apiClient';
import { useToast } from './ToastContext';

interface AuthContextValue {
  user: ApiUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  sessionExpired: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (input: {
    name: string;
    email: string;
    password: string;
    company?: string;
    role?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (input: {
    name?: string;
    role?: string;
    company?: string;
    username?: string | null;
    bio?: string | null;
    timezone?: string;
  }) => Promise<ApiUser>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<ApiUser | null>(null);
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [isLoading, setIsLoading] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);
  const toast = useToast();

  const clearSession = useCallback((expired = false) => {
    setStoredToken(null);
    setToken(null);
    setUser(null);
    setSessionExpired(expired);
    if (expired) {
      toast.warning('Session expired', 'Please sign in again to continue.');
    }
  }, [toast]);

  // Register global 401 handler on API client
  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSession(true);
    });
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  // Validate existing session on mount
  const refreshUser = useCallback(async () => {
    const existingToken = getStoredToken();
    if (!existingToken) {
      setUser(null);
      setIsLoading(false);
      return;
    }

    try {
      const res = await authApi.me();
      setUser(res.user);
      setToken(existingToken);
      setSessionExpired(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearSession(false);
      }
      // If backend is temporarily offline, keep token only without crashing
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, [clearSession]);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await authApi.login({ email, password });
      setStoredToken(res.token);
      setToken(res.token);
      setUser(res.user);
      setSessionExpired(false);
      toast.success(`Welcome back, ${res.user.name.split(' ')[0]}!`);
    },
    [toast]
  );

  const register = useCallback(
    async (input: { name: string; email: string; password: string; company?: string; role?: string }) => {
      const res = await authApi.register(input);
      setStoredToken(res.token);
      setToken(res.token);
      setUser(res.user);
      setSessionExpired(false);
      toast.success('Account created', 'Your DeployZen workspace is ready.');
    },
    [toast]
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      // ignore network error on logout
    }
    clearSession(false);
    toast.info('Signed out', 'You have been logged out safely.');
  }, [clearSession, toast]);

  const updateProfile = useCallback(
    async (input: {
      name?: string;
      role?: string;
      company?: string;
      username?: string | null;
      bio?: string | null;
      timezone?: string;
    }) => {
      const res = await authApi.updateProfile(input);
      setUser(res.user);
      return res.user;
    },
    []
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: Boolean(user),
        isLoading,
        sessionExpired,
        login,
        register,
        logout,
        updateProfile,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
