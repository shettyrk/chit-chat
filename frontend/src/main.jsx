import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import axios from 'axios';
import SockJS from 'sockjs-client';
import { Client } from '@stomp/stompjs';
import {
  Bell,
  Camera,
  Check,
  CheckCheck,
  ChevronRight,
  Image,
  Lock,
  LogOut,
  MessageCircle,
  Moon,
  MoreVertical,
  Paperclip,
  Phone,
  Plus,
  Search,
  Send,
  Settings,
  Shield,
  Smile,
  Sun,
  User,
  UserPlus,
  Users,
  Video,
  Volume2,
  X
} from 'lucide-react';
import './styles.css';

function defaultApiBaseUrl() {
  if (typeof window === 'undefined') return '';
  const { protocol, hostname, port } = window.location;
  return port === '5173' || port === '5174' ? `${protocol}//${hostname}:8080` : '';
}

function cleanBaseUrl(value) {
  return (value || '').replace(/\/+$/, '');
}

function joinUrl(baseUrl, path) {
  const base = cleanBaseUrl(baseUrl);
  return base ? `${base}${path}` : path;
}

const API_BASE_URL = cleanBaseUrl(import.meta.env.VITE_API_BASE_URL || defaultApiBaseUrl());
const WS_URL = cleanBaseUrl(import.meta.env.VITE_WS_URL || joinUrl(API_BASE_URL, '/ws'));
const ApiContext = createContext(null);
const PROFILE_ABOUT = 'Hey there! I am using Chit Chat.';
const SETTINGS_KEY = 'chit-chat-ui-settings';
const DEFAULT_SETTINGS = {
  theme: 'light',
  wallpaper: 'doodle',
  fontSize: 'normal',
  enterToSend: true,
  lastSeen: 'contacts',
  profilePhoto: 'everyone',
  aboutVisibility: 'contacts',
  readReceipts: true,
  groupInvites: 'contacts',
  appLock: false,
  messageNotifications: true,
  groupNotifications: true,
  sound: true,
  desktopNotifications: false
};

function readStoredJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

function parseFrameBody(body) {
  try {
    const parsed = JSON.parse(body);
    return typeof parsed === 'string' ? JSON.parse(parsed) : parsed;
  } catch {
    return null;
  }
}

function chatIdentity(chat) {
  if (chat.type === 'PRIVATE') return `PRIVATE:${[...chat.memberIds].sort((a, b) => a - b).join(':')}`;
  return `GROUP:${chat.id}`;
}

function dedupeChats(chats) {
  const byIdentity = new Map();
  chats.forEach((chat) => {
    const key = chatIdentity(chat);
    const existing = byIdentity.get(key);
    if (!existing || chat.id < existing.id) byIdentity.set(key, chat);
  });
  return [...byIdentity.values()].sort((a, b) => b.id - a.id);
}

function sortChatsByActivity(chats, lastMessageByChat = {}) {
  return dedupeChats(chats).sort((a, b) => {
    const aTime = new Date(lastMessageByChat[a.id]?.timestamp || a.createdAt || 0).getTime();
    const bTime = new Date(lastMessageByChat[b.id]?.timestamp || b.createdAt || 0).getTime();
    if (aTime !== bTime) return bTime - aTime;
    return b.id - a.id;
  });
}

function initialsForName(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const initials = parts.length > 1 ? `${parts[0][0]}${parts[1][0]}` : parts[0]?.slice(0, 2);
  return (initials || 'CC').toUpperCase();
}

