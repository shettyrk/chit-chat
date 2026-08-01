import { ChevronRight, MessageCircle, Search, UserPlus, Users } from 'lucide-react';
import type { Chat, PresenceStatus, User, UserId } from '@chitchat/shared-types';

import { Avatar } from '../../components/Avatar';
import { formatTime, messagePreview } from '../../lib/format';
import { otherMemberId } from '../../lib/chats';
import type { ChatMessage } from '../../lib/types';

interface SidebarProps {
  chats: Chat[];
  users: User[];
  currentUserId: UserId;
  usersById: Map<UserId, User>;
  presenceByUser: Record<UserId, PresenceStatus>;
  lastMessageByChat: Record<number, ChatMessage>;
  activeChatId: number | null;
  query: string;
  contactPhone: string;
  contactNotice: string;
  contactBusy: boolean;
  onQueryChange: (value: string) => void;
  onContactPhoneChange: (value: string) => void;
  onSaveContact: (event: React.FormEvent) => void;
  onOpenChat: (chat: Chat) => void;
  onStartPrivateChat: (userId: UserId) => void;
  onNewGroup: () => void;
}

export function Sidebar({
  chats,
  users,
  currentUserId,
  usersById,
  presenceByUser,
  lastMessageByChat,
  activeChatId,
  query,
  contactPhone,
  contactNotice,
  contactBusy,
  onQueryChange,
  onContactPhoneChange,
  onSaveContact,
  onOpenChat,
  onStartPrivateChat,
  onNewGroup,
}: SidebarProps) {
  const search = query.trim().toLowerCase();

  const titleFor = (chat: Chat): string => {
    if (chat.name) return chat.name;
    if (chat.type === 'GROUP') return 'Group chat';
    const peerId = otherMemberId(chat, currentUserId);
    return peerId === null ? `Chat #${chat.id}` : (usersById.get(peerId)?.name ?? `Chat #${chat.id}`);
  };

  const subtitleFor = (chat: Chat): string => {
    if (chat.type === 'GROUP') return `${chat.memberIds.length} members`;
    const peerId = otherMemberId(chat, currentUserId);
    return peerId === null ? '' : (presenceByUser[peerId] ?? 'OFFLINE');
  };

  const visibleChats = chats.filter((chat) =>
    search
      ? `${titleFor(chat)} ${subtitleFor(chat)} ${messagePreview(lastMessageByChat[chat.id])}`
          .toLowerCase()
          .includes(search)
      : true,
  );

  const visibleUsers = users.filter((user) =>
    search
      ? `${user.name ?? ''} ${user.phone} ${presenceByUser[user.id] ?? ''}`
          .toLowerCase()
          .includes(search)
      : true,
  );

  return (
    <>
      <div className="sidebar-heading">
        <div>
          <h1>Chats</h1>
          <p>
            {visibleChats.length} conversation{visibleChats.length === 1 ? '' : 's'}
          </p>
        </div>
      </div>

      <label className="search-box">
        <Search size={17} />
        <input
          value={query}
          placeholder="Search chats or contacts"
          onChange={(event) => onQueryChange(event.target.value)}
        />
      </label>

      <form className="contact-form" onSubmit={onSaveContact}>
        <label className="field">
          <span>Save contact by phone</span>
          <input
            value={contactPhone}
            placeholder="+919876543210"
            onChange={(event) => onContactPhoneChange(event.target.value)}
          />
        </label>
        <button className="primary" type="submit" disabled={contactBusy}>
          <UserPlus size={17} /> {contactBusy ? 'Saving…' : 'Save'}
        </button>
        {contactNotice && <p className="settings-note">{contactNotice}</p>}
      </form>

      <button className="sidebar-action" type="button" onClick={onNewGroup}>
        <span>
          <Users size={17} /> New group
        </span>
        <ChevronRight size={17} />
      </button>

      <section className="list-section">
        <h2>Chats</h2>
        {visibleChats.length === 0 && <p className="empty-copy">No conversations yet</p>}
        {visibleChats.map((chat) => {
          const latest = lastMessageByChat[chat.id];
          const preview = messagePreview(latest);
          const ownLatest = latest?.senderId === currentUserId;
          const peerId = otherMemberId(chat, currentUserId);
          const peer = peerId === null ? null : usersById.get(peerId);

          return (
            <button
              key={chat.id}
              className={`chat-row ${activeChatId === chat.id ? 'active' : ''}`}
              type="button"
              onClick={() => onOpenChat(chat)}
            >
              <Avatar
                label={titleFor(chat)}
                status={chat.type === 'GROUP' ? null : subtitleFor(chat)}
                group={chat.type === 'GROUP'}
                src={peer?.avatarUrl}
              />
              <span>
                <strong>{titleFor(chat)}</strong>
                <small>{preview ? `${ownLatest ? 'You: ' : ''}${preview}` : subtitleFor(chat)}</small>
              </span>
              <time>{latest ? formatTime(latest.createdAt) : ''}</time>
            </button>
          );
        })}
      </section>

      <section className="list-section">
        <h2>Saved contacts</h2>
        {visibleUsers.length === 0 && <p className="empty-copy">No saved contacts found</p>}
        {visibleUsers.map((user) => (
          <button
            key={user.id}
            className="chat-row"
            type="button"
            onClick={() => onStartPrivateChat(user.id)}
          >
            <Avatar
              label={user.name}
              status={presenceByUser[user.id] ?? 'OFFLINE'}
              src={user.avatarUrl}
            />
            <span>
              <strong>{user.name}</strong>
              <small>{presenceByUser[user.id] ?? 'OFFLINE'}</small>
            </span>
            <MessageCircle size={17} />
          </button>
        ))}
      </section>
    </>
  );
}
