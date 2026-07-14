import { useCallback, useEffect, useRef, useState } from 'react';
import SockJS from 'sockjs-client';
import { Client } from '@stomp/stompjs';
import { ChevronRight, LogOut, MessageCircle, Plus, Search, Settings, User, UserPlus, Users } from 'lucide-react';
import { API_BASE_URL, WS_URL, joinUrl } from './config';
import { DEFAULT_SETTINGS, PROFILE_ABOUT, SETTINGS_KEY } from './constants';
import { dedupeChats, formatTime, messagePreview, parseFrameBody, readStoredJson, sortChatsByActivity } from './utils/chat';
import { useApi } from './context/ApiContext';
import { AuthScreen } from './components/AuthScreen';
import { Avatar } from './components/Avatar';
import { ChatWindow } from './components/ChatWindow';
import { ChatInfoPanel } from './panels/ChatInfoPanel';
import { GroupPanel } from './panels/GroupPanel';
import { ProfilePanel } from './panels/ProfilePanel';
import { SettingsPanel } from './panels/SettingsPanel';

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
  const [contactPhone, setContactPhone] = useState('');
  const [contactNotice, setContactNotice] = useState('');
  const [contactBusy, setContactBusy] = useState(false);
  const [blockedUserIds, setBlockedUserIds] = useState([]);
  const [safetyNotice, setSafetyNotice] = useState('');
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

  const upsertUsers = useCallback((nextUsers) => {
    const safeUsers = nextUsers.filter((user) => user?.id && user.id !== session.user.id);
    setUsers((current) => {
      const byId = new Map(current.map((user) => [user.id, user]));
      safeUsers.forEach((user) => byId.set(user.id, user));
      return [...byId.values()].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    });
  }, [session.user.id]);

  const applyUpdatedChat = useCallback((updatedChat) => {
    setActiveChat((current) => current?.id === updatedChat.id ? updatedChat : current);
    setChats((current) => sortChatsByActivity(
      current.map((chat) => chat.id === updatedChat.id ? updatedChat : chat),
      lastMessageByChatRef.current
    ));
  }, []);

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
      api.get('/api/users/contacts').catch(() => ({ data: [] })),
      api.get(`/api/chats/users/${session.user.id}`).catch(() => ({ data: [] })),
      api.get('/api/users/blocks').catch(() => ({ data: [] }))
    ]).then(([userResponse, chatResponse, blockResponse]) => {
      const otherUsers = userResponse.data.filter((user) => user.id !== session.user.id);
      const nextChats = sortChatsByActivity(chatResponse.data, lastMessageByChatRef.current);
      setUsers(otherUsers);
      setChats(nextChats);
      setBlockedUserIds((blockResponse.data || []).map(Number));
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

  const saveContact = async (event) => {
    event.preventDefault();
    setContactNotice('');
    const phone = contactPhone.trim();
    if (!phone) {
      setContactNotice('Enter a phone number to save.');
      return;
    }
    setContactBusy(true);
    try {
      const { data } = await api.post('/api/users/contacts', { phone });
      setContactPhone('');
      if (data.user) {
        upsertUsers([data.user]);
        setContactNotice(`${data.user.name} is now in your contacts.`);
        api.get(`/api/presence/${data.user.id}`)
          .then(({ data: presence }) => setPresenceByUser((current) => ({ ...current, [Number(presence.userId)]: presence.status })))
          .catch(() => {});
      } else {
        setContactNotice('Number saved. The profile will appear after that user joins.');
      }
    } catch (error) {
      setContactNotice(error?.response?.data?.message || 'Contact could not be saved.');
    } finally {
      setContactBusy(false);
    }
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

  const openChatInfo = async () => {
    if (!activeChat) return;
    setSafetyNotice('');
    try {
      const { data } = await api.get(`/api/chats/${activeChat.id}`);
      applyUpdatedChat(data);
    } catch {
      // Keep the local chat open if the metadata refresh fails.
    }
    setView('chatInfo');
  };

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
      setChats((current) => current.filter((chat) => chat.id !== activeChat.id));
      setActiveChat(null);
      setView('chats');
      return;
    }
    applyUpdatedChat(data);
  };

  const blockUser = async (userId) => {
    setSafetyNotice('');
    const { data } = await api.post(`/api/users/blocks/${userId}`);
    setBlockedUserIds((data || []).map(Number));
    setSafetyNotice('Contact blocked.');
  };

  const unblockUser = async (userId) => {
    setSafetyNotice('');
    const { data } = await api.delete(`/api/users/blocks/${userId}`);
    setBlockedUserIds((data || []).map(Number));
    setSafetyNotice('Contact unblocked.');
  };

  const reportUser = async (userId) => {
    setSafetyNotice('');
    await api.post('/api/users/reports', {
      reportedUserId: userId,
      chatId: activeChat?.id,
      reason: 'Reported from Chit Chat Web'
    });
    setSafetyNotice('Report submitted.');
  };

  const deleteAccount = async () => {
    if (!window.confirm('Delete this account? Your profile will be anonymized and you will be logged out.')) return;
    await api.delete('/api/users/me');
    logout();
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
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search chats or contacts" />
              </label>
              <form className="contact-form" onSubmit={saveContact}>
                <label className="field">
                  <span>Save contact by phone</span>
                  <input
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="+919876543210"
                  />
                </label>
                <button className="primary" type="submit" disabled={contactBusy}>
                  <UserPlus size={17} /> {contactBusy ? 'Saving' : 'Save'}
                </button>
                {contactNotice && <p className="settings-note">{contactNotice}</p>}
              </form>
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
                <h2>Saved contacts</h2>
                {visibleUsers.length === 0 && <p className="empty-copy">No saved contacts found</p>}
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
              onDeleteAccount={deleteAccount}
            />
          )}

          {view === 'chatInfo' && (
            <ChatInfoPanel
              chat={activeChat}
              currentUserId={session.user.id}
              users={users}
              presenceByUser={presenceByUser}
              blockedUserIds={blockedUserIds}
              notice={safetyNotice}
              onBack={() => setView('chats')}
              onAddMember={addGroupMember}
              onPromote={promoteGroupAdmin}
              onDemote={demoteGroupAdmin}
              onRemove={removeGroupMember}
              onBlock={blockUser}
              onUnblock={unblockUser}
              onReport={reportUser}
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
        blockedUserIds={blockedUserIds}
        onOpenDetails={openChatInfo}
        onSent={(message) => {
          setMessages((current) => current.some((item) => item.id === message.id) ? current : [...current, message]);
          rememberLastMessage(message);
        }}
      />
    </main>
  );
}

export function Root() {
  const { session } = useApi();
  return session ? <ChatApp /> : <AuthScreen />;
}

export default Root;

