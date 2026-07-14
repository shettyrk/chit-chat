function defaultApiBaseUrl() {
  if (typeof window === 'undefined') return '';
  const { protocol, hostname, port } = window.location;
  if (!port || port === '80' || port === '443' || port === '8080') return '';
  if (isLocalDevelopmentHost(hostname)) return `${protocol}//${hostname}:8080`;
  return '';
}

function isLocalDevelopmentHost(hostname) {
  return hostname === 'localhost'
    || hostname === '127.0.0.1'
    || hostname === '0.0.0.0'
    || hostname.startsWith('192.168.')
    || hostname.startsWith('10.')
    || /^172\.(1[6-9]|2\d|3[01])\./.test(hostname);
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
