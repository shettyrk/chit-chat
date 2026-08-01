import { useCallback, useEffect, useMemo, useState } from 'react';
import { LogOut, MessageCircle, Plus, Settings, User as UserIcon, Users } from 'lucide-react';
import type { Chat, UserId } from '@chitchat/shared-types';

import { Avatar } from './components/Avatar';
import { PROFILE_ABOUT, SETTINGS_STORAGE_KEY } from './config';
import { DEFAULT_SETTINGS, type UiSettings } from './lib/settings';
import { readJson, writeJson } from './lib/storage';
import { AuthScreen } from './features/auth/AuthScreen';
import { CallOverlay } from './features/calls/CallOverlay';
import { IncomingCallCard } from './features/calls/IncomingCallCard';
import { Sidebar } from './features/chats/Sidebar';
import { useChatData } from './features/chats/useChatData';
import { ChatWindow } from './features/messages/ChatWindow';
import { ChatInfoPanel } from './features/panels/ChatInfoPanel';
import { GroupPanel, type GroupForm } from './features/panels/GroupPanel';
import { ProfilePanel, type ProfileForm } from './features/panels/ProfilePanel';
import { SettingsPanel } from './features/panels/SettingsPanel';
import { CallProvider, useCall } from './providers/CallProvider';
import { RealtimeProvider, useRealtime } from './providers/RealtimeProvider';
import { SessionProvider, useAuthenticatedSession, useSession } from './providers/SessionProvider';

type View = 'chats' | 'newGroup' | 'profile' | 'settings' | 'chatInfo';

