import type { UserId } from './user.js';

/** A 24-hour status update ("story") visible to the author's contacts. */
export type StatusId = string;

export const STATUS_TYPES = ['TEXT', 'IMAGE', 'VIDEO'] as const;
export type StatusType = (typeof STATUS_TYPES)[number];

export interface StatusItem {
  id: StatusId;
  authorId: UserId;
  type: StatusType;
  /** Text for TEXT statuses, caption for media. */
  content: string | null;
  mediaUrl: string | null;
  /** Background for TEXT statuses, e.g. "#4f46e5". */
  backgroundColor: string | null;
  createdAt: string;
  expiresAt: string;
  /** Whether the current user has viewed it. Always true for your own. */
  viewed: boolean;
  /** Only populated for your own statuses. */
  viewCount: number | null;
}

/** Statuses grouped by author, newest author activity first. */
export interface StatusFeed {
  mine: StatusItem[];
  others: Array<{ authorId: UserId; items: StatusItem[] }>;
}

export interface CreateStatusRequest {
  type: StatusType;
  content?: string;
  mediaUrl?: string;
  backgroundColor?: string;
}

export interface StatusViewer {
  userId: UserId;
  viewedAt: string;
}

export const PUSH_PLATFORMS = ['EXPO', 'FCM', 'APNS'] as const;
export type PushPlatform = (typeof PUSH_PLATFORMS)[number];

export interface PushTokenRequest {
  token: string;
  platform: PushPlatform;
}
