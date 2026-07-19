import { Platform } from 'react-native';

const env = typeof process !== 'undefined' ? process.env : {};
const localHost = Platform.OS === 'android' ? '10.0.2.2' : 'localhost';

export const DEFAULT_API_BASE_URL = normalizeUrl(env.EXPO_PUBLIC_API_BASE_URL || `http://${localHost}:8080`);
export const DEFAULT_WEB_SOCKET_URL = normalizeWebSocketUrl(env.EXPO_PUBLIC_WS_URL, DEFAULT_API_BASE_URL);

export function normalizeUrl(value) {
  return String(value || '').trim().replace(/\/+$/, '');
}

export function webSocketUrlFromApiBase(apiBaseUrl) {
  const normalized = normalizeUrl(apiBaseUrl);
  try {
    const url = new URL(normalized);
    if (url.port === '8080') url.port = '8083';
    url.protocol = url.protocol === 'https:' || url.protocol === 'wss:' ? 'wss:' : 'ws:';
    url.pathname = '/ws/websocket';
    url.search = '';
    url.hash = '';
    return url.toString().replace(/\/$/, '');
  } catch {
    return `${normalized.replace(/^http/i, 'ws')}/ws/websocket`;
  }
}

export function normalizeWebSocketUrl(value, apiBaseUrl) {
  const raw = normalizeUrl(value || webSocketUrlFromApiBase(apiBaseUrl));
  try {
    const url = new URL(raw);
    if (url.protocol === 'http:') url.protocol = 'ws:';
    if (url.protocol === 'https:') url.protocol = 'wss:';
    if (!url.pathname || url.pathname === '/') url.pathname = '/ws/websocket';
    if (url.pathname === '/ws') url.pathname = '/ws/websocket';
    url.search = '';
    url.hash = '';
    return url.toString().replace(/\/$/, '');
  } catch {
    return raw;
  }
}

export function absoluteMediaUrl(apiBaseUrl, mediaUrl) {
  if (!mediaUrl) return null;
  if (/^https?:\/\//i.test(mediaUrl)) return mediaUrl;
  return `${apiBaseUrl}${mediaUrl.startsWith('/') ? '' : '/'}${mediaUrl}`;
}
