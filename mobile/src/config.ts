import Constants from 'expo-constants';
import { Platform } from 'react-native';

export const DEFAULT_SERVER_PORT = 3001;
export const SERVER_URL_STORAGE_KEY = '@pulsechat/server_url';
export const AUTH_TOKEN_STORAGE_KEY = '@pulsechat/auth_token';
export const THEME_MODE_STORAGE_KEY = '@pulsechat/theme_mode';

// Optional: set your deployed HTTPS backend URL here (or via EXPO_PUBLIC_SERVER_URL in eas.json)
// Example: 'https://pulsechat-server.onrender.com'
export const PRODUCTION_SERVER_URL = (
  process.env.EXPO_PUBLIC_SERVER_URL || ''
).trim();

function extractHostFromUri(uri?: string | null): string | null {
  if (!uri) return null;
  const cleaned = uri.replace(/^exp:\/\//, '').replace(/^https?:\/\//, '');
  const hostPart = cleaned.split('/')[0]?.split(':')[0]?.toLowerCase();
  if (
    !hostPart ||
    hostPart === 'localhost' ||
    hostPart === '127.0.0.1' ||
    hostPart.endsWith('.exp.direct') ||
    hostPart.endsWith('.expo.dev')
  ) {
    return null;
  }
  return hostPart;
}

export function getDefaultServerUrl(): string {
  // 1. Prefer baked-in public HTTPS URL (for standalone APK users anywhere without VPN)
  if (PRODUCTION_SERVER_URL) {
    return normalizeServerUrl(PRODUCTION_SERVER_URL);
  }

  // 2. When running via Expo Go on a physical Android phone, reuse the dev computer's LAN IP
  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as unknown as { manifest2?: { extra?: { expoGo?: { debuggerHost?: string } } } })
      .manifest2?.extra?.expoGo?.debuggerHost;
  const lanHost = extractHostFromUri(hostUri);
  if (lanHost) {
    return `http://${lanHost}:${DEFAULT_SERVER_PORT}`;
  }

  // 3. Android emulator maps 10.0.2.2 to host machine localhost
  if (Platform.OS === 'android') {
    return `http://10.0.2.2:${DEFAULT_SERVER_PORT}`;
  }

  return `http://localhost:${DEFAULT_SERVER_PORT}`;
}

export function normalizeServerUrl(url: string): string {
  let clean = url.trim().replace(/\/+$/, '');
  if (!clean) return getDefaultServerUrl();
  if (!/^https?:\/\//i.test(clean)) {
    clean = `http://${clean}`;
  }
  return clean;
}

export function resolveMediaUrl(baseUrl: string, pathOrUrl?: string | null): string {
  if (!pathOrUrl) return '';
  if (/^(https?|file|content|data):/i.test(pathOrUrl)) {
    return pathOrUrl;
  }
  const base = baseUrl.replace(/\/+$/, '');
  const rel = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  return `${base}${rel}`;
}
