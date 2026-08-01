import { useState } from 'react';
import {
  Ban,
  ChevronRight,
  Crown,
  Flag,
  LogOut,
  MessageCircle,
  Trash2,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import type { Chat, PresenceStatus, User, UserId } from '@chitchat/shared-types';

import { Avatar } from '../../components/Avatar';

interface ChatInfoPanelProps {
  chat: Chat | null;
  currentUserId: UserId;
  users: User[];
  usersById: Map<UserId, User>;
  presenceByUser: Record<UserId, PresenceStatus>;
  blockedUserIds: UserId[];
  notice: string;
  onBack: () => void;
  onAddMember: (userId: UserId) => Promise<void>;
  onPromote: (userId: UserId) => Promise<void>;
  onDemote: (userId: UserId) => Promise<void>;
  onRemove: (userId: UserId) => Promise<void>;
  onBlock: (userId: UserId) => Promise<void>;
  onUnblock: (userId: UserId) => Promise<void>;
  onReport: (userId: UserId) => Promise<void>;
}

export function ChatInfoPanel({
  chat,
  currentUserId,
  users,
  usersById,
  presenceByUser,
  blockedUserIds,
  notice,
  onBack,
  onAddMember,
  onPromote,
  onDemote,
  onRemove,
  onBlock,
  onUnblock,
  onReport,
}: ChatInfoPanelProps) {
  const [error, setError] = useState('');

  const run = async (action: () => Promise<void>) => {
    setError('');
    try {
      await action();
    } catch (actionError) {
      setError(
        actionError instanceof Error ? actionError.message : 'Action could not be completed.',
      );
    }
  };

  const backButton = (
    <button className="sidebar-action" type="button" onClick={onBack}>
      <span>
        <MessageCircle size={17} /> Back to chats
      </span>
      <ChevronRight size={17} />
    </button>
  );

  if (!chat) {
    return (
      <div className="settings-panel">
        {backButton}
        <p className="empty-copy">Select a chat to view details.</p>
      </div>
    );
  }

  const memberIds = [...new Set(chat.memberIds)];

  if (chat.type === 'PRIVATE') {
    const peerId = memberIds.find((id) => id !== currentUserId);
    const peer = peerId === undefined ? undefined : usersById.get(peerId);
    const blocked = peerId !== undefined && blockedUserIds.includes(peerId);

    return (
      <div className="settings-panel chat-info-panel">
        {backButton}
        <div className="panel-heading">
          <h2>Contact details</h2>
          <p>{peer ? 'Saved contact profile' : 'Profile hidden until this number is saved'}</p>
        </div>

        <section className="info-card">
          <Avatar label={peer?.name ?? 'Private chat'} src={peer?.avatarUrl} size="large" />
          <div>
            <strong>{peer?.name ?? 'Unsaved contact'}</strong>
            <span>{peer?.phone ?? 'Phone number not visible'}</span>
            <small>{peer?.about ?? 'Save this number to view profile details.'}</small>
          </div>
        </section>

        {peerId !== undefined && (
          <section className="settings-group">
            <h3>Safety</h3>
            <button
              className="settings-link"
              type="button"
              onClick={() => void run(() => (blocked ? onUnblock(peerId) : onBlock(peerId)))}
            >
              <Ban size={18} />
              <span>
                <strong>{blocked ? 'Unblock contact' : 'Block contact'}</strong>
                <small>
                  {blocked
                    ? 'Allow messages and calls again'
                    : 'Stop messages and calls from this contact'}
                </small>
              </span>
              <ChevronRight size={17} />
            </button>
            <button
              className="settings-link"
              type="button"
              onClick={() => void run(() => onReport(peerId))}
            >
              <Flag size={18} />
              <span>
                <strong>Report contact</strong>
                <small>Send a safety report for review</small>
              </span>
              <ChevronRight size={17} />
            </button>
          </section>
        )}

        {(notice || error) && <p className={error ? 'error' : 'settings-note'}>{error || notice}</p>}
      </div>
    );
  }

  const adminIds = chat.adminIds;
  // Groups created before admins were tracked have none; treat members as admins.
  const isAdmin = adminIds.length ? adminIds.includes(currentUserId) : memberIds.includes(currentUserId);
  const effectiveAdminIds = adminIds.length ? adminIds : isAdmin ? [currentUserId] : [];
  const addable = users.filter((user) => !memberIds.includes(user.id));

  return (
    <div className="settings-panel chat-info-panel">
      {backButton}
      <div className="panel-heading">
        <h2>{chat.name ?? 'Group chat'}</h2>
        <p>
          {memberIds.length} members · {effectiveAdminIds.length} admin
          {effectiveAdminIds.length === 1 ? '' : 's'}
        </p>
      </div>

      <section className="info-card">
        <Avatar label={chat.name ?? 'Group chat'} group size="large" />
        <div>
          <strong>{chat.name ?? 'Group chat'}</strong>
          <span>{isAdmin ? 'You are an admin' : 'You are a member'}</span>
          <small>Only admins can add people or manage roles.</small>
        </div>
      </section>

      <section className="member-list">
        <h2>Members</h2>
        {memberIds.map((memberId) => {
          const member = usersById.get(memberId);
          const isSelf = memberId === currentUserId;
          const memberIsAdmin = effectiveAdminIds.includes(memberId);
          const name = isSelf ? 'You' : (member?.name ?? `Member #${memberId}`);

          return (
            <div key={memberId} className="member-option member-row">
              <Avatar
                label={name}
                status={!isSelf && member ? (presenceByUser[memberId] ?? 'OFFLINE') : null}
                src={member?.avatarUrl}
                size="small"
              />
              <span>
                <strong>{name}</strong>
                <small>
                  {isSelf
                    ? 'Current account'
                    : (member?.phone ?? 'Profile hidden until saved as contact')}
                </small>
              </span>
              <div className="member-actions">
                {memberIsAdmin && (
                  <span className="role-badge">
                    <Crown size={13} /> Admin
                  </span>
                )}
                {isAdmin && !isSelf && (
                  <>
                    <button
                      className="icon-button mini"
                      type="button"
                      title={memberIsAdmin ? 'Remove admin' : 'Make admin'}
                      onClick={() =>
                        void run(() => (memberIsAdmin ? onDemote(memberId) : onPromote(memberId)))
                      }
                    >
                      {memberIsAdmin ? <UserMinus size={15} /> : <Crown size={15} />}
                    </button>
                    <button
                      className="icon-button mini danger"
                      type="button"
                      title="Remove member"
                      onClick={() => void run(() => onRemove(memberId))}
                    >
                      <Trash2 size={15} />
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </section>

      {isAdmin && (
        <section className="member-list">
          <h2>Add saved contacts</h2>
          {addable.length === 0 && <p className="empty-copy">No saved contacts available to add</p>}
          {addable.map((user) => (
            <button
              key={user.id}
              className="member-option"
              type="button"
              onClick={() => void run(() => onAddMember(user.id))}
            >
              <Avatar
                label={user.name}
                status={presenceByUser[user.id] ?? 'OFFLINE'}
                src={user.avatarUrl}
                size="small"
              />
              <span>
                <strong>{user.name}</strong>
                <small>{user.phone}</small>
              </span>
              <i>
                <UserPlus size={15} />
              </i>
            </button>
          ))}
        </section>
      )}

      {(notice || error) && <p className={error ? 'error' : 'settings-note'}>{error || notice}</p>}

      <button
        className="danger-button ghost"
        type="button"
        onClick={() => void run(() => onRemove(currentUserId))}
      >
        <LogOut size={17} /> Leave group
      </button>
    </div>
  );
}
