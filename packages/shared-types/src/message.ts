/** Mirrors {@code MessageEvent} and {@code Requests} in message-service. */

import type { ChatId } from './chat.js';
import type { UserId } from './user.js';

export type MessageId = string;

export const MESSAGE_TYPES = ['TEXT', 'IMAGE', 'VIDEO', 'AUDIO', 'FILE', 'CALL'] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];

/** Ordered: a message only ever moves forward through these. */
export const DELIVERY_STATUSES = ['SENT', 'DELIVERED', 'READ'] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export interface Message {
  id: MessageId;
  chatId: ChatId;
  senderId: UserId;
  recipientIds: UserId[];
  /** Null when the message has been deleted. */
  content: string | null;
  type: MessageType;
  mediaUrl: string | null;
  replyToMessageId: MessageId | null;
  replyPreview: string | null;
  createdAt: string;
  deleted: boolean;
}

export interface SendMessageRequest {
  chatId: ChatId;
  content?: string;
  type?: MessageType;
  mediaUrl?: string;
  replyToMessageId?: MessageId;
  /** Echoed back so optimistic UI can reconcile the real message with its placeholder. */
  clientMessageId?: string;
}

/** One page of history, newest first. */
export interface MessagePage {
  messages: Message[];
  hasMore: boolean;
  /** Pass as `before` to fetch the next older page. */
  nextCursor: string | null;
}

export interface MessageStatusEvent {
  messageId: MessageId;
  chatId: ChatId;
  userId: UserId;
  status: DeliveryStatus;
}

export interface ChatStatusEvent {
  chatId: ChatId;
  userId: UserId;
  status: DeliveryStatus;
  updated: number;
}

/** A read-receipt frame is one or the other; discriminated by `messageId`. */
export type ReadReceiptEvent = MessageStatusEvent | ChatStatusEvent;

export function isChatStatusEvent(event: ReadReceiptEvent): event is ChatStatusEvent {
  return !('messageId' in event);
}
