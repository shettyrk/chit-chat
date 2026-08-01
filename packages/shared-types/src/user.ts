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

export interface Session {
  token: string;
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
