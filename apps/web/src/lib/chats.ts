import type { Chat, Message, UserId } from '@chitchat/shared-types';

/**
 * Stable identity for a chat.
 *
 * A private chat is identified by its member pair, not its id: a race between
 * two clients can create two rows for the same pair, and both would otherwise
 * show as separate conversations.
 */
function chatIdentity(chat: Chat): string {
  if (chat.type === 'PRIVATE') {
    return `PRIVATE:${[...chat.memberIds].sort((a, b) => a - b).join(':')}`;
  }
  return `GROUP:${chat.id}`;
}

/** Collapses duplicate private chats, keeping the oldest (lowest id). */
export function dedupeChats(chats: Chat[]): Chat[] {
  const byIdentity = new Map<string, Chat>();
  for (const chat of chats) {
    const key = chatIdentity(chat);
    const existing = byIdentity.get(key);
    if (!existing || chat.id < existing.id) byIdentity.set(key, chat);
  }
  return [...byIdentity.values()];
}

export function sortChatsByActivity(
  chats: Chat[],
  lastMessageByChat: Record<number, Message | undefined> = {},
): Chat[] {
  return dedupeChats(chats).sort((a, b) => {
    const aTime = new Date(lastMessageByChat[a.id]?.createdAt ?? a.createdAt ?? 0).getTime();
    const bTime = new Date(lastMessageByChat[b.id]?.createdAt ?? b.createdAt ?? 0).getTime();
    if (aTime !== bTime) return bTime - aTime;
    return b.id - a.id;
  });
}

/** The other participant in a 1:1 chat. */
export function otherMemberId(chat: Chat, currentUserId: UserId): UserId | null {
  if (chat.type !== 'PRIVATE') return null;
  return chat.memberIds.find((id) => id !== currentUserId) ?? null;
}
