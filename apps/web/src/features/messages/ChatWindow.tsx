import { Fragment, useEffect, useRef, useState } from 'react';
import { Info, MessageCircle, Phone, Video } from 'lucide-react';
import type { Chat, PresenceStatus, User, UserId } from '@chitchat/shared-types';

import { Avatar } from '../../components/Avatar';
import { dayLabel } from '../../lib/format';
import { otherMemberId } from '../../lib/chats';
import type { ChatMessage } from '../../lib/types';
import type { UiSettings } from '../../lib/settings';
import { useCall } from '../../providers/CallProvider';
import { Composer } from './Composer';
import { MessageBubble } from './MessageBubble';

interface ChatWindowProps {
  chat: Chat | null;
  messages: ChatMessage[];
  currentUserId: UserId;
  usersById: Map<UserId, User>;
  presenceByUser: Record<UserId, PresenceStatus>;
  blockedUserIds: UserId[];
  typingUserId: UserId | null;
  settings: UiSettings;
  onOpenDetails: () => void;
  onLoadOlder: () => void;
  onSent: (message: ChatMessage) => void;
}

export function ChatWindow({
  chat,
  messages,
  currentUserId,
  usersById,
  presenceByUser,
  blockedUserIds,
  typingUserId,
  settings,
  onOpenDetails,
  onLoadOlder,
  onSent,
}: ChatWindowProps) {
  const { startCall, canCall, phase } = useCall();
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const messageCount = messages.length;

  // Follow the conversation as it grows.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messageCount, chat?.id]);

  useEffect(() => setReplyTo(null), [chat?.id]);

  if (!chat) {
    return (
      <section className="empty-state">
        <div className="empty-illustration">
          <MessageCircle size={48} />
        </div>
        <h2>Chit Chat</h2>
        <p>Select a conversation to start messaging.</p>
      </section>
    );
  }

  const peerId = otherMemberId(chat, currentUserId);
  const peer = peerId === null ? null : (usersById.get(peerId) ?? null);
  const blocked = peerId !== null && blockedUserIds.includes(peerId);
  const isGroup = chat.type === 'GROUP';

  const title = chat.name || (isGroup ? 'Group chat' : (peer?.name ?? 'Private chat'));
  const subtitle = (() => {
    if (typingUserId !== null) {
      return `${usersById.get(typingUserId)?.name ?? 'Someone'} is typing…`;
    }
    if (isGroup) return `${chat.memberIds.length} members`;
    return peerId === null ? '' : (presenceByUser[peerId] ?? 'OFFLINE');
  })();

  // A call needs a real peer, media permission, and no call already running.
  const callDisabled = !canCall || phase !== 'idle' || blocked;
  const callTitle = !canCall
    ? 'Calling requires HTTPS or localhost'
    : phase !== 'idle'
      ? 'Already in a call'
      : blocked
        ? 'This contact is blocked'
        : undefined;

  let previousDay = '';

  return (
    <section className="chat-window">
      <header className="chat-header">
        <Avatar
          label={title}
          status={isGroup ? null : subtitle}
          group={isGroup}
          src={peer?.avatarUrl}
        />
        <div>
          <strong>{title}</strong>
          <span>{subtitle}</span>
        </div>
        <div className="chat-actions">
          <button
            className="icon-button"
            type="button"
            title={callTitle ?? 'Voice call'}
            disabled={callDisabled}
            onClick={() => void startCall(chat.id, 'AUDIO')}
          >
            <Phone size={18} />
          </button>
          <button
            className="icon-button"
            type="button"
            title={callTitle ?? 'Video call'}
            disabled={callDisabled}
            onClick={() => void startCall(chat.id, 'VIDEO')}
          >
            <Video size={18} />
          </button>
          <button className="icon-button" type="button" title="Chat details" onClick={onOpenDetails}>
            <Info size={18} />
          </button>
        </div>
      </header>

      <div className="message-list" ref={listRef}>
        {messages.length >= 50 && (
          <button className="load-older" type="button" onClick={onLoadOlder}>
            Load earlier messages
          </button>
        )}
        {messages.map((message) => {
          const currentDay = dayLabel(message.createdAt);
          const showDay = currentDay !== previousDay;
          previousDay = currentDay;
          return (
            <Fragment key={message.id}>
              {showDay && <div className="date-chip">{currentDay}</div>}
              <MessageBubble
                message={message}
                own={message.senderId === currentUserId}
                showReceipts={settings.readReceipts}
                onReply={setReplyTo}
              />
            </Fragment>
          );
        })}
      </div>

      <Composer
        chatId={chat.id}
        blocked={blocked}
        enterToSend={settings.enterToSend}
        replyTo={replyTo}
        onClearReply={() => setReplyTo(null)}
        onSent={onSent}
      />
    </section>
  );
}
