import { describe, expect, it } from 'vitest';

import { absoluteMediaUrl, joinUrl, trimTrailingSlash, webSocketUrlFrom } from './urls.js';

describe('trimTrailingSlash', () => {
  it('removes any number of trailing slashes', () => {
    expect(trimTrailingSlash('https://example.com///')).toBe('https://example.com');
    expect(trimTrailingSlash('https://example.com')).toBe('https://example.com');
  });

  it('treats null and undefined as empty', () => {
    expect(trimTrailingSlash(null)).toBe('');
    expect(trimTrailingSlash(undefined)).toBe('');
  });
});

describe('joinUrl', () => {
  it('joins a base and a path without doubling the slash', () => {
    expect(joinUrl('https://example.com/', '/api/users')).toBe('https://example.com/api/users');
    expect(joinUrl('https://example.com', 'api/users')).toBe('https://example.com/api/users');
  });

  it('returns a relative path when the base is empty', () => {
    // Same-origin deployment: requests must stay relative.
    expect(joinUrl('', '/api/users')).toBe('/api/users');
  });
});

describe('webSocketUrlFrom', () => {
  it('swaps http for ws and points at /ws', () => {
    expect(webSocketUrlFrom('http://localhost:8080')).toBe('ws://localhost:8080/ws');
  });

  it('uses wss for https, so a secure page does not open an insecure socket', () => {
    expect(webSocketUrlFrom('https://chat.example.com')).toBe('wss://chat.example.com/ws');
  });

  it('discards any path, query or fragment on the base', () => {
    expect(webSocketUrlFrom('https://example.com/gateway?a=1#x')).toBe('wss://example.com/ws');
  });
});

describe('absoluteMediaUrl', () => {
  it('prefixes a server-relative path', () => {
    expect(absoluteMediaUrl('https://example.com', '/api/media/abc.jpg')).toBe(
      'https://example.com/api/media/abc.jpg',
    );
  });

  it('leaves absolute, data and blob URLs untouched', () => {
    expect(absoluteMediaUrl('https://example.com', 'https://cdn.example.com/a.jpg')).toBe(
      'https://cdn.example.com/a.jpg',
    );
    expect(absoluteMediaUrl('https://example.com', 'data:image/png;base64,AAA')).toBe(
      'data:image/png;base64,AAA',
    );
    expect(absoluteMediaUrl('https://example.com', 'blob:abc')).toBe('blob:abc');
  });

  it('returns null when there is no media', () => {
    expect(absoluteMediaUrl('https://example.com', null)).toBeNull();
    expect(absoluteMediaUrl('https://example.com', '')).toBeNull();
  });
});
