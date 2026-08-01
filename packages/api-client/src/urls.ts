/** URL helpers shared by both clients, which previously each had their own copy. */

export function trimTrailingSlash(value: string | null | undefined): string {
  return (value ?? '').replace(/\/+$/, '');
}

export function joinUrl(baseUrl: string, path: string): string {
  const base = trimTrailingSlash(baseUrl);
  if (!base) return path;
  return path.startsWith('/') ? `${base}${path}` : `${base}/${path}`;
}

/**
 * Derives the STOMP endpoint from the API base URL: same host, ws/wss scheme,
 * `/ws` path.
 */
export function webSocketUrlFrom(apiBaseUrl: string): string {
  const base = trimTrailingSlash(apiBaseUrl);
  if (!base) {
    // Relative base: fall back to the page's own origin (browser only).
    if (typeof globalThis !== 'undefined' && 'location' in globalThis) {
      const { protocol, host } = (globalThis as { location: Location }).location;
      return `${protocol === 'https:' ? 'wss:' : 'ws:'}//${host}/ws`;
    }
    return '/ws';
  }
  try {
    const url = new URL(base);
    url.protocol = url.protocol === 'https:' || url.protocol === 'wss:' ? 'wss:' : 'ws:';
    url.pathname = '/ws';
    url.search = '';
    url.hash = '';
    return trimTrailingSlash(url.toString());
  } catch {
    return `${base.replace(/^http/i, 'ws')}/ws`;
  }
}

/** Turns a server-relative media path into something an `<img>` can load. */
export function absoluteMediaUrl(apiBaseUrl: string, mediaUrl: string | null | undefined): string | null {
  if (!mediaUrl) return null;
  if (/^(https?|data|blob):/i.test(mediaUrl)) return mediaUrl;
  return joinUrl(apiBaseUrl, mediaUrl);
}
