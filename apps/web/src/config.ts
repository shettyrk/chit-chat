import { trimTrailingSlash, webSocketUrlFrom } from '@chitchat/api-client';

/**
 * Resolves the gateway base URL.
 *
 * In production the app is served by the same origin that proxies `/api`, so
 * the base is empty and requests stay relative. In local development Vite runs
 * on :5173 and proxies to the gateway, which also works with an empty base.
 * `VITE_API_BASE_URL` overrides both, for pointing a local UI at a deployed
 * backend.
 */
function resolveApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL;
  if (configured) return trimTrailingSlash(configured);
  return '';
}

export const API_BASE_URL = resolveApiBaseUrl();

export const WS_URL = trimTrailingSlash(
  import.meta.env.VITE_WS_URL || webSocketUrlFrom(API_BASE_URL),
);

export const SESSION_STORAGE_KEY = 'chit-chat-session';
export const SETTINGS_STORAGE_KEY = 'chit-chat-ui-settings';
export const PROFILE_ABOUT = 'Hey there! I am using Chit Chat.';
