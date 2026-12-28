import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { User } from '../types';
import { api } from '../services/api';
import { socketManager } from '../services/socket';
import {
  AUTH_TOKEN_STORAGE_KEY,
  getDefaultServerUrl,
  normalizeServerUrl,
  SERVER_URL_STORAGE_KEY,
} from '../config';
import { PUSH_TOKEN_STORAGE_KEY } from '../services/pushNotifications';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  serverUrl: string;
  initializing: boolean;
  setServerUrl: (url: string) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string, bio?: string) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (payload: {
    name?: string;
    bio?: string;
    avatarUrl?: string | null;
    avatarColor?: string;
  }) => Promise<User>;
  setUserLocal: (user: User) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [serverUrl, setServerUrlState] = useState<string>(getDefaultServerUrl());
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [savedUrl, savedToken] = await Promise.all([
          AsyncStorage.getItem(SERVER_URL_STORAGE_KEY),
          AsyncStorage.getItem(AUTH_TOKEN_STORAGE_KEY),
        ]);
        const resolvedUrl = normalizeServerUrl(savedUrl || getDefaultServerUrl());
        api.setBaseUrl(resolvedUrl);
        if (mounted) setServerUrlState(resolvedUrl);

        if (savedToken) {
          api.setToken(savedToken);
          try {
            const { user: me } = await api.getMe();
            if (mounted) {
              setToken(savedToken);
              setUser(me);
            }
          } catch {
            // Clear invalid token silently
            api.setToken(null);
            await AsyncStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
          }
        }
      } finally {
        if (mounted) setInitializing(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  const setServerUrl = useCallback(async (url: string) => {
    const clean = normalizeServerUrl(url);
    api.setBaseUrl(clean);
    setServerUrlState(clean);
    await AsyncStorage.setItem(SERVER_URL_STORAGE_KEY, clean);
  }, []);

  const applySession = useCallback(async (nextToken: string, nextUser: User) => {
    api.setToken(nextToken);
    setToken(nextToken);
    setUser(nextUser);
    await AsyncStorage.setItem(AUTH_TOKEN_STORAGE_KEY, nextToken);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const { token: t, user: u } = await api.login({ email, password });
      await applySession(t, u);
    },
    [applySession]
  );

  const register = useCallback(
    async (name: string, email: string, password: string, bio?: string) => {
      const { token: t, user: u } = await api.register({ name, email, password, bio });
      await applySession(t, u);
    },
    [applySession]
  );

  const logout = useCallback(async () => {
    try {
      const pushToken = await AsyncStorage.getItem(PUSH_TOKEN_STORAGE_KEY);
      if (pushToken) {
        await api.unregisterPushToken(pushToken);
        await AsyncStorage.removeItem(PUSH_TOKEN_STORAGE_KEY);
      }
    } catch (err) {
      console.warn('[push] Could not unregister this device on logout:', err);
    }

    socketManager.disconnect();
    api.setToken(null);
    setToken(null);
    setUser(null);
    await AsyncStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
  }, []);

  const updateProfile = useCallback(
    async (payload: { name?: string; bio?: string; avatarUrl?: string | null; avatarColor?: string }) => {
      const { user: updated } = await api.updateProfile(payload);
      setUser(updated);
      return updated;
    },
    []
  );

  const value = useMemo(
    () => ({
      user,
      token,
      serverUrl,
      initializing,
      setServerUrl,
      login,
      register,
      logout,
      updateProfile,
      setUserLocal: setUser,
    }),
    [user, token, serverUrl, initializing, setServerUrl, login, register, logout, updateProfile]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
