import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  Chat,
  ChatId,
  Message,
  PresenceStatus,
  User,
  UserId,
} from '@chitchat/shared-types';

import { readJson, writeJson } from '../../lib/storage';
import { useAuthenticatedSession } from '../../providers/SessionProvider';
import { useRealtime } from '../../providers/RealtimeProvider';

const PRESENCE_HEARTBEAT_MS = 120_000;

const cacheKey = {
  chats: (userId: UserId) => `cache:${userId}:chats`,
  users: (userId: UserId) => `cache:${userId}:users`,
  messages: (chatId: ChatId) => `cache:chat:${chatId}:messages`,
};

/**
 * Chat state for the mobile app.
 *
 * Unlike the web client this caches to AsyncStorage, so opening the app on a
 * flaky connection shows the last known conversations immediately instead of a
 * blank screen.
 */
export function useChatData() {
  const { api, session } = useAuthenticatedSession();
  const { client, status } = useRealtime();
  const currentUserId = session.user.id;

  const [users, setUsers] = useState<User[]>([]);
  const [chats, setChats] = useState<Chat[]>([]);
  const [messagesByChat, setMessagesByChat] = useState<Record<ChatId, Message[]>>({});
  const [lastMessageByChat, setLastMessageByChat] = useState<Record<ChatId, Message>>({});
  const [presenceByUser, setPresenceByUser] = useState<Record<UserId, PresenceStatus>>({});
  const [refreshing, setRefreshing] = useState(false);

  const usersById = useMemo(() => new Map(users.map((user) => [user.id, user])), [users]);

  const sortChats = useCallback(
    (list: Chat[], latest: Record<ChatId, Message>) =>
      [...list].sort((a, b) => {
        const aTime = new Date(latest[a.id]?.createdAt ?? a.createdAt).getTime();
        const bTime = new Date(latest[b.id]?.createdAt ?? b.createdAt).getTime();
        return bTime === aTime ? b.id - a.id : bTime - aTime;
      }),
    [],
  );

  // Warm from cache first so the UI is never empty on a cold start.
  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      readJson<Chat[]>(cacheKey.chats(currentUserId), []),
      readJson<User[]>(cacheKey.users(currentUserId), []),
    ]).then(([cachedChats, cachedUsers]) => {
      if (cancelled) return;
      if (cachedChats.length) setChats(cachedChats);
      if (cachedUsers.length) setUsers(cachedUsers);
    });
    return () => {
      cancelled = true;
    };
  }, [currentUserId]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const [contacts, chatList] = await Promise.all([
        api.listContacts().catch(() => [] as User[]),
        api.listChats(currentUserId).catch(() => [] as Chat[]),
      ]);

      const [latest, presence] = await Promise.all([
        api.getLatestMessages(chatList.map((chat) => chat.id)).catch(() => [] as Message[]),
        api.getPresenceBulk(contacts.map((user) => user.id)).catch(() => []),
      ]);

      const latestByChat = Object.fromEntries(latest.map((message) => [message.chatId, message]));
      setUsers(contacts);
      setLastMessageByChat(latestByChat);
      setChats(sortChats(chatList, latestByChat));
      setPresenceByUser(Object.fromEntries(presence.map((entry) => [entry.userId, entry.status])));

      void writeJson(cacheKey.chats(currentUserId), chatList);
      void writeJson(cacheKey.users(currentUserId), contacts);
    } finally {
      setRefreshing(false);
    }
  }, [api, currentUserId, sortChats]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // -- presence ----------------------------------------------------------

  useEffect(() => {
    void api.setOnline(currentUserId).catch(() => {});
    const heartbeat = setInterval(() => {
      void api.setOnline(currentUserId).catch(() => {});
    }, PRESENCE_HEARTBEAT_MS);
    return () => clearInterval(heartbeat);
  }, [api, currentUserId]);

  // -- live messages ------------------------------------------------------

  const appendMessage = useCallback((message: Message) => {
    setMessagesByChat((current) => {
      const existing = current[message.chatId] ?? [];
      const index = existing.findIndex((item) => item.id === message.id);
      const next =
        index >= 0
          ? existing.map((item, position) => (position === index ? message : item))
          : [...existing, message];
      void writeJson(cacheKey.messages(message.chatId), next.slice(-100));
      return { ...current, [message.chatId]: next };
    });
    setLastMessageByChat((current) => {
      const existing = current[message.chatId];
      if (existing && new Date(existing.createdAt) > new Date(message.createdAt)) return current;
      return { ...current, [message.chatId]: message };
    });
  }, []);

  useEffect(() => {
    const unsubscribeMessages = client.onMessage(currentUserId, appendMessage);
    const unsubscribePresence = client.onPresence((event) => {
      setPresenceByUser((current) => ({ ...current, [event.userId]: event.status }));
    });
    return () => {
      unsubscribeMessages();
      unsubscribePresence();
    };
  }, [appendMessage, client, currentUserId, status]);

  // Re-sort whenever a new message lands.
  useEffect(() => {
    setChats((current) => sortChats(current, lastMessageByChat));
  }, [lastMessageByChat, sortChats]);

  const openChat = useCallback(
    async (chatId: ChatId) => {
      // Show cached history immediately, then replace it with the server's.
      const cached = await readJson<Message[]>(cacheKey.messages(chatId), []);
      if (cached.length) {
        setMessagesByChat((current) => ({ ...current, [chatId]: cached }));
      }
      try {
        const page = await api.getMessages(chatId, { size: 50 });
        const ordered = [...page.messages].reverse();
        setMessagesByChat((current) => ({ ...current, [chatId]: ordered }));
        void writeJson(cacheKey.messages(chatId), ordered.slice(-100));
        await api.markChatRead(chatId).catch(() => {});
      } catch {
        // Offline: the cached history stays on screen.
      }
    },
    [api],
  );

  return {
    users,
    usersById,
    chats,
    messagesByChat,
    lastMessageByChat,
    presenceByUser,
    refreshing,
    refresh,
    openChat,
    appendMessage,
    setChats,
    setUsers,
  };
}
