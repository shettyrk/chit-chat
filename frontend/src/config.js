function defaultApiBaseUrl() {
  if (typeof window === 'undefined') return '';
  const { protocol, hostname, port } = window.location;
  return port === '5173' || port === '5174' ? `${protocol}//${hostname}:8080` : '';
}

export function cleanBaseUrl(value) {
  return (value || '').replace(/\/+$/, '');
}

export function joinUrl(baseUrl, path) {
  const base = cleanBaseUrl(baseUrl);
  return base ? `${base}${path}` : path;
}

export const API_BASE_URL = cleanBaseUrl(import.meta.env.VITE_API_BASE_URL || defaultApiBaseUrl());
export const WS_URL = cleanBaseUrl(import.meta.env.VITE_WS_URL || joinUrl(API_BASE_URL, '/ws'));

