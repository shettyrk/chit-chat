/** Mirrors {@code PresenceController} in presence-service. */

import type { ChatId } from './chat.js';
import type { UserId } from './user.js';

export type PresenceStatus = 'ONLINE' | 'OFFLINE';

export interface PresenceEvent {
  userId: UserId;
  status: PresenceStatus;
  timestamp: string;
}

export interface PresenceView {
  userId: UserId;
  status: PresenceStatus;
}

export interface TypingEvent {
  chatId: ChatId;
  userId: UserId;
  typing: boolean;
}
