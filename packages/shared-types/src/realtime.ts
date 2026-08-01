/**
 * STOMP destination names.
 *
 * Mirrors {@code Destinations} in platform-common. The server authorizes
 * subscriptions by exact prefix, so these must stay in sync.
 */

export const Destinations = {
  messages: (userId: number | string) => `/topic/messages/${userId}`,
  read: (chatId: number | string) => `/topic/read/${chatId}`,
  typing: (chatId: number | string) => `/topic/typing/${chatId}`,
  presence: '/topic/presence',
  /** Per-user call channel: invites and relayed SDP/ICE. */
  calls: (userId: number | string) => `/topic/calls/${userId}`,
  /** Per-call channel: lifecycle updates shared by all participants. */
  callState: (callId: string) => `/topic/call-state/${callId}`,
} as const;

export type ConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';
