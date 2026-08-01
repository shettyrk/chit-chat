import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Chat,
  ChatId,
  Message,
  PresenceStatus,
  User,
  UserId,
} from '@chitchat/shared-types';
import { isChatStatusEvent } from '@chitchat/shared-types';

import { sortChatsByActivity } from '../../lib/chats';
import type { ChatMessage } from '../../lib/types';
import { useAuthenticatedSession } from '../../providers/SessionProvider';
import { useRealtime } from '../../providers/RealtimeProvider';

/** Presence is refreshed on this cadence so the server TTL never expires us. */
const PRESENCE_HEARTBEAT_MS = 120_000;

export interface ChatData {
  users: User[];
  usersById: Map<UserId, User>;
  chats: Chat[];
  messagesByChat: Record<ChatId, ChatMessage[]>;
  lastMessageByChat: Record<ChatId, Message>;
  presenceByUser: Record<UserId, PresenceStatus>;
  blockedUserIds: UserId[];
  typingUserId: UserId | null;
  loading: boolean;
}

/**
 * Owns every piece of chat state and the subscriptions that keep it fresh.
 *
 * Previously all of this lived inline in a 650-line `App` component, which made
 * it impossible to touch one concern without re-reading the rest.
 */
export function useChatData(activeChat: Chat | null) {
  const { api, session } = useAuthenticatedSession();
  const { client, status } = useRealtime();
  const currentUserId = session.user.id;

  const [users, setUsers] = useState<User[]>([]);
  const [chats, setChats] = useState<Chat[]>([]);
  const [messagesByChat, setMessagesByChat] = useState<Record<ChatId, ChatMessage[]>>({});
  const [lastMessageByChat, setLastMessageByChat] = useState<Record<ChatId, Message>>({});
  const [presenceByUser, setPresenceByUser] = useState<Record<UserId, PresenceStatus>>({});
  const [blockedUserIds, setBlockedUserIds] = useState<UserId[]>([]);
  const [typingUserId, setTypingUserId] = useState<UserId | null>(null);
  const [loading, setLoading] = useState(true);

  // Refs mirror state for use inside subscription callbacks, which are
  // registered once and would otherwise close over stale values.
  const activeChatRef = useRef<Chat | null>(activeChat);
  activeChatRef.current = activeChat;
  const knownChatIds = useRef<Set<ChatId>>(new Set());

  useEffect(() => {
    knownChatIds.current = new Set(chats.map((chat) => chat.id));
  }, [chats]);

  const usersById = useMemo(() => new Map(users.map((user) => [user.id, user])), [users]);

  const upsertUsers = useCallback(
    (incoming: User[]) => {
      const relevant = incoming.filter((user) => user.id !== currentUserId);
      setUsers((current) => {
        const byId = new Map(current.map((user) => [user.id, user]));
        for (const user of relevant) byId.set(user.id, user);
        return [...byId.values()].sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
      });
    },
    [currentUserId],
  );

  const rememberLastMessage = useCallback((message: Message) => {
    setLastMessageByChat((current) => {
      const existing = current[message.chatId];
      // Out-of-order delivery must not move an older message to the top.
      if (existing && new Date(existing.createdAt) > new Date(message.createdAt)) return current;
      return { ...current, [message.chatId]: message };
    });
  }, []);

  const appendMessage = useCallback((message: ChatMessage) => {
    setMessagesByChat((current) => {
      const existing = current[message.chatId] ?? [];
      const index = existing.findIndex((item) => item.id === message.id);
      // Replace rather than append when we already have it, so a status or
      // delete update lands in place.
      const next =
        index >= 0
          ? existing.map((item, position) => (position === index ? message : item))
          : [...existing, message];
      return { ...current, [message.chatId]: next };
    });
  }, []);

  const applyUpdatedChat = useCallback((updated: Chat) => {
    setChats((current) => {
      const exists = current.some((chat) => chat.id === updated.id);
      const next = exists
        ? current.map((chat) => (chat.id === updated.id ? updated : chat))
        : [updated, ...current];
      return sortChatsByActivity(next);
    });
  }, []);

  // -- initial load ------------------------------------------------------

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const [contacts, chatList, blocks] = await Promise.all([
        api.listContacts().catch(() => [] as User[]),
        api.listChats(currentUserId).catch(() => [] as Chat[]),
        api.listBlocked().catch(() => [] as UserId[]),
      ]);
      if (cancelled) return;

      setUsers(contacts.filter((user) => user.id !== currentUserId));
      setChats(sortChatsByActivity(chatList));
      setBlockedUserIds(blocks.map(Number));

      // Two bulk calls instead of one request per chat and per contact, which
      // is what the previous implementation did.
      const [latest, presence] = await Promise.all([
        api.getLatestMessages(chatList.map((chat) => chat.id)).catch(() => [] as Message[]),
        api.getPresenceBulk(contacts.map((user) => user.id)).catch(() => []),
      ]);
      if (cancelled) return;

      setLastMessageByChat(
        Object.fromEntries(latest.map((message) => [message.chatId, message])),
      );
      setPresenceByUser(
        Object.fromEntries(presence.map((entry) => [entry.userId, entry.status])),
      );
      setLoading(false);
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [api, currentUserId]);

  // -- presence heartbeat -------------------------------------------------

  useEffect(() => {
    void api.setOnline(currentUserId).catch(() => {});
    const heartbeat = window.setInterval(() => {
      void api.setOnline(currentUserId).catch(() => {});
    }, PRESENCE_HEARTBEAT_MS);

    // `pagehide` fires on tab close and on mobile background, where
    // `beforeunload` is unreliable.
    const markOffline = () => {
      void api.setOffline(currentUserId).catch(() => {});
    };
    window.addEventListener('pagehide', markOffline);

    return () => {
      window.clearInterval(heartbeat);
      window.removeEventListener('pagehide', markOffline);
      markOffline();
    };
  }, [api, currentUserId]);

  // -- live subscriptions -------------------------------------------------

  useEffect(() => {
    const unsubscribeMessages = client.onMessage(currentUserId, (message) => {
      appendMessage(message);
      rememberLastMessage(message);

      // A message from a chat we have never seen: fetch its metadata so the
      // conversation appears in the list.
      if (!knownChatIds.current.has(message.chatId)) {
        knownChatIds.current.add(message.chatId);
        void api.getChat(message.chatId).then(applyUpdatedChat).catch(() => {});
      }

      if (activeChatRef.current?.id === message.chatId && message.senderId !== currentUserId) {
        void api.markChatRead(message.chatId).catch(() => {});
      }
    });

    const unsubscribePresence = client.onPresence((event) => {
      setPresenceByUser((current) => ({ ...current, [event.userId]: event.status }));
    });

    return () => {
      unsubscribeMessages();
      unsubscribePresence();
    };
  }, [api, appendMessage, applyUpdatedChat, client, currentUserId, rememberLastMessage]);

  // Per-chat channels, resubscribed whenever the open chat changes.
  useEffect(() => {
    if (!activeChat) return undefined;
    const chatId = activeChat.id;
    let typingTimer: number | undefined;

    const unsubscribeTyping = client.onTyping(chatId, (event) => {
      if (event.userId === currentUserId) return;
      setTypingUserId(event.typing ? event.userId : null);
      if (event.typing) {
        // The sender may never send `typing: false`, so expire it locally.
        window.clearTimeout(typingTimer);
        typingTimer = window.setTimeout(() => setTypingUserId(null), 3000);
      }
    });

    const unsubscribeRead = client.onReadReceipt(chatId, (event) => {
      setMessagesByChat((current) => {
        const existing = current[chatId];
        if (!existing) return current;
        // A whole-chat receipt has no messageId and covers every message.
        const matches = (message: ChatMessage) =>
          isChatStatusEvent(event) ? true : message.id === event.messageId;
        return {
          ...current,
          [chatId]: existing.map((message) =>
            matches(message) ? { ...message, deliveryStatus: event.status } : message,
          ),
        };
      });
    });

    return () => {
      window.clearTimeout(typingTimer);
      unsubscribeTyping();
      unsubscribeRead();
      setTypingUserId(null);
    };
    // `status` is a dependency so subscriptions are re-driven after a reconnect.
  }, [activeChat, client, currentUserId, status]);

  // -- actions -----------------------------------------------------------

  const openChat = useCallback(
    async (chat: Chat) => {
      applyUpdatedChat(chat);
      try {
        const page = await api.getMessages(chat.id, { size: 50 });
        // The API returns newest-first; the UI reads oldest-first.
        const ordered = [...page.messages].reverse();
        setMessagesByChat((current) => ({ ...current, [chat.id]: ordered }));

        const newest = ordered[ordered.length - 1];
        if (newest) rememberLastMessage(newest);
        await api.markChatRead(chat.id).catch(() => {});
      } catch {
        setMessagesByChat((current) => ({ ...current, [chat.id]: [] }));
      }
    },
    [api, applyUpdatedChat, rememberLastMessage],
  );

  const loadOlderMessages = useCallback(
    async (chatId: ChatId) => {
      const existing = messagesByChat[chatId] ?? [];
      const oldest = existing[0];
      if (!oldest) return;
      const page = await api.getMessages(chatId, { before: oldest.createdAt, size: 50 });
      if (page.messages.length === 0) return;
      setMessagesByChat((current) => ({
        ...current,
        [chatId]: [...[...page.messages].reverse(), ...(current[chatId] ?? [])],
      }));
    },
    [api, messagesByChat],
  );

  const registerSentMessage = useCallback(
    (message: ChatMessage) => {
      appendMessage(message);
      rememberLastMessage(message);
    },
    [appendMessage, rememberLastMessage],
  );

  const data: ChatData = {
    users,
    usersById,
    chats: useMemo(() => sortChatsByActivity(chats, lastMessageByChat), [chats, lastMessageByChat]),
    messagesByChat,
    lastMessageByChat,
    presenceByUser,
    blockedUserIds,
    typingUserId,
    loading,
  };

  return {
    ...data,
    setBlockedUserIds,
    setChats,
    upsertUsers,
    applyUpdatedChat,
    openChat,
    loadOlderMessages,
    registerSentMessage,
  };
}
