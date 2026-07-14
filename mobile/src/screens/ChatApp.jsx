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
import { DEFAULT_NOTIFICATION_SETTINGS, STORAGE_KEYS } from '../constants';
import { readJson, writeJson } from '../utils/storage';
import { chatsKey, contactPhonesFromDeviceContacts, dedupeChats, fileNameFromUrl, messagesKey, parseJson, uploadErrorMessage, upsertMessage, usersKey } from '../utils/chat';
import { UserAvatar } from '../components/UserAvatar';
import { SettingSwitch } from '../components/SettingSwitch';

export function ChatApp({ api, apiBaseUrl, webSocketUrl, session, onLogout, onSessionUserUpdate }) {
  const [users, setUsers] = useState([]);
  const [chats, setChats] = useState([]);
  const [activeChat, setActiveChat] = useState(null);
  const [messages, setMessages] = useState([]);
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
  const [query, setQuery] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [chatInfoOpen, setChatInfoOpen] = useState(false);
  const [blockedUserIds, setBlockedUserIds] = useState([]);
  const [notificationSettings, setNotificationSettings] = useState(DEFAULT_NOTIFICATION_SETTINGS);
  const [profileForm, setProfileForm] = useState({
    name: session.user.name || '',
    about: session.user.about || 'Hey there! I am using Chit Chat.',
    avatarUrl: session.user.avatarUrl || ''
  });

  const activeChatRef = useRef(null);
  const knownChatIdsRef = useRef(new Set());
  const stompRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const notificationSettingsRef = useRef(DEFAULT_NOTIFICATION_SETTINGS);

  useEffect(() => {
    activeChatRef.current = activeChat;
  }, [activeChat]);

  useEffect(() => {
    setProfileForm({
      name: session.user.name || '',
      about: session.user.about || 'Hey there! I am using Chit Chat.',
      avatarUrl: session.user.avatarUrl || ''
    });
  }, [session.user]);

  useEffect(() => {
    knownChatIdsRef.current = new Set(chats.map((chat) => chat.id));
  }, [chats]);

  useEffect(() => {
    readJson(STORAGE_KEYS.notificationSettings, DEFAULT_NOTIFICATION_SETTINGS)
      .then((storedSettings) => setNotificationSettings({ ...DEFAULT_NOTIFICATION_SETTINGS, ...storedSettings }));
  }, []);

  useEffect(() => {
    notificationSettingsRef.current = notificationSettings;
    writeJson(STORAGE_KEYS.notificationSettings, notificationSettings).catch(() => {});
  }, [notificationSettings]);

  const cacheMessages = useCallback((chatId, nextMessages) => {
    writeJson(messagesKey(chatId), nextMessages).catch(() => {});
  }, []);

  const cacheIncomingMessage = useCallback(async (message) => {
    const cached = await readJson(messagesKey(message.chatId), []);
    await writeJson(messagesKey(message.chatId), upsertMessage(cached, message));
  }, []);

  const updateChats = useCallback((updater) => {
    setChats((current) => {
      const nextChats = dedupeChats(typeof updater === 'function' ? updater(current) : updater);
      writeJson(chatsKey(session.user.id), nextChats).catch(() => {});
      return nextChats;
    });
  }, [session.user.id]);

  const markMessagesRead = useCallback((chatId, chatMessages) => {
    chatMessages
      .filter((message) => message.senderId !== session.user.id)
      .forEach((message) => {
        api.patch(`/api/messages/${message.id}/status`, {
          chatId,
          userId: session.user.id,
          status: 'READ'
        }).catch(() => {});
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
        setNotificationSettings((settings) => ({ ...settings, enabled: false }));
        return false;
      }
      setNotificationSettings((settings) => ({ ...settings, enabled: true }));
      return true;
    } catch {
      Alert.alert('Notifications unavailable', 'This device could not enable notifications right now.');
      setNotificationSettings((settings) => ({ ...settings, enabled: false }));
      return false;
    }
  }, []);

  const setNotificationsEnabled = useCallback(async (enabled) => {
    if (enabled) {
      await requestNotificationPermission();
    } else {
      setNotificationSettings((settings) => ({ ...settings, enabled: false }));
    }
  }, [requestNotificationPermission]);

  const notifyIncomingMessage = useCallback((message) => {
    const settings = notificationSettingsRef.current;
    if (!settings.enabled || activeChatRef.current?.id === message.chatId) return;
    const body = settings.previews
      ? message.content || (message.type === 'IMAGE' ? 'Photo' : 'Attachment')
      : 'New message';
    Notifications.scheduleNotificationAsync({
      content: {
        title: 'New Chit Chat message',
        body,
        sound: settings.sound ? 'default' : undefined,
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
    setUsers(cachedUsers);
    setChats(dedupeChats(cachedChats));
  }, [session.user.id]);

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
      const nextChats = dedupeChats(chatResponse.data);
      setChats(nextChats);
      if (Array.isArray(registeredContacts)) setUsers(otherUsers);
      await writeJson(chatsKey(session.user.id), nextChats);
      const presenceResponses = await Promise.all(
        otherUsers.map((user) => api.get(`/api/presence/${user.id}`).catch(() => ({ data: { userId: user.id, status: 'OFFLINE' } })))
      );
      setPresenceByUser(Object.fromEntries(presenceResponses.map(({ data }) => [Number(data.userId), data.status])));
    } catch {
      Alert.alert('Sync failed', 'Showing locally cached chats and contacts.');
    } finally {
      setLoading(false);
    }
  }, [api, refreshBlockedUsers, refreshSavedContacts, scanRegisteredContacts, session.user.id]);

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
  }, [api, cacheIncomingMessage, cacheMessages, markMessagesRead, notifyIncomingMessage, session.token, session.user.id, updateChats, webSocketUrl]);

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
    try {
      const { data } = await api.get(`/api/messages/chats/${chat.id}`);
      setMessages(data);
      await writeJson(messagesKey(chat.id), data);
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
    setSelectedMemberIds((current) =>
      current.includes(userId) ? current.filter((id) => id !== userId) : [...current, userId]
    );
  };

  const createGroup = async () => {
    if (!selectedMemberIds.length) {
      Alert.alert('Select people', 'Choose at least one person for the group.');
      return;
    }
    try {
      const { data } = await api.post('/api/chats', {
        type: 'GROUP',
        name: groupName.trim() || 'New Group',
        memberIds: [session.user.id, ...selectedMemberIds]
      });
      updateChats([data, ...chats]);
      setGroupBuilderOpen(false);
      setGroupName('New Group');
      setSelectedMemberIds([]);
      openChat(data);
    } catch {
      Alert.alert('Group failed', 'The group was not created.');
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
      mediaTypes: ImagePicker.MediaTypeOptions.All,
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
  const visibleChats = dedupeChats(chats).filter((chat) => {
    if (!searchText) return true;
    return `${titleForChat(chat)} ${subtitleForChat(chat)}`.toLowerCase().includes(searchText);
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

  return (
    <View style={styles.app}>
      <View style={styles.header}>
        <View style={styles.headerIdentity}>
          <UserAvatar label={session.user.name} status="ONLINE" src={session.user.avatarUrl} />
          <View style={styles.headerText}>
            <Text style={styles.headerTitle} numberOfLines={1}>{session.user.name}</Text>
            <View style={styles.statusLine}>
              <View style={[styles.statusDot, socketConnected && styles.statusDotOnline]} />
              <Text style={styles.headerSubtitle} numberOfLines={1}>{socketStatus}</Text>
            </View>
          </View>
        </View>
        <View style={styles.headerActions}>
          <Pressable style={styles.iconButton} onPress={() => scanRegisteredContacts({ prompt: true })} disabled={contactSyncing}>
            {contactSyncing ? <ActivityIndicator size="small" color="#334155" /> : <Feather name="user-plus" size={18} color="#334155" />}
          </Pressable>
          <Pressable style={styles.iconButton} onPress={sync} disabled={loading}>
            {loading ? <ActivityIndicator size="small" color="#334155" /> : <Feather name="refresh-cw" size={18} color="#334155" />}
          </Pressable>
          <Pressable style={styles.iconButton} onPress={() => {
            setActiveChat(null);
            setSettingsOpen(true);
          }}>
            <Feather name="settings" size={18} color="#334155" />
          </Pressable>
          <Pressable style={styles.iconButton} onPress={onLogout}>
            <Feather name="log-out" size={18} color="#334155" />
          </Pressable>
        </View>
      </View>

      {settingsOpen ? (
        <ScrollView style={styles.sidebar} contentContainerStyle={styles.sidebarContent}>
          <View style={styles.settingsHeader}>
            <Pressable style={styles.backButton} onPress={() => setSettingsOpen(false)}>
              <Feather name="chevron-left" size={24} color="#0f5d55" />
            </Pressable>
            <Text style={styles.settingsTitle}>Settings</Text>
          </View>

          <View style={styles.mobileProfileCard}>
            <UserAvatar label={session.user.name} status="ONLINE" size={54} src={session.user.avatarUrl} />
            <View style={styles.rowText}>
              <Text style={styles.rowTitle} numberOfLines={1}>{session.user.name}</Text>
              <Text style={styles.rowSubtitle} numberOfLines={1}>{session.user.phone}</Text>
            </View>
          </View>

          <Text style={styles.sectionTitle}>Profile</Text>
          <View style={styles.settingCard}>
            <TextInput
              style={styles.input}
              value={profileForm.name}
              onChangeText={(value) => setProfileForm((current) => ({ ...current, name: value }))}
              placeholder="Display name"
            />
            <TextInput
              style={styles.input}
              value={profileForm.about}
              onChangeText={(value) => setProfileForm((current) => ({ ...current, about: value }))}
              placeholder="About"
              multiline
            />
            <TextInput
              style={styles.input}
              value={profileForm.avatarUrl}
              onChangeText={(value) => setProfileForm((current) => ({ ...current, avatarUrl: value }))}
              autoCapitalize="none"
              placeholder="Profile photo URL"
            />
            <Pressable style={styles.primaryButton} onPress={saveProfile}>
              <Text style={styles.primaryButtonText}>Save profile</Text>
            </Pressable>
          </View>

          <Text style={styles.sectionTitle}>Notifications</Text>
          <View style={styles.settingCard}>
            <SettingSwitch
              icon="bell"
              title="Push notifications"
              detail="Show message alerts on this device"
              value={notificationSettings.enabled}
              onValueChange={setNotificationsEnabled}
            />
            <SettingSwitch
              icon="message-square"
              title="Message previews"
              detail="Show message text in notifications"
              value={notificationSettings.previews}
              onValueChange={(value) => setNotificationSettings((settings) => ({ ...settings, previews: value }))}
            />
            <SettingSwitch
              icon="volume-2"
              title="Notification sound"
              detail="Play the default device sound"
              value={notificationSettings.sound}
              onValueChange={(value) => setNotificationSettings((settings) => ({ ...settings, sound: value }))}
            />
          </View>

          <Text style={styles.sectionTitle}>Privacy</Text>
          <View style={styles.settingCard}>
            <SettingSwitch icon="check-circle" title="Read receipts" detail="Send read status when opening chats" value />
            <SettingSwitch icon="lock" title="App lock" detail="Use the device lock before opening chats" value={false} />
          </View>

          <Text style={styles.settingsHint}>
            Remote push delivery still needs a backend device-token registration and Expo/APNs/FCM sender. This screen enables device notification permission and local alerts while the app receives live messages.
          </Text>

          <Pressable style={styles.dangerButton} onPress={deleteAccount}>
            <Text style={styles.dangerButtonText}>Delete account</Text>
          </Pressable>
        </ScrollView>
      ) : activeChat && chatInfoOpen ? (
        <ScrollView style={styles.sidebar} contentContainerStyle={styles.sidebarContent}>
          <View style={styles.settingsHeader}>
            <Pressable style={styles.backButton} onPress={() => setChatInfoOpen(false)}>
              <Feather name="chevron-left" size={24} color="#0f5d55" />
            </Pressable>
            <Text style={styles.settingsTitle}>{activeChat.type === 'GROUP' ? 'Group details' : 'Contact details'}</Text>
          </View>

          <View style={styles.mobileProfileCard}>
            <UserAvatar label={titleForChat(activeChat)} status={activeChatGroup ? null : activeSubtitle} group={activeChatGroup} size={54} src={activeChatGroup ? null : activeOtherUser?.avatarUrl} />
            <View style={styles.rowText}>
              <Text style={styles.rowTitle} numberOfLines={1}>{titleForChat(activeChat)}</Text>
              <Text style={styles.rowSubtitle} numberOfLines={2}>
                {activeChat.type === 'GROUP'
                  ? `${activeChat.memberIds.length} members - ${effectiveAdminIds.length} admin${effectiveAdminIds.length === 1 ? '' : 's'}`
                  : activeOtherUser?.about || 'Saved contact profile'}
              </Text>
            </View>
          </View>

          {activeChat.type === 'PRIVATE' && activeOtherUserId && (
            <>
              <Text style={styles.sectionTitle}>Profile</Text>
              <View style={styles.settingCard}>
                <View style={styles.infoRow}>
                  <Feather name="phone" size={18} color="#0f5d55" />
                  <View style={styles.rowText}>
                    <Text style={styles.rowTitle} numberOfLines={1}>{activeOtherUser?.phone || 'Phone hidden'}</Text>
                    <Text style={styles.rowSubtitle} numberOfLines={1}>{presenceByUser[activeOtherUserId] || 'OFFLINE'}</Text>
                  </View>
                </View>
              </View>
              <Text style={styles.sectionTitle}>Safety</Text>
              <View style={styles.settingCard}>
                <Pressable style={styles.actionRow} onPress={() => activeBlocked ? unblockUser(activeOtherUserId) : blockUser(activeOtherUserId)}>
                  <Feather name="slash" size={18} color="#b42318" />
                  <View style={styles.rowText}>
                    <Text style={styles.rowTitle}>{activeBlocked ? 'Unblock contact' : 'Block contact'}</Text>
                    <Text style={styles.rowSubtitle}>{activeBlocked ? 'Allow messages again' : 'Stop private messages'}</Text>
                  </View>
                  <Feather name="chevron-right" size={18} color="#94a3b8" />
                </Pressable>
                <Pressable style={styles.actionRow} onPress={() => reportUser(activeOtherUserId)}>
                  <Feather name="flag" size={18} color="#b42318" />
                  <View style={styles.rowText}>
                    <Text style={styles.rowTitle}>Report contact</Text>
                    <Text style={styles.rowSubtitle}>Send a safety report</Text>
                  </View>
                  <Feather name="chevron-right" size={18} color="#94a3b8" />
                </Pressable>
              </View>
            </>
          )}

          {activeChat.type === 'GROUP' && (
            <>
              <Text style={styles.sectionTitle}>Members</Text>
              {activeChat.memberIds.map((memberId) => {
                const member = users.find((user) => user.id === memberId);
                const isSelf = memberId === session.user.id;
                const isAdmin = effectiveAdminIds.includes(memberId);
                const name = isSelf ? 'You' : member?.name || `Member #${memberId}`;
                return (
                  <View key={memberId} style={styles.row}>
                    <UserAvatar label={name} status={!isSelf && member ? presenceByUser[memberId] || 'OFFLINE' : null} size={42} src={member?.avatarUrl} />
                    <View style={styles.rowText}>
                      <Text style={styles.rowTitle} numberOfLines={1}>{name}</Text>
                      <Text style={styles.rowSubtitle} numberOfLines={1}>{isAdmin ? 'Admin' : member?.phone || 'Member'}</Text>
                    </View>
                    {currentUserIsGroupAdmin && !isSelf && (
                      <View style={styles.memberActions}>
                        <Pressable style={styles.smallIconButton} onPress={() => isAdmin ? demoteGroupAdmin(memberId) : promoteGroupAdmin(memberId)}>
                          <Feather name={isAdmin ? 'user-minus' : 'award'} size={16} color="#2563eb" />
                        </Pressable>
                        <Pressable style={styles.smallIconButton} onPress={() => removeGroupMember(memberId)}>
                          <Feather name="trash-2" size={16} color="#b42318" />
                        </Pressable>
                      </View>
                    )}
                  </View>
                );
              })}

              {currentUserIsGroupAdmin && (
                <>
                  <Text style={styles.sectionTitle}>Add saved contacts</Text>
                  {addableContacts.length === 0 && <Text style={styles.emptyText}>No saved contacts available to add</Text>}
                  {addableContacts.map((user) => (
                    <Pressable key={user.id} style={styles.row} onPress={() => addGroupMember(user.id)}>
                      <UserAvatar label={user.name} status={presenceByUser[user.id] || 'OFFLINE'} size={42} src={user.avatarUrl} />
                      <View style={styles.rowText}>
                        <Text style={styles.rowTitle} numberOfLines={1}>{user.name}</Text>
                        <Text style={styles.rowSubtitle} numberOfLines={1}>{user.phone}</Text>
                      </View>
                      <Feather name="user-plus" size={18} color="#2563eb" />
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
        <View style={styles.chatPane}>
          <View style={styles.chatHeader}>
            <Pressable style={styles.backButton} onPress={() => setActiveChat(null)}>
              <Feather name="chevron-left" size={24} color="#2563eb" />
            </Pressable>
            <UserAvatar label={titleForChat(activeChat)} status={activeChatGroup ? null : activeSubtitle} group={activeChatGroup} size={42} src={activeChatGroup ? null : activeOtherUser?.avatarUrl} />
            <View style={styles.chatHeaderText}>
              <Text style={styles.chatTitle} numberOfLines={1}>{titleForChat(activeChat)}</Text>
              <Text style={styles.chatSubtitle} numberOfLines={1}>{activeSubtitle}</Text>
            </View>
            <Pressable style={styles.iconButton} onPress={() => setChatInfoOpen(true)}>
              <Feather name="info" size={18} color="#334155" />
            </Pressable>
          </View>
          <FlatList
            data={messages.filter((message) => message.chatId === activeChat.id)}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.messageList}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={styles.emptyText}>No messages yet</Text>}
            renderItem={({ item }) => {
              const own = item.senderId === session.user.id;
              const imageUrl = item.type === 'IMAGE' ? absoluteMediaUrl(apiBaseUrl, item.mediaUrl) : null;
              const fileUrl = item.type === 'FILE' ? absoluteMediaUrl(apiBaseUrl, item.mediaUrl) : null;
              return (
                <View style={[styles.bubble, own && styles.bubbleOwn]}>
                  {Boolean(item.replyPreview) && (
                    <Pressable style={styles.quotedMessage} onPress={() => setReplyTo(item)}>
                      <Feather name="corner-up-left" size={13} color="#0f5d55" />
                      <Text style={styles.quotedMessageText} numberOfLines={1}>{item.replyPreview}</Text>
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
                  {Boolean(item.content) && <Text style={styles.messageText}>{item.content}</Text>}
                  <View style={styles.messageMeta}>
                    <Pressable style={styles.inlineReplyButton} onPress={() => setReplyTo(item)}>
                      <Feather name="corner-up-left" size={13} color="#64748b" />
                    </Pressable>
                    <Text style={styles.messageTime}>{new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
                    {own && <Text style={styles.messageStatus}>{item.status === 'READ' ? 'Read' : 'Sent'}</Text>}
                  </View>
                </View>
              );
            }}
          />
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            {activeBlocked && (
              <Text style={styles.composerNotice}>This contact is blocked. Unblock them from chat details to send messages.</Text>
            )}
            {replyTo && (
              <View style={styles.replyDraft}>
                <Feather name="corner-up-left" size={16} color="#0f5d55" />
                <Text style={styles.replyDraftText} numberOfLines={1}>{replyTo.content || (replyTo.type === 'IMAGE' ? 'Photo' : 'Attachment')}</Text>
                <Pressable style={styles.clearAttachmentButton} onPress={() => setReplyTo(null)}>
                  <Feather name="x" size={18} color="#334155" />
                </Pressable>
              </View>
            )}
            {attachments.length > 0 && (
              <ScrollView horizontal style={styles.attachmentPreviewStrip} contentContainerStyle={styles.attachmentPreviewContent}>
                {attachments.map((item, index) => (
                  <View key={`${item.uri}-${index}`} style={styles.attachmentPreview}>
                    {item.type?.startsWith('image/') ? (
                      <NativeImage style={styles.attachmentPreviewImage} source={{ uri: item.uri }} />
                    ) : (
                      <Feather name="paperclip" size={22} color="#0f5d55" />
                    )}
                    <Text style={styles.attachmentPreviewText} numberOfLines={1}>{item.name}</Text>
                    <Pressable style={styles.attachmentPreviewRemove} onPress={() => removeAttachment(index)}>
                      <Feather name="x" size={14} color="#334155" />
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            )}
            <View style={styles.composer}>
              <Pressable style={styles.toolButton} onPress={pickImage} disabled={activeBlocked}>
                <Feather name="image" size={19} color="#334155" />
              </Pressable>
              <Pressable style={styles.toolButton} onPress={pickFile} disabled={activeBlocked}>
                <Feather name="paperclip" size={19} color="#334155" />
              </Pressable>
              <TextInput
                style={styles.messageInput}
                value={text}
                onBlur={() => sendTyping(false)}
                onChangeText={setText}
                onFocus={() => sendTyping(true)}
                placeholder={activeBlocked ? 'Unblock to send messages' : attachments.length ? 'Add a caption' : 'Message'}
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
        <ScrollView style={styles.sidebar} contentContainerStyle={styles.sidebarContent}>
          <View style={styles.searchBox}>
            <Feather name="search" size={17} color="#64748b" />
            <TextInput style={styles.searchInput} value={query} onChangeText={setQuery} placeholder="Search chats or contacts" placeholderTextColor="#94a3b8" />
          </View>

          <View style={styles.contactSaveBox}>
            <TextInput
              style={styles.contactInput}
              value={contactPhone}
              onChangeText={setContactPhone}
              keyboardType="phone-pad"
              placeholder="Save contact by phone"
              placeholderTextColor="#94a3b8"
            />
            <Pressable style={styles.contactSaveButton} onPress={() => saveContactByPhone(contactPhone)}>
              <Feather name="user-plus" size={17} color="#ffffff" />
            </Pressable>
          </View>

          <View style={styles.quickActions}>
            <Pressable style={[styles.actionButton, contactSyncing && styles.buttonDisabled]} onPress={() => scanRegisteredContacts({ prompt: true })} disabled={contactSyncing}>
              {contactSyncing ? <ActivityIndicator size="small" color="#2563eb" /> : <Feather name="user-plus" size={17} color="#2563eb" />}
              <Text style={styles.actionButtonText}>{contactSyncing ? 'Scanning' : 'Scan contacts'}</Text>
            </Pressable>

            <Pressable style={styles.actionButton} onPress={() => setGroupBuilderOpen((open) => !open)}>
              <Feather name="users" size={17} color="#2563eb" />
              <Text style={styles.actionButtonText}>New group</Text>
            </Pressable>
          </View>

          {groupBuilderOpen && (
            <View style={styles.groupPanel}>
              <TextInput style={styles.input} value={groupName} onChangeText={setGroupName} placeholder="Group name" />
              {users.map((user) => {
                const selected = selectedMemberIds.includes(user.id);
                return (
                  <Pressable key={user.id} style={[styles.memberRow, selected && styles.memberRowSelected]} onPress={() => toggleGroupMember(user.id)}>
                    <View style={[styles.checkBox, selected && styles.checkBoxSelected]}>
                      {selected && <Feather name="check" size={14} color="#ffffff" />}
                    </View>
                    <Text style={styles.memberName} numberOfLines={1}>{user.name}</Text>
                  </Pressable>
                );
              })}
              <Pressable style={styles.primaryButton} onPress={createGroup}>
                <Text style={styles.primaryButtonText}>Create group</Text>
              </Pressable>
            </View>
          )}

          <Text style={styles.sectionTitle}>Chats</Text>
          {visibleChats.map((chat) => {
            const chatTitle = titleForChat(chat);
            const chatSubtitle = subtitleForChat(chat);
            return (
              <Pressable key={chat.id} style={styles.row} onPress={() => openChat(chat)}>
                <UserAvatar label={chatTitle} status={chat.type === 'GROUP' ? null : chatSubtitle} group={chat.type === 'GROUP'} size={44} src={chat.type === 'GROUP' ? null : users.find((user) => chat.memberIds.includes(user.id))?.avatarUrl} />
                <View style={styles.rowText}>
                  <Text style={styles.rowTitle} numberOfLines={1}>{chatTitle}</Text>
                  <Text style={styles.rowSubtitle} numberOfLines={1}>{chatSubtitle}</Text>
                </View>
                <Feather name="chevron-right" size={18} color="#94a3b8" />
              </Pressable>
            );
          })}
          <Text style={styles.sectionTitle}>Saved contacts</Text>
          {visibleUsers.length === 0 && <Text style={styles.emptyText}>Save or scan contacts to find registered people</Text>}
          {visibleUsers.map((user) => (
            <Pressable key={user.id} style={styles.row} onPress={() => createPrivateChat(user.id)}>
              <UserAvatar label={user.name} status={presenceByUser[user.id] || 'OFFLINE'} size={44} src={user.avatarUrl} />
              <View style={styles.rowText}>
                <Text style={styles.rowTitle} numberOfLines={1}>{user.name}</Text>
                <Text style={styles.rowSubtitle} numberOfLines={1}>{presenceByUser[user.id] || 'OFFLINE'}</Text>
              </View>
              <Feather name="message-circle" size={18} color="#94a3b8" />
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}
