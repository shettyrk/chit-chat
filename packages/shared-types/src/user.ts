/** Mirrors {@code UserDtos} in user-service. */

export type UserId = number;

export interface User {
  id: UserId;
  name: string | null;
  phone: string;
  status: string | null;
  avatarUrl: string | null;
  about: string | null;
  phoneVerified: boolean;
}

/** Minimal shape used where only a name and picture are needed. */
export interface UserSummary {
  id: UserId;
  name: string | null;
  avatarUrl: string | null;
}

/**
 * A signed-in session.
 *
 * `token` is short-lived and sent on every request. `refreshToken` is opaque,
 * single-use, and exchanged for a new pair when the access token expires —
 * `ApiClient` does that automatically, so most code only ever touches `token`.
 * Both must be persisted together: keeping one without the other signs the user
 * out at the next expiry.
 */
export interface Session {
  token: string;
  refreshToken: string;
  /** Lifetime of `token`, so a client can renew before it lapses. */
  expiresInSeconds: number;
  user: User;
}

export interface OtpStartRequest {
  phone: string;
}

export interface OtpStartResult {
  phone: string;
  expiresInSeconds: number;
  /** Populated only in development, when the server returns the code directly. */
  devCode: string | null;
}

export interface OtpVerifyRequest {
  phone: string;
  code: string;
  name?: string;
}

export interface RegisterRequest {
  name?: string;
  phone: string;
  password: string;
}

export interface LoginRequest {
  phone: string;
  password: string;
}

export interface ProfileUpdate {
  name?: string;
  about?: string;
  avatarUrl?: string;
}

export interface ContactSaveResult {
  phone: string;
  user: User | null;
}

export interface ReportRequest {
  reportedUserId: UserId;
  chatId?: number;
  reason?: string;
}
