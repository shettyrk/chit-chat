/** Mirrors {@code ChatDtos} in chat-service. */

import type { UserId } from './user.js';

export type ChatId = number;

export const CHAT_TYPES = ['PRIVATE', 'GROUP'] as const;
export type ChatType = (typeof CHAT_TYPES)[number];

export interface Chat {
  id: ChatId;
  type: ChatType;
  name: string | null;
  avatarUrl: string | null;
  createdAt: string;
  memberIds: UserId[];
  adminIds: UserId[];
}

export interface ChatMembers {
  chatId: ChatId;
  memberIds: UserId[];
  adminIds: UserId[];
}

export interface CreateChatRequest {
  type: ChatType;
  name?: string;
  memberIds: UserId[];
}
