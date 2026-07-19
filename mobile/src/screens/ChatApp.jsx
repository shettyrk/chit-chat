import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Image as NativeImage, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as Contacts from 'expo-contacts';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Notifications from 'expo-notifications';
import { Client } from '@stomp/stompjs';
import { styles } from '../styles';
import { absoluteMediaUrl } from '../config';
import { DEFAULT_NOTIFICATION_SETTINGS, DEFAULT_SETTINGS, PROFILE_ABOUT, STORAGE_KEYS } from '../constants';
import { readJson, writeJson } from '../utils/storage';
import {
  chatsKey,
  contactPhonesFromDeviceContacts,
  dayLabel,
  dedupeChats,
  fileNameFromUrl,
  formatTime,
  messagesKey,
  messagePreview,
  parseJson,
  sortChatsByActivity,
  uploadErrorMessage,
  upsertMessage,
  usersKey
} from '../utils/chat';
import { UserAvatar } from '../components/UserAvatar';
import { SettingSwitch } from '../components/SettingSwitch';

export function ChatApp({ api, apiBaseUrl, webSocketUrl, session, onLogout, onSessionUserUpdate }) {
  const [users, setUsers] = useState([]);
  const [chats, setChats] = useState([]);
  const [activeChat, setActiveChat] = useState(null);
  const [messages, setMessages] = useState([]);
  const [lastMessageByChat, setLastMessageByChat] = useState({});
  const [presenceByUser, setPresenceByUser] = useState({});
  const [text, setText] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [replyTo, setReplyTo] = useState(null);
  const [loading, setLoading] = useState(false);
  const [contactSyncing, setContactSyncing] = useState(false);
  const [contactPhone, setContactPhone] = useState('');
  const [sending, setSending] = useState(false);
  const [socketStatus, setSocketStatus] = useState('Connecting');
  const [socketConnected, setSocketConnected] = useState(false);
  const [typingUserId, setTypingUserId] = useState(null);
  const [groupBuilderOpen, setGroupBuilderOpen] = useState(false);
  const [groupName, setGroupName] = useState('New Group');
  const [selectedMemberIds, setSelectedMemberIds] = useState([]);
  const [groupQuery, setGroupQuery] = useState('');
  const [groupBusy, setGroupBusy] = useState(false);
  const [groupError, setGroupError] = useState('');
  const [query, setQuery] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [chatInfoOpen, setChatInfoOpen] = useState(false);
  const [blockedUserIds, setBlockedUserIds] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [profileForm, setProfileForm] = useState({
    name: session.user.name || '',
    about: session.user.about || PROFILE_ABOUT,
    avatarUrl: session.user.avatarUrl || ''
  });

  const activeChatRef = useRef(null);
  const chatsRef = useRef([]);
  const knownChatIdsRef = useRef(new Set());
  const lastMessageByChatRef = useRef({});
  const stompRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const settingsRef = useRef(DEFAULT_SETTINGS);

  useEffect(() => {
    activeChatRef.current = activeChat;
  }, [activeChat]);

  useEffect(() => {
    setProfileForm({
      name: session.user.name || '',
      about: session.user.about || PROFILE_ABOUT,
      avatarUrl: session.user.avatarUrl || ''
    });
  }, [session.user]);

  useEffect(() => {
    chatsRef.current = chats;
    knownChatIdsRef.current = new Set(chats.map((chat) => chat.id));
  }, [chats]);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      readJson(STORAGE_KEYS.settings, null),
      readJson(STORAGE_KEYS.notificationSettings, null)
    ]).then(([storedSettings, legacyNotifications]) => {
      if (!mounted) return;
      const migratedNotifications = legacyNotifications ? {
        messageNotifications: legacyNotifications.enabled ?? DEFAULT_NOTIFICATION_SETTINGS.enabled,
        groupNotifications: legacyNotifications.enabled ?? DEFAULT_NOTIFICATION_SETTINGS.enabled,
        messagePreviews: legacyNotifications.previews ?? DEFAULT_SETTINGS.messagePreviews,
        sound: legacyNotifications.sound ?? DEFAULT_SETTINGS.sound
      } : {};
      setSettings({ ...DEFAULT_SETTINGS, ...migratedNotifications, ...(storedSettings || {}) });
      setSettingsLoaded(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    settingsRef.current = settings;
    if (!settingsLoaded) return;
    writeJson(STORAGE_KEYS.settings, settings).catch(() => {});
  }, [settings, settingsLoaded]);

  const cacheMessages = useCallback((chatId, nextMessages) => {
    writeJson(messagesKey(chatId), nextMessages).catch(() => {});
  }, []);

  const cacheIncomingMessage = useCallback(async (message) => {
    const cached = await readJson(messagesKey(message.chatId), []);
    await writeJson(messagesKey(message.chatId), upsertMessage(cached, message));
  }, []);

  const updateChats = useCallback((updater) => {
    setChats((current) => {
      const nextChats = sortChatsByActivity(
        typeof updater === 'function' ? updater(current) : updater,
        lastMessageByChatRef.current
      );
      writeJson(chatsKey(session.user.id), nextChats).catch(() => {});
      return nextChats;
    });
  }, [session.user.id]);

  const markMessagesRead = useCallback((chatId, chatMessages) => {
    if (!settings.readReceipts) return;
    chatMessages
      .filter((message) => message.senderId !== session.user.id)
      .forEach((message) => {
        api.patch(`/api/messages/${message.id}/status`, {
          chatId,
          userId: session.user.id,
          status: 'READ'
        }).catch(() => {});
      });
  }, [api, session.user.id, settings.readReceipts]);

  const updateSetting = useCallback((key, value) => {
    setSettings((current) => ({ ...current, [key]: value }));
  }, []);

  const rememberLastMessage = useCallback((message) => {
    if (!message?.chatId) return;
    const chatId = Number(message.chatId);
    const existing = lastMessageByChatRef.current[chatId];
    const existingTime = new Date(existing?.timestamp || 0).getTime();
    const messageTime = new Date(message.timestamp || Date.now()).getTime();
    if (existing && existingTime > messageTime) return;
    const nextLastMessages = { ...lastMessageByChatRef.current, [chatId]: message };
    lastMessageByChatRef.current = nextLastMessages;
    setLastMessageByChat(nextLastMessages);
    setChats((current) => {
      const nextChats = sortChatsByActivity(current, nextLastMessages);
      writeJson(chatsKey(session.user.id), nextChats).catch(() => {});
      return nextChats;
    });
  }, [session.user.id]);

  const hydrateLastMessages = useCallback(async (chatList) => {
    const latestMessages = await Promise.all(
      chatList.map((chat) =>
        api.get(`/api/messages/chats/${chat.id}`)
          .then(({ data }) => {
            if (Array.isArray(data)) {
              writeJson(messagesKey(chat.id), data).catch(() => {});
              return data[data.length - 1] || null;
            }
            return null;
          })
          .catch(async () => {
            const cached = await readJson(messagesKey(chat.id), []);
            return cached[cached.length - 1] || null;
          })
      )
    );
    const nextLastMessages = latestMessages.filter(Boolean).reduce((acc, message) => {
      acc[Number(message.chatId)] = message;
      return acc;
    }, { ...lastMessageByChatRef.current });
    lastMessageByChatRef.current = nextLastMessages;
    setLastMessageByChat(nextLastMessages);
    setChats((current) => {
      const nextChats = sortChatsByActivity(current, nextLastMessages);
      writeJson(chatsKey(session.user.id), nextChats).catch(() => {});
      return nextChats;
    });
  }, [api, session.user.id]);

  const requestNotificationPermission = useCallback(async () => {
    try {
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('messages', {
          name: 'Messages',
          importance: Notifications.AndroidImportance.DEFAULT,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: '#00a884'
        });
      }
      const current = await Notifications.getPermissionsAsync();
      let status = current.status;
      if (status !== 'granted') {
        const requested = await Notifications.requestPermissionsAsync();
        status = requested.status;
      }
      if (status !== 'granted') {
        Alert.alert('Notifications disabled', 'Allow notifications in system settings to receive message alerts.');
        return false;
      }
      return true;
    } catch {
      Alert.alert('Notifications unavailable', 'This device could not enable notifications right now.');
      return false;
    }
  }, []);

  const setNotificationPreference = useCallback(async (key, enabled) => {
    if (enabled) {
      const allowed = await requestNotificationPermission();
      if (!allowed) {
        updateSetting(key, false);
        return;
      }
    }
    updateSetting(key, enabled);
  }, [requestNotificationPermission, updateSetting]);

  const notifyIncomingMessage = useCallback((message) => {
    const currentSettings = settingsRef.current;
    if (activeChatRef.current?.id === message.chatId) return;
    const chat = chatsRef.current.find((item) => item.id === message.chatId);
    const groupMessage = chat?.type === 'GROUP';
    if (groupMessage && !currentSettings.groupNotifications) return;
    if (!groupMessage && !currentSettings.messageNotifications) return;
    const body = currentSettings.messagePreviews
      ? messagePreview(message)
      : 'New message';
    Notifications.scheduleNotificationAsync({
      content: {
        title: groupMessage ? 'New Chit Chat group message' : 'New Chit Chat message',
        body,
        sound: currentSettings.sound ? 'default' : undefined,
        data: { chatId: message.chatId }
      },
      trigger: null
    }).catch(() => {});
  }, []);

  const loadLocalCache = useCallback(async () => {
    const [cachedUsers, cachedChats] = await Promise.all([
      readJson(usersKey(session.user.id), []),
      readJson(chatsKey(session.user.id), [])
    ]);
    const nextChats = sortChatsByActivity(cachedChats, lastMessageByChatRef.current);
    setUsers(cachedUsers);
    setChats(nextChats);
    hydrateLastMessages(nextChats).catch(() => {});
  }, [hydrateLastMessages, session.user.id]);

  const upsertUsers = useCallback(async (nextUsers) => {
    const safeUsers = nextUsers.filter((user) => user?.id && user.id !== session.user.id);
    let merged = [];
    setUsers((current) => {
      const byId = new Map(current.map((user) => [user.id, user]));
      safeUsers.forEach((user) => byId.set(user.id, user));
      merged = [...byId.values()].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      return merged;
    });
    await writeJson(usersKey(session.user.id), merged);
    return merged;
  }, [session.user.id]);

  const refreshSavedContacts = useCallback(async () => {
    const { data } = await api.get('/api/users/contacts');
    const contacts = data.filter((user) => user.id !== session.user.id);
    setUsers(contacts);
    await writeJson(usersKey(session.user.id), contacts);
    return contacts;
  }, [api, session.user.id]);

  const refreshBlockedUsers = useCallback(async () => {
    const { data } = await api.get('/api/users/blocks').catch(() => ({ data: [] }));
    setBlockedUserIds((data || []).map(Number));
  }, [api]);

  const saveContactByPhone = useCallback(async (phone, { prompt = true } = {}) => {
    const trimmedPhone = phone.trim();
    if (!trimmedPhone) {
      if (prompt) Alert.alert('Phone required', 'Enter a phone number to save.');
      return null;
    }
    try {
      const { data } = await api.post('/api/users/contacts', { phone: trimmedPhone });
      setContactPhone('');
      if (data.user) {
        await upsertUsers([data.user]);
        if (prompt) Alert.alert('Contact saved', `${data.user.name} is now in your contacts.`);
      } else if (prompt) {
        Alert.alert('Number saved', 'The profile will appear after that user joins.');
      }
      return data.user || null;
    } catch (error) {
      if (prompt) Alert.alert('Contact failed', error?.response?.data?.message || 'Contact could not be saved.');
      return null;
    }
  }, [api, upsertUsers]);

  const scanRegisteredContacts = useCallback(async ({ prompt = true } = {}) => {
    setContactSyncing(true);
    try {
      const permission = prompt ? await Contacts.requestPermissionsAsync() : await Contacts.getPermissionsAsync();
      if (permission.status !== 'granted') {
        if (prompt) Alert.alert('Contacts unavailable', 'Allow contact access to find people who use Chit Chat.');
        return null;
      }

      const result = await Contacts.getContactsAsync({
        fields: [Contacts.Fields.PhoneNumbers],
        pageSize: 2000
      });
      const phones = contactPhonesFromDeviceContacts(result.data || []);
      if (!phones.length) {
        setUsers([]);
        await writeJson(usersKey(session.user.id), []);
        if (prompt) Alert.alert('No phone numbers', 'No phone numbers were found in contacts.');
        return [];
      }

      const { data } = await api.post('/api/users/contacts/lookup', { phones });
      const matchedUsers = data.filter((user) => user.id !== session.user.id);
      await Promise.all(matchedUsers.map((user) => api.post('/api/users/contacts', { phone: user.phone }).catch(() => null)));
      await upsertUsers(matchedUsers);
      if (prompt) Alert.alert('Contacts synced', `${matchedUsers.length} registered contact${matchedUsers.length === 1 ? '' : 's'} found.`);
      return matchedUsers;
    } catch {
      if (prompt) Alert.alert('Contact sync failed', 'Could not scan contacts right now.');
      return null;
    } finally {
      setContactSyncing(false);
    }
  }, [api, session.user.id, upsertUsers]);

  const sync = useCallback(async () => {
    setLoading(true);
    try {
      await api.post(`/api/presence/${session.user.id}/online`).catch(() => {});
      const [registeredContacts, savedContacts, chatResponse] = await Promise.all([
        scanRegisteredContacts({ prompt: false }),
        refreshSavedContacts().catch(() => null),
        api.get(`/api/chats/users/${session.user.id}`),
        refreshBlockedUsers()
      ]);
      const otherUsers = Array.isArray(registeredContacts)
        ? registeredContacts.filter((user) => user.id !== session.user.id)
        : Array.isArray(savedContacts)
          ? savedContacts
          : await readJson(usersKey(session.user.id), []);
      const nextChats = sortChatsByActivity(chatResponse.data, lastMessageByChatRef.current);
      setChats(nextChats);
      if (Array.isArray(registeredContacts)) setUsers(otherUsers);
      await writeJson(chatsKey(session.user.id), nextChats);
      hydrateLastMessages(nextChats).catch(() => {});
      const presenceResponses = await Promise.all(
        otherUsers.map((user) => api.get(`/api/presence/${user.id}`).catch(() => ({ data: { userId: user.id, status: 'OFFLINE' } })))
      );
      setPresenceByUser(Object.fromEntries(presenceResponses.map(({ data }) => [Number(data.userId), data.status])));
    } catch {
      Alert.alert('Sync failed', 'Showing locally cached chats and contacts.');
    } finally {
      setLoading(false);
    }
  }, [api, hydrateLastMessages, refreshBlockedUsers, refreshSavedContacts, scanRegisteredContacts, session.user.id]);

  useEffect(() => {
    loadLocalCache().then(sync);
    const heartbeat = setInterval(() => {
      api.post(`/api/presence/${session.user.id}/online`).catch(() => {});
    }, 120000);
    return () => {
      clearInterval(heartbeat);
      api.post(`/api/presence/${session.user.id}/offline`).catch(() => {});
    };
  }, [api, loadLocalCache, session.user.id, sync]);

  useEffect(() => {
    let disposed = false;
    const client = new Client({
      appendMissingNULLonIncoming: true,
      connectHeaders: session.token ? { Authorization: `Bearer ${session.token}` } : {},
      debug: () => {},
      heartbeatIncoming: 0,
      heartbeatOutgoing: 20000,
      reconnectDelay: 3000,
      webSocketFactory: () => new WebSocket(webSocketUrl)
    });

    client.onConnect = () => {
      if (disposed) return;
      setSocketConnected(true);
      setSocketStatus('Live');

      client.subscribe(`/topic/messages/${session.user.id}`, (frame) => {
        const incoming = parseJson(frame.body);
        if (!incoming?.id) return;
        const message = { ...incoming, status: incoming.status || 'SENT' };
        rememberLastMessage(message);
        cacheIncomingMessage(message).catch(() => {});
        if (activeChatRef.current?.id === message.chatId) {
          setMessages((current) => {
            const nextMessages = upsertMessage(current, message);
            cacheMessages(message.chatId, nextMessages);
            return nextMessages;
          });
          markMessagesRead(message.chatId, [message]);
        } else {
          notifyIncomingMessage(message);
        }
        if (!knownChatIdsRef.current.has(message.chatId)) {
          api.get(`/api/chats/${message.chatId}`).then(({ data }) => {
            updateChats((current) => current.some((chat) => chat.id === data.id) ? current : [data, ...current]);
          }).catch(() => {});
        }
      });

      client.subscribe('/topic/presence', (frame) => {
        const event = parseJson(frame.body);
        if (!event?.userId) return;
        setPresenceByUser((current) => ({ ...current, [Number(event.userId)]: event.status }));
      });
    };

    client.onStompError = () => {
      if (!disposed) setSocketStatus('Socket error');
    };
    client.onWebSocketClose = () => {
      if (!disposed) {
        setSocketConnected(false);
        setSocketStatus('Reconnecting');
      }
    };
    client.onWebSocketError = () => {
      if (!disposed) setSocketStatus('Socket error');
    };

    setSocketStatus('Connecting');
    stompRef.current = client;
    client.activate();
    return () => {
      disposed = true;
      setSocketConnected(false);
      stompRef.current = null;
      client.deactivate();
    };
  }, [api, cacheIncomingMessage, cacheMessages, markMessagesRead, notifyIncomingMessage, rememberLastMessage, session.token, session.user.id, updateChats, webSocketUrl]);

  useEffect(() => {
    if (!activeChat || !socketConnected || !stompRef.current?.connected) return undefined;
    const client = stompRef.current;
    const typingSub = client.subscribe(`/topic/typing/${activeChat.id}`, (frame) => {
      const event = parseJson(frame.body);
      if (!event || Number(event.userId) === session.user.id) return;
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      setTypingUserId(event.typing ? Number(event.userId) : null);
      if (event.typing) {
        typingTimeoutRef.current = setTimeout(() => setTypingUserId(null), 1800);
      }
    });
    const readSub = client.subscribe(`/topic/read/${activeChat.id}`, (frame) => {
      const event = parseJson(frame.body);
      if (!event?.messageId) return;
      setMessages((current) => {
        const nextMessages = current.map((message) =>
          message.id === event.messageId ? { ...message, status: event.status } : message
        );
        cacheMessages(activeChat.id, nextMessages);
        return nextMessages;
      });
    });
    return () => {
      typingSub.unsubscribe();
      readSub.unsubscribe();
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      setTypingUserId(null);
    };
  }, [activeChat, cacheMessages, session.user.id, socketConnected]);

  const openChat = async (chat) => {
    setSettingsOpen(false);
    setChatInfoOpen(false);
    setActiveChat(chat);
    setTypingUserId(null);
    setReplyTo(null);
    setAttachments([]);
    const cached = await readJson(messagesKey(chat.id), []);
    setMessages(cached);
    if (cached.length) rememberLastMessage(cached[cached.length - 1]);
    try {
      const { data } = await api.get(`/api/messages/chats/${chat.id}`);
      setMessages(data);
      await writeJson(messagesKey(chat.id), data);
      if (data.length) rememberLastMessage(data[data.length - 1]);
      markMessagesRead(chat.id, data);
    } catch {
      Alert.alert('Offline cache', 'Could not refresh this conversation.');
    }
  };

  const createPrivateChat = async (otherUserId) => {
    const existing = dedupeChats(chats).find((chat) => chat.type === 'PRIVATE' && chat.memberIds.includes(otherUserId));
    if (existing) return openChat(existing);
    const { data } = await api.post('/api/chats', { type: 'PRIVATE', memberIds: [session.user.id, otherUserId] });
    updateChats([data, ...chats]);
    return openChat(data);
  };

  const toggleGroupMember = (userId) => {
    setGroupError('');
    setSelectedMemberIds((current) =>
      current.includes(userId) ? current.filter((id) => id !== userId) : [...current, userId]
    );
  };

  const resetGroupBuilder = () => {
    setGroupName('New Group');
    setSelectedMemberIds([]);
    setGroupQuery('');
    setGroupError('');
  };

  const createGroup = async () => {
    setGroupError('');
    if (!selectedMemberIds.length) {
      setGroupError('Choose at least one person for the group.');
      return;
    }
    setGroupBusy(true);
    try {
      const { data } = await api.post('/api/chats', {
        type: 'GROUP',
        name: groupName.trim() || 'New group',
        memberIds: [...new Set([session.user.id, ...selectedMemberIds])]
      });
      updateChats([data, ...chats]);
      setGroupBuilderOpen(false);
      resetGroupBuilder();
      openChat(data);
    } catch (error) {
      setGroupError(error?.response?.data?.message || 'Group could not be created.');
    } finally {
      setGroupBusy(false);
    }
  };

  const applyUpdatedChat = useCallback((updatedChat) => {
    setActiveChat((current) => current?.id === updatedChat.id ? updatedChat : current);
    updateChats((current) => current.map((chat) => chat.id === updatedChat.id ? updatedChat : chat));
  }, [updateChats]);

  const addGroupMember = async (userId) => {
    if (!activeChat) return;
    const { data } = await api.post(`/api/chats/${activeChat.id}/members/${userId}`);
    applyUpdatedChat(data);
  };

  const promoteGroupAdmin = async (userId) => {
    if (!activeChat) return;
    const { data } = await api.post(`/api/chats/${activeChat.id}/admins/${userId}`);
    applyUpdatedChat(data);
  };

  const demoteGroupAdmin = async (userId) => {
    if (!activeChat) return;
    const { data } = await api.delete(`/api/chats/${activeChat.id}/admins/${userId}`);
    applyUpdatedChat(data);
  };

  const removeGroupMember = async (userId) => {
    if (!activeChat) return;
    const { data } = await api.delete(`/api/chats/${activeChat.id}/members/${userId}`);
    if (userId === session.user.id) {
      updateChats((current) => current.filter((chat) => chat.id !== activeChat.id));
      setActiveChat(null);
      setChatInfoOpen(false);
      return;
    }
    applyUpdatedChat(data);
  };

  const blockUser = async (userId) => {
    const { data } = await api.post(`/api/users/blocks/${userId}`);
    setBlockedUserIds((data || []).map(Number));
    Alert.alert('Contact blocked', 'Private messages with this contact are blocked.');
  };

  const unblockUser = async (userId) => {
    const { data } = await api.delete(`/api/users/blocks/${userId}`);
    setBlockedUserIds((data || []).map(Number));
    Alert.alert('Contact unblocked', 'You can send messages in this private chat again.');
  };

  const reportUser = async (userId) => {
    await api.post('/api/users/reports', {
      reportedUserId: userId,
      chatId: activeChat?.id,
      reason: 'Reported from Chit Chat mobile'
    });
    Alert.alert('Report submitted', 'Thanks. The report was recorded.');
  };

  const saveProfile = async () => {
    try {
      const { data } = await api.patch(`/api/users/${session.user.id}/profile`, profileForm);
      await onSessionUserUpdate?.(data);
      await upsertUsers([data]);
      Alert.alert('Profile saved', 'Your profile was updated.');
    } catch (error) {
      Alert.alert('Profile failed', error?.response?.data?.message || 'Profile could not be saved.');
    }
  };

  const deleteAccount = async () => {
    Alert.alert('Delete account', 'Your profile will be anonymized and you will be logged out.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete('/api/users/me');
            await onLogout();
          } catch {
            Alert.alert('Delete failed', 'Account could not be deleted right now.');
          }
        }
      }
    ]);
  };

  const sendTyping = useCallback((typing) => {
    const chat = activeChatRef.current;
    if (!chat) return;
    api.post('/api/presence/typing', { chatId: chat.id, userId: session.user.id, typing }).catch(() => {});
  }, [api, session.user.id]);

  const pickImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Photos unavailable', 'Photo library access is required to attach an image.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      allowsMultipleSelection: true,
      quality: 0.85
    });
    if (!result.canceled && result.assets?.length) {
      const nextAttachments = result.assets.map((asset) => ({
        uri: asset.uri,
        name: asset.fileName || `image-${Date.now()}.jpg`,
        type: asset.mimeType || 'image/jpeg'
      }));
      setAttachments((current) => [...current, ...nextAttachments].slice(0, 10));
    }
  };

  const pickFile = async () => {
    const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: true });
    if (!result.canceled && result.assets?.length) {
      const nextAttachments = result.assets.map((asset) => ({
        uri: asset.uri,
        name: asset.name || `file-${Date.now()}`,
        type: asset.mimeType || 'application/octet-stream'
      }));
      setAttachments((current) => [...current, ...nextAttachments].slice(0, 10));
    }
  };

  const removeAttachment = (index) => {
    setAttachments((current) => current.filter((_, currentIndex) => currentIndex !== index));
  };

  const uploadAttachment = async (file) => {
    const form = new FormData();
    form.append('file', {
      uri: file.uri,
      name: file.name,
      type: file.type
    });
    const { data } = await api.post('/api/messages/media', form, { timeout: 120000 });
    return data.url;
  };

  const send = async () => {
    const content = text.trim();
    if (activeBlocked) return;
    if ((!content && attachments.length === 0) || !activeChat || sending) return;
    const pendingText = text;
    const pendingAttachments = attachments;
    const recipients = activeChat.memberIds.filter((id) => id !== session.user.id);
    const pendingReplyTo = replyTo;
    setText('');
    setAttachments([]);
    setReplyTo(null);
    setSending(true);
    try {
      const sendMessage = async ({ messageContent, type, mediaUrl }) => {
        const { data } = await api.post('/api/messages', {
          chatId: activeChat.id,
          senderId: session.user.id,
          recipientIds: recipients,
          content: messageContent,
          type,
          mediaUrl,
          replyToMessageId: pendingReplyTo?.id || null
        });
        const sentMessage = { ...data, status: 'SENT' };
        setMessages((current) => {
          const nextMessages = upsertMessage(current, sentMessage);
          cacheMessages(activeChat.id, nextMessages);
          return nextMessages;
        });
        rememberLastMessage(sentMessage);
      };
      if (pendingAttachments.length === 0) {
        await sendMessage({ messageContent: pendingText, type: 'TEXT', mediaUrl: null });
      } else {
        for (const [index, pendingAttachment] of pendingAttachments.entries()) {
          const mediaUrl = await uploadAttachment(pendingAttachment);
          await sendMessage({
            messageContent: index === 0 ? pendingText : '',
            type: pendingAttachment.type?.startsWith('image/') ? 'IMAGE' : 'FILE',
            mediaUrl
          });
        }
      }
      sendTyping(false);
    } catch (error) {
      setText(pendingText);
      setAttachments(pendingAttachments);
      setReplyTo(pendingReplyTo);
      Alert.alert('Send failed', uploadErrorMessage(error));
    } finally {
      setSending(false);
    }
  };

  const userName = (userId) => users.find((user) => user.id === userId)?.name || 'Someone';

  const titleForChat = (chat) => {
    if (chat.name) return chat.name;
    if (chat.type === 'GROUP') return 'Group chat';
    const otherUserId = chat.memberIds.find((id) => id !== session.user.id);
    return users.find((user) => user.id === otherUserId)?.name || `Private chat #${chat.id}`;
  };

  const subtitleForChat = (chat) => {
    if (chat.type === 'GROUP') return `${chat.memberIds.length} members`;
    const otherUserId = chat.memberIds.find((id) => id !== session.user.id);
    return presenceByUser[otherUserId] || 'OFFLINE';
  };

  const activeSubtitle = activeChat
    ? typingUserId
      ? `${userName(typingUserId)} is typing`
      : subtitleForChat(activeChat)
    : '';
  const searchText = query.trim().toLowerCase();
  const visibleChats = sortChatsByActivity(chats, lastMessageByChat).filter((chat) => {
    if (!searchText) return true;
    return `${titleForChat(chat)} ${subtitleForChat(chat)} ${messagePreview(lastMessageByChat[chat.id])}`.toLowerCase().includes(searchText);
  });
  const visibleUsers = users.filter((user) => {
    if (!searchText) return true;
    return `${user.name} ${user.phone || ''} ${presenceByUser[user.id] || ''}`.toLowerCase().includes(searchText);
  });
  const activeChatGroup = activeChat?.type === 'GROUP';
  const activeOtherUserId = activeChat?.type === 'PRIVATE'
    ? activeChat.memberIds.find((id) => id !== session.user.id)
    : null;
  const activeOtherUser = users.find((user) => user.id === activeOtherUserId);
  const activeBlocked = Boolean(activeOtherUserId && blockedUserIds.includes(activeOtherUserId));
  const activeAdminIds = activeChat?.adminIds || [];
  const currentUserIsGroupAdmin = activeChat?.type === 'GROUP'
    && (activeAdminIds.length ? activeAdminIds.includes(session.user.id) : activeChat.memberIds.includes(session.user.id));
  const effectiveAdminIds = activeAdminIds.length ? activeAdminIds : currentUserIsGroupAdmin ? [session.user.id] : [];
  const addableContacts = activeChat?.type === 'GROUP'
    ? users.filter((user) => !activeChat.memberIds.includes(user.id))
    : [];
  const activeMessages = activeChat
    ? messages.filter((message) => message.chatId === activeChat.id)
    : [];
  const groupSearchText = groupQuery.trim().toLowerCase();
  const selectedGroupUsers = users.filter((user) => selectedMemberIds.includes(user.id));
  const visibleGroupUsers = users.filter((user) => {
    if (!groupSearchText) return true;
    return `${user.name} ${user.phone || ''} ${presenceByUser[user.id] || ''}`.toLowerCase().includes(groupSearchText);
  });
  const darkMode = settings.theme === 'dark';
  const iconColor = darkMode ? '#cbd5e1' : '#334155';
  const brandColor = darkMode ? '#5eead4' : '#0f5d55';
  const themedAppStyle = [styles.app, darkMode && styles.appDark];
  const themedHeaderStyle = [styles.header, darkMode && styles.surfaceDark];
  const themedSidebarStyle = [styles.sidebar, darkMode && styles.appDark];
  const themedCardStyle = [styles.settingCard, darkMode && styles.surfaceDark];
  const themedInputStyle = [styles.input, darkMode && styles.inputDark];
  const themedTextStyle = [darkMode && styles.textDark];
  const themedMutedTextStyle = [darkMode && styles.mutedTextDark];
  const themedRowStyle = [styles.row, darkMode && styles.rowDark];
  const themedIconButtonStyle = [styles.iconButton, darkMode && styles.iconButtonDark];
  const themedMessageListStyle = [
    styles.messageList,
    settings.wallpaper === 'mint' && styles.wallpaperMint,
    settings.wallpaper === 'plain' && styles.wallpaperPlain,
    darkMode && styles.messageListDark
  ];
  const messageFontStyle = settings.fontSize === 'compact'
    ? styles.messageTextCompact
    : settings.fontSize === 'large'
      ? styles.messageTextLarge
      : null;
  const qrCells = Array.from({ length: 36 }, (_, index) => index);

  return (
    <View style={themedAppStyle}>
      <View style={themedHeaderStyle}>
        <View style={styles.headerIdentity}>
          <UserAvatar label={session.user.name} status="ONLINE" src={session.user.avatarUrl} />
          <View style={styles.headerText}>
            <Text style={[styles.headerTitle, themedTextStyle]} numberOfLines={1}>{session.user.name}</Text>
            <View style={styles.statusLine}>
              <View style={[styles.statusDot, socketConnected && styles.statusDotOnline]} />
              <Text style={[styles.headerSubtitle, themedMutedTextStyle]} numberOfLines={1}>{socketStatus}</Text>
            </View>
          </View>
        </View>
        <View style={styles.headerActions}>
          <Pressable style={themedIconButtonStyle} onPress={() => scanRegisteredContacts({ prompt: true })} disabled={contactSyncing}>
            {contactSyncing ? <ActivityIndicator size="small" color={iconColor} /> : <Feather name="user-plus" size={18} color={iconColor} />}
          </Pressable>
          <Pressable style={themedIconButtonStyle} onPress={sync} disabled={loading}>
            {loading ? <ActivityIndicator size="small" color={iconColor} /> : <Feather name="refresh-cw" size={18} color={iconColor} />}
          </Pressable>
          <Pressable style={themedIconButtonStyle} onPress={() => {
            setActiveChat(null);
            setSettingsOpen(true);
          }}>
            <Feather name="settings" size={18} color={iconColor} />
          </Pressable>
          <Pressable style={themedIconButtonStyle} onPress={onLogout}>
            <Feather name="log-out" size={18} color={iconColor} />
          </Pressable>
        </View>
      </View>

      {settingsOpen ? (
        <ScrollView style={themedSidebarStyle} contentContainerStyle={styles.sidebarContent}>
          <View style={styles.settingsHeader}>
            <Pressable style={styles.backButton} onPress={() => setSettingsOpen(false)}>
              <Feather name="chevron-left" size={24} color={brandColor} />
            </Pressable>
            <Text style={[styles.settingsTitle, themedTextStyle]}>Settings</Text>
          </View>

          <View style={[styles.mobileProfileCard, darkMode && styles.surfaceDark]}>
            <UserAvatar label={session.user.name} status="ONLINE" size={54} src={session.user.avatarUrl} />
            <View style={styles.rowText}>
              <Text style={[styles.rowTitle, themedTextStyle]} numberOfLines={1}>{session.user.name}</Text>
              <Text style={[styles.rowSubtitle, themedMutedTextStyle]} numberOfLines={1}>{session.user.phone}</Text>
            </View>
          </View>

          <Text style={[styles.sectionTitle, themedMutedTextStyle]}>Profile</Text>
          <View style={themedCardStyle}>
            <View style={styles.profilePreview}>
              <UserAvatar label={profileForm.name} status="ONLINE" size={58} src={profileForm.avatarUrl} />
              <View style={styles.rowText}>
                <Text style={[styles.rowTitle, themedTextStyle]} numberOfLines={1}>{profileForm.name || 'Your name'}</Text>
                <Text style={[styles.rowSubtitle, themedMutedTextStyle]} numberOfLines={2}>{profileForm.about || PROFILE_ABOUT}</Text>
              </View>
            </View>
            <TextInput
              style={themedInputStyle}
              value={profileForm.name}
              onChangeText={(value) => setProfileForm((current) => ({ ...current, name: value }))}
              placeholder="Display name"
              placeholderTextColor={darkMode ? '#94a3b8' : '#64748b'}
            />
            <TextInput
              style={themedInputStyle}
              value={profileForm.about}
              onChangeText={(value) => setProfileForm((current) => ({ ...current, about: value }))}
              placeholder="About"
              placeholderTextColor={darkMode ? '#94a3b8' : '#64748b'}
              multiline
            />
            <TextInput
              style={themedInputStyle}
              value={profileForm.avatarUrl}
              onChangeText={(value) => setProfileForm((current) => ({ ...current, avatarUrl: value }))}
              autoCapitalize="none"
              placeholder="Profile photo URL"
              placeholderTextColor={darkMode ? '#94a3b8' : '#64748b'}
            />
            <View style={styles.profileMeta}>
              <Feather name="phone" size={17} color={brandColor} />
              <View style={styles.rowText}>
                <Text style={[styles.rowTitle, themedTextStyle]} numberOfLines={1}>{session.user.phone}</Text>
                <Text style={[styles.rowSubtitle, themedMutedTextStyle]} numberOfLines={1}>{session.user.phoneVerified ? 'Phone verified' : 'Phone not verified'}</Text>
              </View>
            </View>
            <View style={styles.qrShare}>
              <View style={styles.qrGrid}>
                {qrCells.map((cell) => (
                  <View key={cell} style={[styles.qrCell, (cell * 7 + 3) % 5 < 2 && styles.qrCellFilled]} />
                ))}
              </View>
              <Text style={[styles.rowSubtitle, themedMutedTextStyle]}>Profile share code</Text>
            </View>
            <Pressable style={styles.primaryButton} onPress={saveProfile}>
              <Text style={styles.primaryButtonText}>Save profile</Text>
            </Pressable>
          </View>

          <Text style={[styles.sectionTitle, themedMutedTextStyle]}>Privacy</Text>
          <View style={themedCardStyle}>
            <SettingOptionRow
              darkMode={darkMode}
              icon="shield"
              title="Last seen and online"
              value={settings.lastSeen}
              options={VISIBILITY_OPTIONS}
              onChange={(value) => updateSetting('lastSeen', value)}
            />
            <SettingOptionRow
              darkMode={darkMode}
              icon="camera"
              title="Profile photo"
              value={settings.profilePhoto}
              options={VISIBILITY_OPTIONS}
              onChange={(value) => updateSetting('profilePhoto', value)}
            />
            <SettingOptionRow
              darkMode={darkMode}
              icon="user"
              title="About"
              value={settings.aboutVisibility}
              options={VISIBILITY_OPTIONS}
              onChange={(value) => updateSetting('aboutVisibility', value)}
            />
            <SettingSwitch
              darkMode={darkMode}
              icon="check-circle"
              title="Read receipts"
              detail="Show read status when messages are read"
              value={settings.readReceipts}
              onValueChange={(value) => updateSetting('readReceipts', value)}
            />
            <SettingOptionRow
              darkMode={darkMode}
              icon="users"
              title="Group invites"
              value={settings.groupInvites}
              options={VISIBILITY_OPTIONS}
              onChange={(value) => updateSetting('groupInvites', value)}
            />
            <SettingSwitch
              darkMode={darkMode}
              icon="lock"
              title="App lock"
              detail="Require device lock before opening chats"
              value={settings.appLock}
              onValueChange={(value) => updateSetting('appLock', value)}
            />
          </View>

          <Text style={[styles.sectionTitle, themedMutedTextStyle]}>Chats</Text>
          <View style={themedCardStyle}>
            <SettingOptionRow
              darkMode={darkMode}
              icon={settings.theme === 'dark' ? 'moon' : 'sun'}
              title="Theme"
              value={settings.theme}
              options={THEME_OPTIONS}
              onChange={(value) => updateSetting('theme', value)}
            />
            <SettingOptionRow
              darkMode={darkMode}
              icon="image"
              title="Chat wallpaper"
              value={settings.wallpaper}
              options={WALLPAPER_OPTIONS}
              onChange={(value) => updateSetting('wallpaper', value)}
            />
            <SettingOptionRow
              darkMode={darkMode}
              icon="message-circle"
              title="Font size"
              value={settings.fontSize}
              options={FONT_OPTIONS}
              onChange={(value) => updateSetting('fontSize', value)}
            />
            <SettingSwitch
              darkMode={darkMode}
              icon="send"
              title="Enter to send"
              detail="Persist the desktop typing preference"
              value={settings.enterToSend}
              onValueChange={(value) => updateSetting('enterToSend', value)}
            />
          </View>

          <Text style={[styles.sectionTitle, themedMutedTextStyle]}>Notifications</Text>
          <View style={themedCardStyle}>
            <SettingSwitch
              darkMode={darkMode}
              icon="bell"
              title="Message notifications"
              detail="Notify for private chats"
              value={settings.messageNotifications}
              onValueChange={(value) => setNotificationPreference('messageNotifications', value)}
            />
            <SettingSwitch
              darkMode={darkMode}
              icon="users"
              title="Group notifications"
              detail="Notify for group messages"
              value={settings.groupNotifications}
              onValueChange={(value) => setNotificationPreference('groupNotifications', value)}
            />
            <SettingSwitch
              darkMode={darkMode}
              icon="message-square"
              title="Message previews"
              detail="Show message text in notifications"
              value={settings.messagePreviews}
              onValueChange={(value) => updateSetting('messagePreviews', value)}
            />
            <SettingSwitch
              darkMode={darkMode}
              icon="volume-2"
              title="Sound"
              detail="Play the default device sound"
              value={settings.sound}
              onValueChange={(value) => updateSetting('sound', value)}
            />
          </View>

          <Text style={[styles.settingsHint, themedMutedTextStyle]}>
            Remote push delivery still needs a backend device-token registration and Expo/APNs/FCM sender. This screen enables device notification permission and local alerts while the app receives live messages.
          </Text>

          <Pressable style={styles.dangerButton} onPress={deleteAccount}>
            <Text style={styles.dangerButtonText}>Delete account</Text>
          </Pressable>
        </ScrollView>
      ) : activeChat && chatInfoOpen ? (
        <ScrollView style={themedSidebarStyle} contentContainerStyle={styles.sidebarContent}>
          <View style={styles.settingsHeader}>
            <Pressable style={styles.backButton} onPress={() => setChatInfoOpen(false)}>
              <Feather name="chevron-left" size={24} color={brandColor} />
            </Pressable>
            <Text style={[styles.settingsTitle, themedTextStyle]}>{activeChat.type === 'GROUP' ? 'Group details' : 'Contact details'}</Text>
          </View>

          <View style={[styles.mobileProfileCard, darkMode && styles.surfaceDark]}>
            <UserAvatar label={titleForChat(activeChat)} status={activeChatGroup ? null : activeSubtitle} group={activeChatGroup} size={54} src={activeChatGroup ? null : activeOtherUser?.avatarUrl} />
            <View style={styles.rowText}>
              <Text style={[styles.rowTitle, themedTextStyle]} numberOfLines={1}>{titleForChat(activeChat)}</Text>
              <Text style={[styles.rowSubtitle, themedMutedTextStyle]} numberOfLines={2}>
                {activeChat.type === 'GROUP'
                  ? `${activeChat.memberIds.length} members - ${effectiveAdminIds.length} admin${effectiveAdminIds.length === 1 ? '' : 's'}`
                  : activeOtherUser?.about || 'Saved contact profile'}
              </Text>
            </View>
          </View>

          {activeChat.type === 'PRIVATE' && activeOtherUserId && (
            <>
              <Text style={[styles.sectionTitle, themedMutedTextStyle]}>Profile</Text>
              <View style={themedCardStyle}>
                <View style={styles.infoRow}>
                  <Feather name="phone" size={18} color={brandColor} />
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, themedTextStyle]} numberOfLines={1}>{activeOtherUser?.phone || 'Phone hidden'}</Text>
                    <Text style={[styles.rowSubtitle, themedMutedTextStyle]} numberOfLines={1}>{presenceByUser[activeOtherUserId] || 'OFFLINE'}</Text>
                  </View>
                </View>
              </View>
              <Text style={[styles.sectionTitle, themedMutedTextStyle]}>Safety</Text>
              <View style={themedCardStyle}>
                <Pressable style={styles.actionRow} onPress={() => activeBlocked ? unblockUser(activeOtherUserId) : blockUser(activeOtherUserId)}>
                  <Feather name="slash" size={18} color="#b42318" />
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, themedTextStyle]}>{activeBlocked ? 'Unblock contact' : 'Block contact'}</Text>
                    <Text style={[styles.rowSubtitle, themedMutedTextStyle]}>{activeBlocked ? 'Allow messages again' : 'Stop private messages'}</Text>
                  </View>
                  <Feather name="chevron-right" size={18} color="#94a3b8" />
                </Pressable>
                <Pressable style={styles.actionRow} onPress={() => reportUser(activeOtherUserId)}>
                  <Feather name="flag" size={18} color="#b42318" />
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, themedTextStyle]}>Report contact</Text>
                    <Text style={[styles.rowSubtitle, themedMutedTextStyle]}>Send a safety report</Text>
                  </View>
                  <Feather name="chevron-right" size={18} color="#94a3b8" />
                </Pressable>
              </View>
            </>
          )}

          {activeChat.type === 'GROUP' && (
            <>
              <Text style={[styles.sectionTitle, themedMutedTextStyle]}>Members</Text>
              {activeChat.memberIds.map((memberId) => {
                const member = users.find((user) => user.id === memberId);
                const isSelf = memberId === session.user.id;
                const isAdmin = effectiveAdminIds.includes(memberId);
                const name = isSelf ? 'You' : member?.name || `Member #${memberId}`;
                return (
                  <View key={memberId} style={themedRowStyle}>
                    <UserAvatar label={name} status={!isSelf && member ? presenceByUser[memberId] || 'OFFLINE' : null} size={42} src={member?.avatarUrl} />
                    <View style={styles.rowText}>
                      <Text style={[styles.rowTitle, themedTextStyle]} numberOfLines={1}>{name}</Text>
                      <Text style={[styles.rowSubtitle, themedMutedTextStyle]} numberOfLines={1}>{isAdmin ? 'Admin' : member?.phone || 'Member'}</Text>
                    </View>
                    {currentUserIsGroupAdmin && !isSelf && (
                      <View style={styles.memberActions}>
                        <Pressable style={[styles.smallIconButton, darkMode && styles.iconButtonDark]} onPress={() => isAdmin ? demoteGroupAdmin(memberId) : promoteGroupAdmin(memberId)}>
                          <Feather name={isAdmin ? 'user-minus' : 'award'} size={16} color={brandColor} />
                        </Pressable>
                        <Pressable style={[styles.smallIconButton, darkMode && styles.iconButtonDark]} onPress={() => removeGroupMember(memberId)}>
                          <Feather name="trash-2" size={16} color="#b42318" />
                        </Pressable>
                      </View>
                    )}
                  </View>
                );
              })}

              {currentUserIsGroupAdmin && (
                <>
                  <Text style={[styles.sectionTitle, themedMutedTextStyle]}>Add saved contacts</Text>
                  {addableContacts.length === 0 && <Text style={[styles.emptyText, themedMutedTextStyle]}>No saved contacts available to add</Text>}
                  {addableContacts.map((user) => (
                    <Pressable key={user.id} style={themedRowStyle} onPress={() => addGroupMember(user.id)}>
                      <UserAvatar label={user.name} status={presenceByUser[user.id] || 'OFFLINE'} size={42} src={user.avatarUrl} />
                      <View style={styles.rowText}>
                        <Text style={[styles.rowTitle, themedTextStyle]} numberOfLines={1}>{user.name}</Text>
                        <Text style={[styles.rowSubtitle, themedMutedTextStyle]} numberOfLines={1}>{user.phone}</Text>
                      </View>
                      <Feather name="user-plus" size={18} color={brandColor} />
                    </Pressable>
                  ))}
                </>
              )}

              <Pressable style={styles.dangerButton} onPress={() => removeGroupMember(session.user.id)}>
                <Text style={styles.dangerButtonText}>Leave group</Text>
              </Pressable>
            </>
          )}
        </ScrollView>
      ) : activeChat ? (
        <View style={[styles.chatPane, darkMode && styles.appDark]}>
          <View style={[styles.chatHeader, darkMode && styles.surfaceDark]}>
            <Pressable style={styles.backButton} onPress={() => setActiveChat(null)}>
              <Feather name="chevron-left" size={24} color={brandColor} />
            </Pressable>
            <UserAvatar label={titleForChat(activeChat)} status={activeChatGroup ? null : activeSubtitle} group={activeChatGroup} size={42} src={activeChatGroup ? null : activeOtherUser?.avatarUrl} />
            <View style={styles.chatHeaderText}>
              <Text style={[styles.chatTitle, themedTextStyle]} numberOfLines={1}>{titleForChat(activeChat)}</Text>
              <Text style={[styles.chatSubtitle, themedMutedTextStyle]} numberOfLines={1}>{activeSubtitle}</Text>
            </View>
            <Pressable style={themedIconButtonStyle} onPress={() => setChatInfoOpen(true)}>
              <Feather name="info" size={18} color={iconColor} />
            </Pressable>
          </View>
          <FlatList
            data={activeMessages}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={themedMessageListStyle}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={[styles.emptyText, themedMutedTextStyle]}>No messages yet</Text>}
            renderItem={({ item, index }) => {
              const own = item.senderId === session.user.id;
              const currentDay = dayLabel(item.timestamp);
              const previousDay = activeMessages[index - 1] ? dayLabel(activeMessages[index - 1].timestamp) : '';
              const showDay = currentDay !== previousDay;
              const imageUrl = item.type === 'IMAGE' ? absoluteMediaUrl(apiBaseUrl, item.mediaUrl) : null;
              const fileUrl = item.type === 'FILE' ? absoluteMediaUrl(apiBaseUrl, item.mediaUrl) : null;
              return (
                <React.Fragment>
                  {showDay && (
                    <View style={[styles.dateChip, darkMode && styles.dateChipDark]}>
                      <Text style={[styles.dateChipText, darkMode && styles.textDark]}>{currentDay}</Text>
                    </View>
                  )}
                  <View style={[styles.bubble, darkMode && styles.bubbleDark, own && styles.bubbleOwn, own && darkMode && styles.bubbleOwnDark]}>
                    {Boolean(item.replyPreview) && (
                      <Pressable style={[styles.quotedMessage, darkMode && styles.quotedMessageDark]} onPress={() => setReplyTo(item)}>
                        <Feather name="corner-up-left" size={13} color={brandColor} />
                        <Text style={[styles.quotedMessageText, themedMutedTextStyle]} numberOfLines={1}>{item.replyPreview}</Text>
                      </Pressable>
                    )}
                    {imageUrl && (
                      <NativeImage
                        style={styles.messageImage}
                        source={{ uri: imageUrl, headers: { Authorization: `Bearer ${session.token}` } }}
                      />
                    )}
                    {fileUrl && (
                      <Pressable style={styles.fileLink} onPress={() => Linking.openURL(fileUrl).catch(() => Alert.alert('Open failed', 'Could not open this file.'))}>
                        <Feather name="paperclip" size={15} color="#0369a1" />
                        <Text style={styles.fileLinkText} numberOfLines={1}>{fileNameFromUrl(item.mediaUrl)}</Text>
                      </Pressable>
                    )}
                    {Boolean(item.content) && <Text style={[styles.messageText, messageFontStyle, themedTextStyle]}>{item.content}</Text>}
                    <View style={styles.messageMeta}>
                      <Pressable style={styles.inlineReplyButton} onPress={() => setReplyTo(item)}>
                        <Feather name="corner-up-left" size={13} color={darkMode ? '#94a3b8' : '#64748b'} />
                      </Pressable>
                      <Text style={[styles.messageTime, themedMutedTextStyle]}>{formatTime(item.timestamp)}</Text>
                      {own && settings.readReceipts && <Text style={[styles.messageStatus, themedMutedTextStyle]}>{item.status === 'READ' ? 'Read' : 'Sent'}</Text>}
                    </View>
                  </View>
                </React.Fragment>
              );
            }}
          />
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            {activeBlocked && (
              <Text style={styles.composerNotice}>This contact is blocked. Unblock them from chat details to send messages.</Text>
            )}
            {replyTo && (
              <View style={[styles.replyDraft, darkMode && styles.surfaceDark]}>
                <Feather name="corner-up-left" size={16} color={brandColor} />
                <Text style={[styles.replyDraftText, themedTextStyle]} numberOfLines={1}>{replyTo.content || messagePreview(replyTo)}</Text>
                <Pressable style={[styles.clearAttachmentButton, darkMode && styles.iconButtonDark]} onPress={() => setReplyTo(null)}>
                  <Feather name="x" size={18} color={iconColor} />
                </Pressable>
              </View>
            )}
            {attachments.length > 0 && (
              <ScrollView horizontal style={[styles.attachmentPreviewStrip, darkMode && styles.surfaceDark]} contentContainerStyle={styles.attachmentPreviewContent}>
                {attachments.map((item, index) => (
                  <View key={`${item.uri}-${index}`} style={[styles.attachmentPreview, darkMode && styles.attachmentPreviewDark]}>
                    {item.type?.startsWith('image/') ? (
                      <NativeImage style={styles.attachmentPreviewImage} source={{ uri: item.uri }} />
                    ) : (
                      <Feather name="paperclip" size={22} color={brandColor} />
                    )}
                    <Text style={[styles.attachmentPreviewText, themedMutedTextStyle]} numberOfLines={1}>{item.name}</Text>
                    <Pressable style={[styles.attachmentPreviewRemove, darkMode && styles.iconButtonDark]} onPress={() => removeAttachment(index)}>
                      <Feather name="x" size={14} color={iconColor} />
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            )}
            <View style={[styles.composer, darkMode && styles.surfaceDark]}>
              <Pressable style={[styles.toolButton, darkMode && styles.iconButtonDark]} onPress={() => setText((current) => `${current}:)`)} disabled={activeBlocked}>
                <Feather name="smile" size={19} color={iconColor} />
              </Pressable>
              <Pressable style={[styles.toolButton, darkMode && styles.iconButtonDark]} onPress={pickImage} disabled={activeBlocked}>
                <Feather name="image" size={19} color={iconColor} />
              </Pressable>
              <Pressable style={[styles.toolButton, darkMode && styles.iconButtonDark]} onPress={pickFile} disabled={activeBlocked}>
                <Feather name="paperclip" size={19} color={iconColor} />
              </Pressable>
              <TextInput
                style={[styles.messageInput, darkMode && styles.inputDark, messageFontStyle]}
                value={text}
                onBlur={() => sendTyping(false)}
                onChangeText={setText}
                onFocus={() => sendTyping(true)}
                placeholder={activeBlocked ? 'Unblock to send messages' : attachments.length ? 'Add a caption' : 'Message'}
                placeholderTextColor={darkMode ? '#94a3b8' : '#64748b'}
                editable={!activeBlocked}
                multiline
              />
              <Pressable style={[styles.sendButton, (sending || activeBlocked) && styles.buttonDisabled]} onPress={send} disabled={sending || activeBlocked}>
                {sending ? <ActivityIndicator size="small" color="#ffffff" /> : <Feather name="send" size={18} color="#ffffff" />}
              </Pressable>
            </View>
          </KeyboardAvoidingView>
        </View>
      ) : (
        <ScrollView style={themedSidebarStyle} contentContainerStyle={styles.sidebarContent}>
          <View style={[styles.searchBox, darkMode && styles.inputDark]}>
            <Feather name="search" size={17} color={darkMode ? '#94a3b8' : '#64748b'} />
            <TextInput style={[styles.searchInput, themedTextStyle]} value={query} onChangeText={setQuery} placeholder="Search chats or contacts" placeholderTextColor={darkMode ? '#94a3b8' : '#64748b'} />
          </View>

          <View style={styles.contactSaveBox}>
            <TextInput
              style={[styles.contactInput, darkMode && styles.inputDark]}
              value={contactPhone}
              onChangeText={setContactPhone}
              keyboardType="phone-pad"
              placeholder="Save contact by phone"
              placeholderTextColor={darkMode ? '#94a3b8' : '#64748b'}
            />
            <Pressable style={styles.contactSaveButton} onPress={() => saveContactByPhone(contactPhone)}>
              <Feather name="user-plus" size={17} color="#ffffff" />
            </Pressable>
          </View>

          <View style={styles.quickActions}>
            <Pressable style={[styles.actionButton, contactSyncing && styles.buttonDisabled]} onPress={() => scanRegisteredContacts({ prompt: true })} disabled={contactSyncing}>
              {contactSyncing ? <ActivityIndicator size="small" color={brandColor} /> : <Feather name="user-plus" size={17} color={brandColor} />}
              <Text style={styles.actionButtonText}>{contactSyncing ? 'Scanning' : 'Scan contacts'}</Text>
            </Pressable>

            <Pressable style={styles.actionButton} onPress={() => setGroupBuilderOpen((open) => !open)}>
              <Feather name="users" size={17} color={brandColor} />
              <Text style={styles.actionButtonText}>New group</Text>
            </Pressable>
          </View>

          {groupBuilderOpen && (
            <View style={[styles.groupPanel, darkMode && styles.surfaceDark]}>
              <Text style={[styles.settingsTitle, themedTextStyle]}>New group</Text>
              <Text style={[styles.rowSubtitle, themedMutedTextStyle]}>{selectedGroupUsers.length} contact{selectedGroupUsers.length === 1 ? '' : 's'} selected</Text>
              <TextInput
                style={themedInputStyle}
                value={groupName}
                onChangeText={setGroupName}
                placeholder="Group name"
                placeholderTextColor={darkMode ? '#94a3b8' : '#64748b'}
              />
              <ScrollView horizontal style={styles.selectedMembers} contentContainerStyle={styles.selectedMembersContent}>
                {selectedGroupUsers.length === 0 ? (
                  <Text style={[styles.emptyInlineText, themedMutedTextStyle]}>No members selected</Text>
                ) : selectedGroupUsers.map((user) => (
                  <Pressable key={user.id} style={[styles.selectedMemberChip, darkMode && styles.iconButtonDark]} onPress={() => toggleGroupMember(user.id)}>
                    <UserAvatar label={user.name} size={28} src={user.avatarUrl} />
                    <Text style={[styles.selectedMemberText, themedTextStyle]} numberOfLines={1}>{user.name}</Text>
                    <Feather name="x" size={14} color={iconColor} />
                  </Pressable>
                ))}
              </ScrollView>
              <View style={[styles.searchBox, darkMode && styles.inputDark]}>
                <Feather name="search" size={17} color={darkMode ? '#94a3b8' : '#64748b'} />
                <TextInput style={[styles.searchInput, themedTextStyle]} value={groupQuery} onChangeText={setGroupQuery} placeholder="Search saved contacts" placeholderTextColor={darkMode ? '#94a3b8' : '#64748b'} />
              </View>
              {users.length === 0 && <Text style={[styles.emptyText, themedMutedTextStyle]}>Save contacts before creating a group</Text>}
              {users.length > 0 && visibleGroupUsers.length === 0 && <Text style={[styles.emptyText, themedMutedTextStyle]}>No matching saved contacts</Text>}
              {visibleGroupUsers.map((user) => {
                const selected = selectedMemberIds.includes(user.id);
                return (
                  <Pressable key={user.id} style={[styles.memberRow, darkMode && styles.rowDark, selected && styles.memberRowSelected, selected && darkMode && styles.memberRowSelectedDark]} onPress={() => toggleGroupMember(user.id)}>
                    <View style={[styles.checkBox, selected && styles.checkBoxSelected]}>
                      {selected && <Feather name="check" size={14} color="#ffffff" />}
                    </View>
                    <View style={styles.rowText}>
                      <Text style={[styles.memberName, themedTextStyle]} numberOfLines={1}>{user.name}</Text>
                      <Text style={[styles.rowSubtitle, themedMutedTextStyle]} numberOfLines={1}>{presenceByUser[user.id] || 'OFFLINE'}</Text>
                    </View>
                  </Pressable>
                );
              })}
              {groupError ? <Text style={styles.errorText}>{groupError}</Text> : null}
              <View style={styles.groupActions}>
                <Pressable style={styles.secondaryButton} onPress={() => {
                  setGroupBuilderOpen(false);
                  resetGroupBuilder();
                }}>
                  <Text style={styles.secondaryButtonText}>Cancel</Text>
                </Pressable>
                <Pressable style={[styles.primaryButton, (groupBusy || selectedMemberIds.length === 0) && styles.buttonDisabled]} onPress={createGroup} disabled={groupBusy || selectedMemberIds.length === 0}>
                  {groupBusy ? <ActivityIndicator size="small" color="#ffffff" /> : <Text style={styles.primaryButtonText}>Create group{selectedMemberIds.length ? ` (${selectedMemberIds.length + 1})` : ''}</Text>}
                </Pressable>
              </View>
              {groupBusy && (
                <Text style={[styles.rowSubtitle, themedMutedTextStyle]}>Creating group</Text>
              )}
            </View>
          )}

          <Text style={[styles.sectionTitle, themedMutedTextStyle]}>Chats</Text>
          {visibleChats.length === 0 && <Text style={[styles.emptyText, themedMutedTextStyle]}>No conversations yet</Text>}
          {visibleChats.map((chat) => {
            const chatTitle = titleForChat(chat);
            const chatSubtitle = subtitleForChat(chat);
            const latestMessage = lastMessageByChat[chat.id];
            const preview = messagePreview(latestMessage);
            const ownLatest = latestMessage?.senderId === session.user.id;
            return (
              <Pressable key={chat.id} style={themedRowStyle} onPress={() => openChat(chat)}>
                <UserAvatar label={chatTitle} status={chat.type === 'GROUP' ? null : chatSubtitle} group={chat.type === 'GROUP'} size={44} src={chat.type === 'GROUP' ? null : users.find((user) => chat.memberIds.includes(user.id))?.avatarUrl} />
                <View style={styles.rowText}>
                  <Text style={[styles.rowTitle, themedTextStyle]} numberOfLines={1}>{chatTitle}</Text>
                  <Text style={[styles.rowSubtitle, themedMutedTextStyle]} numberOfLines={1}>{preview ? `${ownLatest ? 'You: ' : ''}${preview}` : chatSubtitle}</Text>
                </View>
                <Text style={[styles.rowTime, themedMutedTextStyle]}>{latestMessage?.timestamp ? formatTime(latestMessage.timestamp) : ''}</Text>
              </Pressable>
            );
          })}
          <Text style={[styles.sectionTitle, themedMutedTextStyle]}>Saved contacts</Text>
          {visibleUsers.length === 0 && <Text style={[styles.emptyText, themedMutedTextStyle]}>Save or scan contacts to find registered people</Text>}
          {visibleUsers.map((user) => (
            <Pressable key={user.id} style={themedRowStyle} onPress={() => createPrivateChat(user.id)}>
              <UserAvatar label={user.name} status={presenceByUser[user.id] || 'OFFLINE'} size={44} src={user.avatarUrl} />
              <View style={styles.rowText}>
                <Text style={[styles.rowTitle, themedTextStyle]} numberOfLines={1}>{user.name}</Text>
                <Text style={[styles.rowSubtitle, themedMutedTextStyle]} numberOfLines={1}>{presenceByUser[user.id] || 'OFFLINE'}</Text>
              </View>
              <Feather name="message-circle" size={18} color={darkMode ? '#94a3b8' : '#64748b'} />
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const VISIBILITY_OPTIONS = [
  ['everyone', 'Everyone'],
  ['contacts', 'My contacts'],
  ['nobody', 'Nobody']
];

const THEME_OPTIONS = [
  ['light', 'Light'],
  ['dark', 'Dark']
];

const WALLPAPER_OPTIONS = [
  ['doodle', 'Doodle'],
  ['mint', 'Mint'],
  ['plain', 'Plain']
];

const FONT_OPTIONS = [
  ['compact', 'Compact'],
  ['normal', 'Normal'],
  ['large', 'Large']
];

function SettingOptionRow({ darkMode = false, icon, title, value, options, onChange }) {
  return (
    <View style={styles.settingOptionRow}>
      <View style={styles.settingSwitchIcon}>
        <Feather name={icon} size={18} color={darkMode ? '#5eead4' : '#0f5d55'} />
      </View>
      <View style={styles.rowText}>
        <Text style={[styles.settingSwitchTitle, darkMode && styles.textDark]} numberOfLines={1}>{title}</Text>
        <View style={styles.optionPills}>
          {options.map(([optionValue, label]) => {
            const active = optionValue === value;
            return (
              <Pressable
                key={optionValue}
                style={[styles.optionPill, darkMode && styles.optionPillDark, active && styles.optionPillActive]}
                onPress={() => onChange(optionValue)}
              >
                <Text style={[styles.optionPillText, darkMode && styles.mutedTextDark, active && styles.optionPillTextActive]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}