function Workspace() {
  const { api, session, signOut, updateUser } = useAuthenticatedSession();
  const { status } = useRealtime();
  const call = useCall();

  const [view, setView] = useState<View>('chats');
  const [activeChat, setActiveChat] = useState<Chat | null>(null);
  const [query, setQuery] = useState('');
  const [settings, setSettings] = useState<UiSettings>(() =>
    readJson(SETTINGS_STORAGE_KEY, DEFAULT_SETTINGS),
  );

  const data = useChatData(activeChat);
  const {
    users,
    usersById,
    chats,
    messagesByChat,
    lastMessageByChat,
    presenceByUser,
    blockedUserIds,
    typingUserId,
    setBlockedUserIds,
    upsertUsers,
    applyUpdatedChat,
    openChat,
    loadOlderMessages,
    registerSentMessage,
  } = data;

  useEffect(() => writeJson(SETTINGS_STORAGE_KEY, settings), [settings]);

  const updateSetting = useCallback(
    <K extends keyof UiSettings>(key: K, value: UiSettings[K]) => {
      setSettings((current) => ({ ...current, [key]: value }));
    },
    [],
  );

  // Keep the open chat pointing at the freshest copy from the list.
  useEffect(() => {
    if (!activeChat) return;
    const refreshed = chats.find((chat) => chat.id === activeChat.id);
    if (refreshed && refreshed !== activeChat) setActiveChat(refreshed);
  }, [chats, activeChat]);

  const selectChat = useCallback(
    async (chat: Chat) => {
      setActiveChat(chat);
      setView('chats');
      await openChat(chat);
    },
    [openChat],
  );

  // -- contacts and groups ------------------------------------------------

  const [contactPhone, setContactPhone] = useState('');
  const [contactNotice, setContactNotice] = useState('');
  const [contactBusy, setContactBusy] = useState(false);

  const saveContact = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault();
      const phone = contactPhone.trim();
      if (!phone) {
        setContactNotice('Enter a phone number to save.');
        return;
      }
      setContactBusy(true);
      setContactNotice('');
      try {
        const result = await api.saveContact(phone);
        setContactPhone('');
        if (result.user) {
          upsertUsers([result.user]);
          setContactNotice(`${result.user.name} is now in your contacts.`);
        } else {
          setContactNotice('Number saved. The profile appears once that person joins.');
        }
      } catch (error) {
        setContactNotice(error instanceof Error ? error.message : 'Contact could not be saved.');
      } finally {
        setContactBusy(false);
      }
    },
    [api, contactPhone, upsertUsers],
  );

  const startPrivateChat = useCallback(
    async (userId: UserId) => {
      const existing = chats.find(
        (chat) => chat.type === 'PRIVATE' && chat.memberIds.includes(userId),
      );
      if (existing) {
        await selectChat(existing);
        return;
      }
      const chat = await api.createChat({ type: 'PRIVATE', memberIds: [session.user.id, userId] });
      applyUpdatedChat(chat);
      await selectChat(chat);
    },
    [api, applyUpdatedChat, chats, selectChat, session.user.id],
  );

  const [groupForm, setGroupForm] = useState<GroupForm>({ name: '', memberIds: [] });
  const [groupQuery, setGroupQuery] = useState('');
  const [groupError, setGroupError] = useState('');
  const [groupBusy, setGroupBusy] = useState(false);

  const createGroup = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault();
      if (groupForm.memberIds.length === 0) {
        setGroupError('Choose at least one person for the group.');
        return;
      }
      setGroupBusy(true);
      setGroupError('');
      try {
        const chat = await api.createChat({
          type: 'GROUP',
          name: groupForm.name.trim() || 'New group',
          memberIds: [...new Set([session.user.id, ...groupForm.memberIds])],
        });
        applyUpdatedChat(chat);
        setGroupForm({ name: '', memberIds: [] });
        setGroupQuery('');
        await selectChat(chat);
      } catch (error) {
        setGroupError(error instanceof Error ? error.message : 'Group could not be created.');
      } finally {
        setGroupBusy(false);
      }
    },
    [api, applyUpdatedChat, groupForm, selectChat, session.user.id],
  );

  // -- chat administration and safety -------------------------------------

  const [safetyNotice, setSafetyNotice] = useState('');

  const openChatInfo = useCallback(async () => {
    if (!activeChat) return;
    setSafetyNotice('');
    // Refresh membership before showing it; it may have changed elsewhere.
    await api.getChat(activeChat.id).then(applyUpdatedChat).catch(() => {});
    setView('chatInfo');
  }, [activeChat, api, applyUpdatedChat]);

  const removeMember = useCallback(
    async (userId: UserId) => {
      if (!activeChat) return;
      const updated = await api.removeChatMember(activeChat.id, userId);
      if (userId === session.user.id) {
        setActiveChat(null);
        setView('chats');
        return;
      }
      applyUpdatedChat(updated);
    },
    [activeChat, api, applyUpdatedChat, session.user.id],
  );

  const profileFormFromSession = useMemo<ProfileForm>(
    () => ({
      name: session.user.name ?? '',
      about: session.user.about ?? PROFILE_ABOUT,
      avatarUrl: session.user.avatarUrl ?? '',
    }),
    [session.user],
  );
  const [profileForm, setProfileForm] = useState<ProfileForm>(profileFormFromSession);
  const [profileNotice, setProfileNotice] = useState('');
  useEffect(() => setProfileForm(profileFormFromSession), [profileFormFromSession]);

  const saveProfile = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault();
      setProfileNotice('');
      try {
        const updated = await api.updateProfile(session.user.id, profileForm);
        updateUser(updated);
        setProfileNotice('Profile saved.');
      } catch (error) {
        setProfileNotice(error instanceof Error ? error.message : 'Profile could not be saved.');
      }
    },
    [api, profileForm, session.user.id, updateUser],
  );

  const deleteAccount = useCallback(async () => {
    const confirmed = window.confirm(
      'Delete this account? Your profile will be anonymised and you will be signed out.',
    );
    if (!confirmed) return;
    await api.deleteAccount();
    signOut();
  }, [api, signOut]);

  const requestDesktopNotifications = useCallback(
    async (enabled: boolean) => {
      if (!enabled || !('Notification' in window)) {
        updateSetting('desktopNotifications', false);
        return;
      }
      const permission = await Notification.requestPermission();
      updateSetting('desktopNotifications', permission === 'granted');
    },
    [updateSetting],
  );

  const activeMessages = activeChat ? (messagesByChat[activeChat.id] ?? []) : [];
  const incomingCaller =
    call.phase === 'ringing-in' && call.call
      ? (usersById.get(call.call.initiatorId) ?? null)
      : null;

  return (
    <main
      className={`app-shell theme-${settings.theme} wallpaper-${settings.wallpaper} font-${settings.fontSize}`}
    >
      <aside className="sidebar">
        <nav className="sidebar-rail" aria-label="Main sections">
          <button className="rail-avatar" type="button" onClick={() => setView('profile')} title="Profile">
            <Avatar label={session.user.name} status="ONLINE" src={session.user.avatarUrl} />
          </button>
          <button
            className={`rail-button ${view === 'chats' ? 'active' : ''}`}
            type="button"
            title="Chats"
            onClick={() => setView('chats')}
          >
            <MessageCircle size={20} />
          </button>
          <button
            className={`rail-button ${view === 'newGroup' ? 'active' : ''}`}
            type="button"
            title="New group"
            onClick={() => setView('newGroup')}
          >
            <Users size={20} />
          </button>
          <button
            className={`rail-button ${view === 'profile' ? 'active' : ''}`}
            type="button"
            title="Profile"
            onClick={() => setView('profile')}
          >
            <UserIcon size={20} />
          </button>
          <button
            className={`rail-button ${view === 'settings' ? 'active' : ''}`}
            type="button"
            title="Settings"
            onClick={() => setView('settings')}
          >
            <Settings size={20} />
          </button>
          <span
            className={`rail-status ${status === 'connected' ? 'online' : ''}`}
            title={`Connection: ${status}`}
          />
          <button className="rail-button" type="button" title="Logout" onClick={signOut}>
            <LogOut size={20} />
          </button>
        </nav>

        <div className="sidebar-panel">
          <div className="profile-row">
            <button className="avatar-button" type="button" onClick={() => setView('profile')}>
              <Avatar label={session.user.name} status="ONLINE" src={session.user.avatarUrl} />
            </button>
            <div>
              <strong>{session.user.name}</strong>
              <span>
                {status === 'connected'
                  ? (session.user.about ?? PROFILE_ABOUT)
                  : `Connection ${status}`}
              </span>
            </div>
            <button className="icon-button" type="button" title="Create group" onClick={() => setView('newGroup')}>
              <Plus size={18} />
            </button>
          </div>

          {view === 'chats' && (
            <Sidebar
              chats={chats}
              users={users}
              currentUserId={session.user.id}
              usersById={usersById}
              presenceByUser={presenceByUser}
              lastMessageByChat={lastMessageByChat}
              activeChatId={activeChat?.id ?? null}
              query={query}
              contactPhone={contactPhone}
              contactNotice={contactNotice}
              contactBusy={contactBusy}
              onQueryChange={setQuery}
              onContactPhoneChange={setContactPhone}
              onSaveContact={saveContact}
              onOpenChat={(chat) => void selectChat(chat)}
              onStartPrivateChat={(userId) => void startPrivateChat(userId)}
              onNewGroup={() => setView('newGroup')}
            />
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
              onToggleMember={(userId) =>
                setGroupForm((current) => ({
                  ...current,
                  memberIds: current.memberIds.includes(userId)
                    ? current.memberIds.filter((id) => id !== userId)
                    : [...current.memberIds, userId],
                }))
              }
              onSubmit={(event) => void createGroup(event)}
              onCancel={() => {
                setGroupForm({ name: '', memberIds: [] });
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
              onSubmit={(event) => void saveProfile(event)}
            />
          )}

          {view === 'settings' && (
            <SettingsPanel
              settings={settings}
              onSettingChange={updateSetting}
              onDesktopNotificationsChange={(enabled) => void requestDesktopNotifications(enabled)}
              onOpenProfile={() => setView('profile')}
              onLogout={signOut}
              onDeleteAccount={() => void deleteAccount()}
            />
          )}

          {view === 'chatInfo' && (
            <ChatInfoPanel
              chat={activeChat}
              currentUserId={session.user.id}
              users={users}
              usersById={usersById}
              presenceByUser={presenceByUser}
              blockedUserIds={blockedUserIds}
              notice={safetyNotice}
              onBack={() => setView('chats')}
              onAddMember={async (userId) => {
                if (activeChat) applyUpdatedChat(await api.addChatMember(activeChat.id, userId));
              }}
              onPromote={async (userId) => {
                if (activeChat) applyUpdatedChat(await api.promoteAdmin(activeChat.id, userId));
              }}
              onDemote={async (userId) => {
                if (activeChat) applyUpdatedChat(await api.demoteAdmin(activeChat.id, userId));
              }}
              onRemove={removeMember}
              onBlock={async (userId) => {
                setBlockedUserIds((await api.blockUser(userId)).map(Number));
                setSafetyNotice('Contact blocked.');
              }}
              onUnblock={async (userId) => {
                setBlockedUserIds((await api.unblockUser(userId)).map(Number));
                setSafetyNotice('Contact unblocked.');
              }}
              onReport={async (userId) => {
                await api.reportUser({
                  reportedUserId: userId,
                  chatId: activeChat?.id,
                  reason: 'Reported from Chit Chat Web',
                });
                setSafetyNotice('Report submitted.');
              }}
            />
          )}
        </div>
      </aside>

      <ChatWindow
        chat={activeChat}
        messages={activeMessages}
        currentUserId={session.user.id}
        usersById={usersById}
        presenceByUser={presenceByUser}
        blockedUserIds={blockedUserIds}
        typingUserId={typingUserId}
        settings={settings}
        onOpenDetails={() => void openChatInfo()}
        onLoadOlder={() => activeChat && void loadOlderMessages(activeChat.id)}
        onSent={registerSentMessage}
      />

      {call.phase === 'ringing-in' && call.call && (
        <IncomingCallCard
          call={call.call}
          caller={incomingCaller}
          soundEnabled={settings.sound}
          onAccept={() => void call.acceptCall()}
          onDecline={() => void call.declineCall()}
        />
      )}

      <CallOverlay usersById={usersById} currentUser={session.user} />

      {call.error && (
        <div className="call-error-toast" role="alert">
          <span>{call.error}</span>
          <button type="button" onClick={call.dismissError}>
            Dismiss
          </button>
        </div>
      )}
    </main>
  );
}

/** Signed-in tree: realtime and calling only exist once there is a session. */
function AuthenticatedApp() {
  return (
    <RealtimeProvider>
      <CallProvider>
        <Workspace />
      </CallProvider>
    </RealtimeProvider>
  );
}

function Root() {
  const { session } = useSession();
  return session ? <AuthenticatedApp /> : <AuthScreen />;
}

export function App() {
  return (
    <SessionProvider>
      <Root />
    </SessionProvider>
  );
}