function formatTime(timestamp) {
  const date = timestamp ? new Date(timestamp) : new Date();
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function messagePreview(message) {
  if (!message) return '';
  if (message.type === 'IMAGE') return 'Photo';
  if (message.type === 'FILE') return 'Attachment';
  return message.content || 'Message';
}

function dayLabel(timestamp) {
  const date = timestamp ? new Date(timestamp) : new Date();
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

function Avatar({ label, status, group = false, src, size = 'normal' }) {
  const online = status === 'ONLINE';
  const sizeClass = size === 'large' ? 'large' : size === 'small' ? 'small' : '';
  return (
    <span className={`avatar ${group ? 'group' : ''} ${sizeClass}`}>
      {src ? <img src={src} alt="" /> : group ? <Users size={size === 'large' ? 28 : size === 'small' ? 15 : 18} /> : initialsForName(label)}
      {!group && status && <i className={online ? 'online' : ''} />}
    </span>
  );
}

function ApiProvider({ children }) {
  const [session, setSession] = useState(() => {
    const raw = localStorage.getItem('session');
    return raw ? JSON.parse(raw) : null;
  });

  const api = useMemo(() => {
    const client = axios.create({ baseURL: API_BASE_URL });
    client.interceptors.request.use((config) => {
      if (session?.token) config.headers.Authorization = `Bearer ${session.token}`;
      return config;
    });
    return client;
  }, [session]);

  const startOtp = async (phone) => {
    const { data } = await axios.post(joinUrl(API_BASE_URL, '/api/users/otp/start'), { phone });
    return data;
  };

  const verifyOtp = async (phone, code, name) => {
    const { data } = await axios.post(joinUrl(API_BASE_URL, '/api/users/otp/verify'), { phone, code, name });
    localStorage.setItem('session', JSON.stringify(data));
    setSession(data);
  };

  const updateSessionUser = (user) => {
    setSession((current) => {
      if (!current) return current;
      const nextSession = { ...current, user: { ...current.user, ...user } };
      localStorage.setItem('session', JSON.stringify(nextSession));
      return nextSession;
    });
  };

  const logout = () => {
    localStorage.removeItem('session');
    setSession(null);
  };

  return <ApiContext.Provider value={{ api, session, startOtp, verifyOtp, updateSessionUser, logout }}>{children}</ApiContext.Provider>;
}

function useApi() {
  return useContext(ApiContext);
}

function AuthScreen() {
  const { startOtp, verifyOtp } = useApi();
  const [form, setForm] = useState({ name: '', phone: '', code: '' });
  const [otpSent, setOtpSent] = useState(false);
  const [devCode, setDevCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (otpSent) {
        await verifyOtp(form.phone, form.code, form.name);
      } else {
        const result = await startOtp(form.phone);
        setForm((current) => ({ ...current, phone: result.phone || current.phone }));
        setDevCode(result.devCode || '');
        setOtpSent(true);
      }
    } catch (err) {
      setError(err?.response?.data?.message || 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-screen">
      <form className="auth-panel" onSubmit={submit}>
        <div className="brand-mark">CC</div>
        <h1>Chit Chat</h1>
        <input placeholder="Phone, e.g. +919876543210" value={form.phone} disabled={otpSent} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        {otpSent && (
          <input placeholder="SMS code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
        )}
        {otpSent && (
          <input placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        )}
        {devCode && <p className="dev-code">Development code: {devCode}</p>}
        {error && <p className="error">{error}</p>}
        <button className="primary" type="submit" disabled={busy}>{busy ? 'Please wait' : otpSent ? 'Verify code' : 'Send code'}</button>
        {otpSent && <button className="secondary" type="button" onClick={() => { setOtpSent(false); setDevCode(''); setForm({ ...form, code: '' }); }}>Change number</button>}
      </form>
    </main>
  );
}

function ChatApp() {
  const { api, session, updateSessionUser, logout } = useApi();
  const [users, setUsers] = useState([]);
  const [chats, setChats] = useState([]);
  const [activeChat, setActiveChat] = useState(null);
  const [messages, setMessages] = useState([]);
  const [lastMessageByChat, setLastMessageByChat] = useState({});
  const [presenceByUser, setPresenceByUser] = useState({});
  const [typing, setTyping] = useState(null);
  const [query, setQuery] = useState('');
  const [view, setView] = useState('chats');
  const [groupForm, setGroupForm] = useState({ name: '', memberIds: [] });
  const [groupQuery, setGroupQuery] = useState('');
  const [groupError, setGroupError] = useState('');
  const [groupBusy, setGroupBusy] = useState(false);
  const [socketStatus, setSocketStatus] = useState('Connecting');
  const [settings, setSettings] = useState(() => readStoredJson(SETTINGS_KEY, DEFAULT_SETTINGS));
  const [profileForm, setProfileForm] = useState(() => ({
    name: session.user.name || '',
    about: session.user.about || PROFILE_ABOUT,
    avatarUrl: session.user.avatarUrl || ''
  }));
  const [profileNotice, setProfileNotice] = useState('');
  const stompRef = useRef(null);
  const activeChatRef = useRef(null);
  const knownChatIdsRef = useRef(new Set());
  const lastMessageByChatRef = useRef({});

  const updateSetting = (key, value) => {
    setSettings((current) => ({ ...current, [key]: value }));
  };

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

  useEffect(() => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    setProfileForm({
      name: session.user.name || '',
      about: session.user.about || PROFILE_ABOUT,
      avatarUrl: session.user.avatarUrl || ''
    });
  }, [session.user]);

  useEffect(() => {
    activeChatRef.current = activeChat;
  }, [activeChat]);

  useEffect(() => {
    knownChatIdsRef.current = new Set(chats.map((chat) => chat.id));
  }, [chats]);

  const rememberLastMessage = useCallback((message) => {
    if (!message?.chatId) return;
    const chatId = Number(message.chatId);
    const existing = lastMessageByChatRef.current[chatId];
    const existingTime = new Date(existing?.timestamp || 0).getTime();
    const messageTime = new Date(message.timestamp || Date.now()).getTime();
    if (existing && existingTime > messageTime) return;
    const next = { ...lastMessageByChatRef.current, [chatId]: message };
    lastMessageByChatRef.current = next;
    setLastMessageByChat(next);
    setChats((current) => sortChatsByActivity(current, next));
  }, []);

  const hydrateLastMessages = useCallback(async (chatList) => {
    const latestMessages = await Promise.all(
      chatList.map((chat) =>
        api.get(`/api/messages/chats/${chat.id}`)
          .then(({ data }) => data[data.length - 1] || null)
          .catch(() => null)
      )
    );
    const next = latestMessages.filter(Boolean).reduce((acc, message) => {
      acc[Number(message.chatId)] = message;
      return acc;
    }, { ...lastMessageByChatRef.current });
    lastMessageByChatRef.current = next;
    setLastMessageByChat(next);
    setChats((current) => sortChatsByActivity(current, next));
  }, [api]);

  useEffect(() => {
    api.post(`/api/presence/${session.user.id}/online`).catch(() => {});
    const markOffline = () => {
      fetch(joinUrl(API_BASE_URL, `/api/presence/${session.user.id}/offline`), {
        method: 'POST',
        headers: session.token ? { Authorization: `Bearer ${session.token}` } : undefined,
        keepalive: true
      }).catch(() => {});
    };
    const heartbeat = setInterval(() => {
      api.post(`/api/presence/${session.user.id}/online`).catch(() => {});
    }, 120000);
    window.addEventListener('pagehide', markOffline);
    Promise.all([
      api.get('/api/users'),
      api.get(`/api/chats/users/${session.user.id}`).catch(() => ({ data: [] }))
    ]).then(([userResponse, chatResponse]) => {
      const otherUsers = userResponse.data.filter((user) => user.id !== session.user.id);
      const nextChats = sortChatsByActivity(chatResponse.data, lastMessageByChatRef.current);
      setUsers(otherUsers);
      setChats(nextChats);
      hydrateLastMessages(nextChats);
      Promise.all(otherUsers.map((user) => api.get(`/api/presence/${user.id}`).catch(() => ({ data: { userId: user.id, status: user.status || 'OFFLINE' } }))))
        .then((responses) => {
          setPresenceByUser(Object.fromEntries(responses.map(({ data }) => [Number(data.userId), data.status])));
        });
    });
    return () => {
      window.removeEventListener('pagehide', markOffline);
      clearInterval(heartbeat);
      api.post(`/api/presence/${session.user.id}/offline`).catch(() => {});
    };
  }, [api, hydrateLastMessages, session.token, session.user.id]);

  useEffect(() => {
    let disposed = false;
    const client = new Client({
      webSocketFactory: () => new SockJS(WS_URL),
      connectHeaders: session.token ? { Authorization: `Bearer ${session.token}` } : {},
      reconnectDelay: 3000,
      onWebSocketClose: () => {
        if (!disposed) setSocketStatus('Reconnecting');
      },
      onWebSocketError: () => {
        if (!disposed) setSocketStatus('Socket error');
      },
      onStompError: () => {
        if (!disposed) setSocketStatus('Socket error');
      },
      onConnect: () => {
        if (disposed) return;
        setSocketStatus('Live');
        client.subscribe(`/topic/messages/${session.user.id}`, (frame) => {
          const message = parseFrameBody(frame.body);
          if (!message?.id) return;
          rememberLastMessage(message);
          setMessages((current) => current.some((item) => item.id === message.id) ? current : [...current, message]);
          if (!knownChatIdsRef.current.has(message.chatId)) {
            api.get(`/api/chats/${message.chatId}`).then(({ data }) => {
              setChats((current) => {
                const nextChats = current.some((chat) => chat.id === data.id) ? current : [data, ...current];
                return sortChatsByActivity(nextChats, lastMessageByChatRef.current);
              });
            }).catch(() => {});
          }
          if (activeChatRef.current?.id === message.chatId) {
            markMessagesRead(message.chatId, [message]);
          }
        });
        client.subscribe('/topic/presence', (frame) => {
          const event = parseFrameBody(frame.body);
          if (!event?.userId) return;
          setPresenceByUser((current) => ({ ...current, [Number(event.userId)]: event.status }));
        });
      }
    });
    setSocketStatus('Connecting');
    client.activate();
    stompRef.current = client;
    return () => {
      disposed = true;
      setSocketStatus('Offline');
      client.deactivate();
    };
  }, [api, markMessagesRead, rememberLastMessage, session.token, session.user.id]);

  useEffect(() => {
    if (!activeChat || !stompRef.current?.connected) return undefined;
    const typingSub = stompRef.current.subscribe(`/topic/typing/${activeChat.id}`, (frame) => {
      const event = parseFrameBody(frame.body);
      if (!event) return;
      if (event.userId !== session.user.id) {
        setTyping(event.typing ? event.userId : null);
        if (event.typing) setTimeout(() => setTyping(null), 1800);
      }
    });
    const readSub = stompRef.current.subscribe(`/topic/read/${activeChat.id}`, (frame) => {
      const event = parseFrameBody(frame.body);
      if (!event?.messageId) return;
      setMessages((current) => current.map((message) => message.id === event.messageId ? { ...message, status: event.status } : message));
    });
    return () => {
      typingSub.unsubscribe();
      readSub.unsubscribe();
    };
  }, [activeChat, session.user.id, socketStatus]);

  const openChat = async (chat) => {
    setView('chats');
    setActiveChat(chat);
    try {
      const { data } = await api.get(`/api/messages/chats/${chat.id}`);
      setMessages(data);
      if (data.length) rememberLastMessage(data[data.length - 1]);
      markMessagesRead(chat.id, data);
    } catch {
      setMessages([]);
    }
  };

  const userForChat = (chat) => {
    if (chat.type !== 'PRIVATE') return null;
    const otherUserId = chat.memberIds.find((id) => id !== session.user.id);
    return users.find((user) => user.id === otherUserId) || null;
  };

  const chatTitle = (chat) => {
    if (chat.name) return chat.name;
    if (chat.type === 'GROUP') return 'Group chat';
    return userForChat(chat)?.name || `Private chat #${chat.id}`;
  };

  const chatSubtitle = (chat) => {
    if (chat.type === 'GROUP') return `${chat.memberIds.length} members`;
    const otherUserId = chat.memberIds.find((id) => id !== session.user.id);
    return presenceByUser[otherUserId] || 'OFFLINE';
  };

  const chatAvatarUrl = (chat) => userForChat(chat)?.avatarUrl || '';

  const createPrivateChat = async (otherUserId) => {
    const existing = dedupeChats(chats).find((chat) => chat.type === 'PRIVATE' && chat.memberIds.includes(otherUserId));
    if (existing) return openChat(existing);
    const { data } = await api.post('/api/chats', { type: 'PRIVATE', memberIds: [session.user.id, otherUserId] });
    setChats((current) => sortChatsByActivity([data, ...current], lastMessageByChatRef.current));
    return openChat(data);
  };

  const toggleGroupMember = (userId) => {
    setGroupError('');
    setGroupForm((current) => {
      const memberIds = current.memberIds.includes(userId)
        ? current.memberIds.filter((id) => id !== userId)
        : [...current.memberIds, userId];
      return { ...current, memberIds };
    });
  };

  const resetGroupForm = () => {
    setGroupForm({ name: '', memberIds: [] });
    setGroupQuery('');
    setGroupError('');
  };

  const createGroup = async (event) => {
    event.preventDefault();
    setGroupError('');
    const selectedMemberIds = [...new Set(groupForm.memberIds)];
    if (!selectedMemberIds.length) {
      setGroupError('Choose at least one person for the group.');
      return;
    }
    setGroupBusy(true);
    try {
      const { data } = await api.post('/api/chats', {
        type: 'GROUP',
        name: groupForm.name.trim() || 'New group',
        memberIds: [...new Set([session.user.id, ...selectedMemberIds])]
      });
      setChats((current) => sortChatsByActivity([data, ...current], lastMessageByChatRef.current));
      resetGroupForm();
      await openChat(data);
    } catch (error) {
      setGroupError(error?.response?.data?.message || 'Group could not be created.');
    } finally {
      setGroupBusy(false);
    }
  };

  const saveProfile = async (event) => {
    event.preventDefault();
    setProfileNotice('');
    try {
      const { data } = await api.patch(`/api/users/${session.user.id}/profile`, profileForm);
      updateSessionUser(data);
      setUsers((current) => current.map((user) => user.id === data.id ? data : user));
      setProfileNotice('Profile saved');
    } catch (error) {
      setProfileNotice(error?.response?.data?.message || 'Profile could not be saved');
    }
  };

  const requestDesktopNotifications = async (enabled) => {
    if (!enabled) {
      updateSetting('desktopNotifications', false);
      return;
    }
    if (!('Notification' in window)) {
      updateSetting('desktopNotifications', false);
      return;
    }
    const permission = await Notification.requestPermission();
    updateSetting('desktopNotifications', permission === 'granted');
  };

  const searchText = query.trim().toLowerCase();
  const visibleChats = sortChatsByActivity(chats, lastMessageByChat).filter((chat) => {
    if (!searchText) return true;
    return `${chatTitle(chat)} ${chatSubtitle(chat)} ${messagePreview(lastMessageByChat[chat.id])}`.toLowerCase().includes(searchText);
  });
  const visibleUsers = users.filter((user) => {
    if (!searchText) return true;
    return `${user.name} ${user.phone || ''} ${presenceByUser[user.id] || ''}`.toLowerCase().includes(searchText);
  });

  return (
    <main className={`app-shell theme-${settings.theme} wallpaper-${settings.wallpaper} font-${settings.fontSize}`}>
      <aside className="sidebar">
        <nav className="sidebar-rail" aria-label="Main sections">
          <button className="rail-avatar" type="button" onClick={() => setView('profile')} title="Profile">
            <Avatar label={session.user.name} status="ONLINE" src={session.user.avatarUrl} />
          </button>
          <button className={`rail-button ${view === 'chats' ? 'active' : ''}`} type="button" onClick={() => setView('chats')} title="Chats">
            <MessageCircle size={20} />
          </button>
          <button className={`rail-button ${view === 'newGroup' ? 'active' : ''}`} type="button" onClick={() => setView('newGroup')} title="New group">
            <Users size={20} />
          </button>
          <button className={`rail-button ${view === 'profile' ? 'active' : ''}`} type="button" onClick={() => setView('profile')} title="Profile settings">
            <User size={20} />
          </button>
          <button className={`rail-button ${view === 'settings' ? 'active' : ''}`} type="button" onClick={() => setView('settings')} title="Settings">
            <Settings size={20} />
          </button>
          <span className={`rail-status ${socketStatus === 'Live' ? 'online' : ''}`} title={`Sync ${socketStatus}`} />
          <button className="rail-button" type="button" onClick={logout} title="Logout">
            <LogOut size={20} />
          </button>
        </nav>

        <div className="sidebar-panel">
          <div className="profile-row">
            <button className="avatar-button" type="button" onClick={() => setView('profile')} title="Profile settings">
              <Avatar label={session.user.name} status="ONLINE" src={session.user.avatarUrl} />
            </button>
            <div>
              <strong>{session.user.name}</strong>
              <span>{socketStatus === 'Live' ? session.user.about || PROFILE_ABOUT : `Sync ${socketStatus.toLowerCase()}`}</span>
            </div>
            <button className="icon-button" type="button" onClick={() => setView('newGroup')} title="Create group"><Plus size={18} /></button>
          </div>

          {view === 'chats' && (
            <>
              <div className="sidebar-heading">
                <div>
                  <h1>Chats</h1>
                  <p>{visibleChats.length} conversation{visibleChats.length === 1 ? '' : 's'} available</p>
                </div>
              </div>
              <label className="search-box">
                <Search size={17} />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search chats or people" />
              </label>
              <button className="sidebar-action" type="button" onClick={() => setView('newGroup')}>
                <span><Users size={17} /> New group</span>
                <ChevronRight size={17} />
              </button>
              <section className="list-section">
                <h2>Chats</h2>
                {visibleChats.length === 0 && <p className="empty-copy">No conversations yet</p>}
                {visibleChats.map((chat) => {
                  const latestMessage = lastMessageByChat[chat.id];
                  const preview = messagePreview(latestMessage);
                  const ownLatest = latestMessage?.senderId === session.user.id;
                  return (
                    <button key={chat.id} className={`chat-row ${activeChat?.id === chat.id ? 'active' : ''}`} type="button" onClick={() => openChat(chat)}>
                      <Avatar label={chatTitle(chat)} status={chat.type === 'GROUP' ? null : chatSubtitle(chat)} group={chat.type === 'GROUP'} src={chatAvatarUrl(chat)} />
                      <span>
                        <strong>{chatTitle(chat)}</strong>
                        <small>{preview ? `${ownLatest ? 'You: ' : ''}${preview}` : chatSubtitle(chat)}</small>
                      </span>
                      <time>{latestMessage?.timestamp ? formatTime(latestMessage.timestamp) : ''}</time>
                    </button>
                  );
                })}
              </section>
              <section className="list-section">
                <h2>People</h2>
                {visibleUsers.length === 0 && <p className="empty-copy">No people found</p>}
                {visibleUsers.map((user) => (
                  <button key={user.id} className="chat-row" type="button" onClick={() => createPrivateChat(user.id)}>
                    <Avatar label={user.name} status={presenceByUser[user.id] || 'OFFLINE'} src={user.avatarUrl} />
                    <span>
                      <strong>{user.name}</strong>
                      <small>{presenceByUser[user.id] || 'OFFLINE'}</small>
                    </span>
                    <MessageCircle size={17} />
                  </button>
                ))}
              </section>
            </>
          )}

          {view === 'newGroup' && (
            <GroupPanel
              form={groupForm}
              users={users}
              query={groupQuery}
              presenceByUser={presenceByUser}
              error={groupError}
              busy={groupBusy}
              onChange={setGroupForm}
              onQueryChange={setGroupQuery}
              onToggleMember={toggleGroupMember}
              onSubmit={createGroup}
              onCancel={() => {
                resetGroupForm();
                setView('chats');
              }}
            />
          )}

          {view === 'profile' && (
            <ProfilePanel
              form={profileForm}
              phone={session.user.phone}
              verified={session.user.phoneVerified}
              notice={profileNotice}
              onChange={setProfileForm}
              onSubmit={saveProfile}
            />
          )}

          {view === 'settings' && (
            <SettingsPanel
              settings={settings}
              onSettingChange={updateSetting}
              onDesktopNotificationsChange={requestDesktopNotifications}
              onOpenProfile={() => setView('profile')}
              onLogout={logout}
            />
          )}
        </div>
      </aside>

      <ChatWindow
        chat={activeChat}
        messages={messages.filter((message) => message.chatId === activeChat?.id)}
        typing={typing}
        users={users}
        presenceByUser={presenceByUser}
        settings={settings}
        onSent={(message) => {
          setMessages((current) => current.some((item) => item.id === message.id) ? current : [...current, message]);
          rememberLastMessage(message);
        }}
      />
    </main>
  );
}

function GroupPanel({ form, users, query, presenceByUser, error, busy, onChange, onQueryChange, onToggleMember, onSubmit, onCancel }) {
  const searchText = query.trim().toLowerCase();
  const selectedUsers = users.filter((user) => form.memberIds.includes(user.id));
  const visibleUsers = users.filter((user) => {
    if (!searchText) return true;
    return `${user.name} ${user.phone || ''} ${presenceByUser[user.id] || ''}`.toLowerCase().includes(searchText);
  });

  return (
    <form className="group-panel" onSubmit={onSubmit}>
      <div className="panel-heading">
        <h2>New group</h2>
        <p>{selectedUsers.length} contact{selectedUsers.length === 1 ? '' : 's'} selected</p>
      </div>

      <label className="field">
        <span>Group name</span>
        <input
          value={form.name}
          onChange={(e) => onChange((current) => ({ ...current, name: e.target.value }))}
          placeholder="Group name"
        />
      </label>

      <div className="selected-members">
        {selectedUsers.length === 0 ? (
          <p>No members selected</p>
        ) : selectedUsers.map((user) => (
          <button key={user.id} className="selected-member" type="button" onClick={() => onToggleMember(user.id)} title={`Remove ${user.name}`}>
            <Avatar label={user.name} src={user.avatarUrl} size="small" />
            <span>{user.name}</span>
            <X size={14} />
          </button>
        ))}
      </div>

      <label className="search-box">
        <Search size={17} />
        <input value={query} onChange={(e) => onQueryChange(e.target.value)} placeholder="Search people" />
      </label>

      <section className="member-list">
        <h2>People</h2>
        {users.length === 0 && <p className="empty-copy">No people available yet</p>}
        {users.length > 0 && visibleUsers.length === 0 && <p className="empty-copy">No matching people</p>}
        {visibleUsers.map((user) => {
          const selected = form.memberIds.includes(user.id);
          return (
            <button
              key={user.id}
              className={`member-option ${selected ? 'selected' : ''}`}
              type="button"
              onClick={() => onToggleMember(user.id)}
              aria-pressed={selected}
            >
              <Avatar label={user.name} status={presenceByUser[user.id] || 'OFFLINE'} src={user.avatarUrl} size="small" />
              <span>
                <strong>{user.name}</strong>
                <small>{presenceByUser[user.id] || 'OFFLINE'}</small>
              </span>
              <i>{selected ? <Check size={15} /> : <UserPlus size={15} />}</i>
            </button>
          );
        })}
      </section>

      {error && <p className="error">{error}</p>}
      <div className="group-actions">
        <button className="secondary" type="button" onClick={onCancel}>Cancel</button>
        <button className="primary" type="submit" disabled={busy || form.memberIds.length === 0}>
          {busy ? 'Creating' : `Create group${form.memberIds.length ? ` (${form.memberIds.length + 1})` : ''}`}
        </button>
      </div>
    </form>
  );
}

function ProfilePanel({ form, phone, verified, notice, onChange, onSubmit }) {
  const qrCells = Array.from({ length: 36 }, (_, index) => index);
  return (
    <form className="settings-panel" onSubmit={onSubmit}>
      <div className="panel-heading">
        <h2>Profile</h2>
        <p>Manage your display photo, name, and about text.</p>
      </div>
      <div className="profile-preview">
        <Avatar label={form.name} src={form.avatarUrl} size="large" />
        <div>
          <strong>{form.name || 'Your name'}</strong>
          <span>{form.about || PROFILE_ABOUT}</span>
        </div>
      </div>
      <label className="field">
        <span>Profile photo URL</span>
        <input value={form.avatarUrl} onChange={(e) => onChange((current) => ({ ...current, avatarUrl: e.target.value }))} placeholder="https://example.com/photo.jpg" />
      </label>
      <label className="field">
        <span>Display name</span>
        <input value={form.name} onChange={(e) => onChange((current) => ({ ...current, name: e.target.value }))} placeholder="Your name" />
      </label>
      <label className="field">
        <span>About</span>
        <textarea value={form.about} onChange={(e) => onChange((current) => ({ ...current, about: e.target.value }))} rows={3} />
      </label>
      <div className="profile-meta">
        <Phone size={17} />
        <div>
          <strong>{phone}</strong>
          <span>{verified ? 'Phone verified' : 'Phone not verified'}</span>
        </div>
      </div>
      <div className="qr-share">
        <div className="qr-grid">
          {qrCells.map((cell) => <i key={cell} className={(cell * 7 + 3) % 5 < 2 ? 'filled' : ''} />)}
        </div>
        <span>Profile share code</span>
      </div>
      {notice && <p className="settings-note">{notice}</p>}
      <button className="primary" type="submit">Save profile</button>
    </form>
  );
}

function SettingsPanel({ settings, onSettingChange, onDesktopNotificationsChange, onOpenProfile, onLogout }) {
  return (
    <div className="settings-panel">
      <div className="panel-heading">
        <h2>Settings</h2>
        <p>Account, privacy, chats, and notifications.</p>
      </div>

      <section className="settings-group">
        <button className="settings-link" type="button" onClick={onOpenProfile}>
          <User size={18} />
          <span>
            <strong>Account</strong>
            <small>Profile photo, name, phone</small>
          </span>
          <ChevronRight size={17} />
        </button>
        <button className="settings-link" type="button">
          <Shield size={18} />
          <span>
            <strong>Linked devices</strong>
            <small>Desktop and mobile sessions</small>
          </span>
          <ChevronRight size={17} />
        </button>
      </section>

      <section className="settings-group">
        <h3>Privacy</h3>
        <SelectRow icon={Shield} title="Last seen and online" value={settings.lastSeen} onChange={(value) => onSettingChange('lastSeen', value)} options={[
          ['everyone', 'Everyone'],
          ['contacts', 'My contacts'],
          ['nobody', 'Nobody']
        ]} />
        <SelectRow icon={Camera} title="Profile photo" value={settings.profilePhoto} onChange={(value) => onSettingChange('profilePhoto', value)} options={[
          ['everyone', 'Everyone'],
          ['contacts', 'My contacts'],
          ['nobody', 'Nobody']
        ]} />
        <SelectRow icon={User} title="About" value={settings.aboutVisibility} onChange={(value) => onSettingChange('aboutVisibility', value)} options={[
          ['everyone', 'Everyone'],
          ['contacts', 'My contacts'],
          ['nobody', 'Nobody']
        ]} />
        <ToggleRow icon={CheckCheck} title="Read receipts" detail="Show blue ticks when messages are read" checked={settings.readReceipts} onChange={(checked) => onSettingChange('readReceipts', checked)} />
        <SelectRow icon={Users} title="Group invites" value={settings.groupInvites} onChange={(value) => onSettingChange('groupInvites', value)} options={[
          ['everyone', 'Everyone'],
          ['contacts', 'My contacts'],
          ['nobody', 'Nobody']
        ]} />
        <ToggleRow icon={Lock} title="App lock" detail="Require device lock before opening chats" checked={settings.appLock} onChange={(checked) => onSettingChange('appLock', checked)} />
      </section>

      <section className="settings-group">
        <h3>Chats</h3>
        <div className="theme-switcher">
          <button className={settings.theme === 'light' ? 'active' : ''} type="button" onClick={() => onSettingChange('theme', 'light')}><Sun size={16} /> Light</button>
          <button className={settings.theme === 'dark' ? 'active' : ''} type="button" onClick={() => onSettingChange('theme', 'dark')}><Moon size={16} /> Dark</button>
        </div>
        <SelectRow icon={Image} title="Chat wallpaper" value={settings.wallpaper} onChange={(value) => onSettingChange('wallpaper', value)} options={[
          ['doodle', 'Doodle'],
          ['mint', 'Mint'],
          ['plain', 'Plain']
        ]} />
        <SelectRow icon={MessageCircle} title="Font size" value={settings.fontSize} onChange={(value) => onSettingChange('fontSize', value)} options={[
          ['compact', 'Compact'],
          ['normal', 'Normal'],
          ['large', 'Large']
        ]} />
        <ToggleRow icon={Send} title="Enter to send" detail="Use Shift + Enter for a new line" checked={settings.enterToSend} onChange={(checked) => onSettingChange('enterToSend', checked)} />
      </section>

      <section className="settings-group">
        <h3>Notifications</h3>
        <ToggleRow icon={Bell} title="Message notifications" detail="Notify for private chats" checked={settings.messageNotifications} onChange={(checked) => onSettingChange('messageNotifications', checked)} />
        <ToggleRow icon={Users} title="Group notifications" detail="Notify for group messages" checked={settings.groupNotifications} onChange={(checked) => onSettingChange('groupNotifications', checked)} />
        <ToggleRow icon={Volume2} title="Sound" detail="Play a sound for new messages" checked={settings.sound} onChange={(checked) => onSettingChange('sound', checked)} />
        <ToggleRow icon={Bell} title="Desktop notifications" detail="Ask this browser for notification permission" checked={settings.desktopNotifications} onChange={onDesktopNotificationsChange} />
      </section>

      <button className="danger-button" type="button" onClick={onLogout}><LogOut size={17} /> Logout</button>
    </div>
  );
}

function ToggleRow({ icon: Icon, title, detail, checked, onChange }) {
  return (
    <button className="toggle-row" type="button" onClick={() => onChange(!checked)} role="switch" aria-checked={checked}>
      <Icon size={18} />
      <span>
        <strong>{title}</strong>
        {detail && <small>{detail}</small>}
      </span>
      <i className={`switch ${checked ? 'on' : ''}`} />
    </button>
  );
}

function SelectRow({ icon: Icon, title, value, options, onChange }) {
  return (
    <label className="select-row">
      <Icon size={18} />
      <span>{title}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map(([optionValue, label]) => <option key={optionValue} value={optionValue}>{label}</option>)}
      </select>
    </label>
  );
}

function ChatWindow({ chat, messages, typing, users, presenceByUser, settings, onSent }) {
  const { api, session } = useApi();
  const [text, setText] = useState('');
  const [file, setFile] = useState(null);

  if (!chat) {
    return (
      <section className="empty-state">
        <div className="empty-illustration"><MessageCircle size={48} /></div>
        <h2>Chit Chat Web</h2>
        <p>Select a conversation to start messaging.</p>
      </section>
    );
  }

  const recipients = [...new Set(chat.memberIds.filter((id) => id !== session.user.id))];
  const otherUserId = chat.type === 'PRIVATE' ? recipients[0] : null;
  const otherUser = users.find((user) => user.id === otherUserId);
  const groupMemberNames = chat.type === 'GROUP'
    ? chat.memberIds
      .map((id) => id === session.user.id ? 'You' : users.find((user) => user.id === id)?.name)
      .filter(Boolean)
    : [];
  const groupPreview = groupMemberNames.length
    ? `${chat.memberIds.length} members - ${groupMemberNames.slice(0, 4).join(', ')}${groupMemberNames.length > 4 ? '...' : ''}`
    : `${chat.memberIds.length} members`;
  const title = chat.name || (chat.type === 'GROUP' ? 'Group chat' : otherUser?.name || 'Private chat');
  const subtitle = typing
    ? `${users.find((user) => user.id === typing)?.name || 'Someone'} is typing`
    : chat.type === 'PRIVATE'
      ? presenceByUser[otherUserId] || 'OFFLINE'
      : groupPreview;
  const sendTyping = (typingState) => {
    api.post('/api/presence/typing', { chatId: chat.id, userId: session.user.id, typing: typingState }).catch(() => {});
  };

  const send = async (event) => {
    event.preventDefault();
    let mediaUrl = null;
    let type = 'TEXT';
    if (file) {
      const form = new FormData();
      form.append('file', file);
      const { data } = await api.post('/api/messages/media', form);
      mediaUrl = data.url;
      type = file.type.startsWith('image/') ? 'IMAGE' : 'FILE';
    }
    if (!text.trim() && !mediaUrl) return;
    const { data } = await api.post('/api/messages', {
      chatId: chat.id,
      senderId: session.user.id,
      recipientIds: recipients,
      content: text,
      type,
      mediaUrl
    });
    onSent({ ...data, status: 'SENT' });
    setText('');
    setFile(null);
    sendTyping(false);
  };

  const handleKeyDown = (event) => {
    if (settings.enterToSend && event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  };

  let previousDay = '';

  return (
    <section className="chat-window">
      <header className="chat-header">
        <Avatar label={title} status={chat.type === 'PRIVATE' ? subtitle : null} group={chat.type === 'GROUP'} src={otherUser?.avatarUrl} />
        <div>
          <strong>{title}</strong>
          <span>{subtitle}</span>
        </div>
        <div className="chat-actions">
          <button className="icon-button" type="button" title="Voice call"><Phone size={18} /></button>
          <button className="icon-button" type="button" title="Video call"><Video size={18} /></button>
          <button className="icon-button" type="button" title="Chat options"><MoreVertical size={18} /></button>
        </div>
      </header>
      <div className="message-list">
        {messages.map((message) => {
          const own = message.senderId === session.user.id;
          const currentDay = dayLabel(message.timestamp);
          const showDay = currentDay !== previousDay;
          previousDay = currentDay;
          return (
            <React.Fragment key={message.id}>
              {showDay && <div className="date-chip">{currentDay}</div>}
              <article className={`bubble ${own ? 'own' : ''}`}>
                {message.type === 'IMAGE' && <img src={`${API_BASE_URL}${message.mediaUrl}`} alt="" />}
                {message.type === 'FILE' && <a href={`${API_BASE_URL}${message.mediaUrl}`}>Attachment</a>}
                {message.content && <p>{message.content}</p>}
                <footer>
                  <time>{formatTime(message.timestamp)}</time>
                  {own && settings.readReceipts && <StatusIcon status={message.status || 'SENT'} />}
                </footer>
              </article>
            </React.Fragment>
          );
        })}
      </div>
      <form className="composer" onSubmit={send}>
        <button className="icon-button" type="button" title="Emoji" onClick={() => setText((current) => `${current}:)`)}>
          <Smile size={18} />
        </button>
        <label className="icon-button" title="Attach file">
          <Paperclip size={18} />
          <input type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        </label>
        <label className="icon-button" title="Attach image">
          <Image size={18} />
          <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        </label>
        <textarea
          value={text}
          placeholder={file ? file.name : 'Type a message'}
          rows={1}
          onFocus={() => sendTyping(true)}
          onBlur={() => sendTyping(false)}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button className="send-button" type="submit" title="Send"><Send size={18} /></button>
      </form>
    </section>
  );
}

function StatusIcon({ status }) {
  if (status === 'READ') return <CheckCheck size={15} className="read" />;
  if (status === 'DELIVERED') return <CheckCheck size={15} />;
  return <Check size={15} />;
}

function Root() {
  const { session } = useApi();
  return session ? <ChatApp /> : <AuthScreen />;
}

createRoot(document.getElementById('root')).render(
  <ApiProvider>
    <Root />
  </ApiProvider>
);
