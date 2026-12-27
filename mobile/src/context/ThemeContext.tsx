import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppTheme, DARK_THEME, LIGHT_THEME, ThemeMode } from '../theme';
import { THEME_MODE_STORAGE_KEY } from '../config';

interface ThemeContextValue {
  theme: AppTheme;
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: LIGHT_THEME,
  mode: 'system',
  setMode: () => {},
  toggleTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>('system');

  useEffect(() => {
    AsyncStorage.getItem(THEME_MODE_STORAGE_KEY)
      .then((saved) => {
        if (saved === 'light' || saved === 'dark' || saved === 'system') {
          setModeState(saved);
        }
      })
      .catch(() => {});
  }, []);

  const setMode = (next: ThemeMode) => {
    setModeState(next);
    AsyncStorage.setItem(THEME_MODE_STORAGE_KEY, next).catch(() => {});
  };

  const theme = useMemo(() => {
    if (mode === 'dark') return DARK_THEME;
    if (mode === 'light') return LIGHT_THEME;
    return systemScheme === 'dark' ? DARK_THEME : LIGHT_THEME;
  }, [mode, systemScheme]);

  const toggleTheme = () => {
    setMode(theme.isDark ? 'light' : 'dark');
  };

  const value = useMemo(
    () => ({ theme, mode, setMode, toggleTheme }),
    [theme, mode]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
