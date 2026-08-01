import type { DeliveryStatus, Message } from '@chitchat/shared-types';

/**
 * A message plus the client's view of its delivery state.
 *
 * The server's `MessageEvent` deliberately carries no per-user status — that
 * lives in `message_status` and arrives separately on the read-receipt channel.
 * The UI folds the two together here so a bubble can render its ticks.
 */
export type ChatMessage = Message & {
  deliveryStatus?: DeliveryStatus;
  /** Set on an optimistic bubble that has not been confirmed by the server yet. */
  pending?: boolean;
};
