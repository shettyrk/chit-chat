/** Error raised for any non-2xx response, carrying the server's message. */
export class ApiError extends Error {
  readonly status: number;
  readonly path: string;
  readonly body: unknown;

  constructor(status: number, path: string, body: unknown, message?: string) {
    super(message ?? `Request to ${path} failed with ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.path = path;
    this.body = body;
  }

  /** The session is gone or expired; the caller should sign the user out. */
  get isUnauthorized(): boolean {
    return this.status === 401;
  }

  get isForbidden(): boolean {
    return this.status === 403;
  }

  get isRateLimited(): boolean {
    return this.status === 429;
  }

  /** Extracts the human-readable reason a Spring error response carries. */
  static messageFrom(body: unknown, fallback: string): string {
    if (body && typeof body === 'object') {
      const record = body as Record<string, unknown>;
      for (const key of ['message', 'error', 'detail']) {
        const value = record[key];
        if (typeof value === 'string' && value.trim()) return value;
      }
    }
    return fallback;
  }
}
