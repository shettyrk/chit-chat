import { useMemo, useState } from 'react';
import { Ban, ChevronRight, Crown, Flag, LogOut, MessageCircle, Trash2, UserMinus, UserPlus } from 'lucide-react';
import { Avatar } from '../components/Avatar';

export function ChatInfoPanel({
  chat,
  currentUserId,
  users,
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
  onReport
}) {
  const [error, setError] = useState('');
  const userById = useMemo(() => new Map(users.map((user) => [user.id, user])), [users]);

  const run = async (action) => {
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err?.response?.data?.message || 'Action could not be completed.');
    }
  };

  if (!chat) {
    return (
      <div className="settings-panel">
        <button className="sidebar-action" type="button" onClick={onBack}>
          <span><MessageCircle size={17} /> Back to chats</span>
          <ChevronRight size={17} />
        </button>
        <p className="empty-copy">Select a chat to view details.</p>
      </div>
    );
  }

  const memberIds = [...new Set(chat.memberIds || [])];
  const adminIds = chat.adminIds || [];
  const currentUserIsAdmin = chat.type === 'GROUP'
    && (adminIds.length ? adminIds.includes(currentUserId) : memberIds.includes(currentUserId));
  const effectiveAdminIds = adminIds.length ? adminIds : currentUserIsAdmin ? [currentUserId] : [];

  if (chat.type === 'PRIVATE') {
    const otherUserId = memberIds.find((id) => id !== currentUserId);
    const otherUser = userById.get(otherUserId);
    const blocked = blockedUserIds.includes(otherUserId);
    return (
      <div className="settings-panel chat-info-panel">
        <button className="sidebar-action" type="button" onClick={onBack}>
          <span><MessageCircle size={17} /> Back to chats</span>
          <ChevronRight size={17} />
        </button>
        <div className="panel-heading">
          <h2>Contact details</h2>
          <p>{otherUser ? 'Saved contact profile' : 'Profile hidden until this number is saved'}</p>
        </div>
        <section className="info-card">
          <Avatar label={otherUser?.name || 'Private chat'} src={otherUser?.avatarUrl} size="large" />
          <div>
            <strong>{otherUser?.name || 'Unsaved contact'}</strong>
            <span>{otherUser?.phone || 'Phone number not visible'}</span>
            <small>{otherUser?.about || 'Save this number to view profile details.'}</small>
          </div>
        </section>
        {otherUserId && (
          <section className="settings-group">
            <h3>Safety</h3>
            <button className="settings-link" type="button" onClick={() => run(() => blocked ? onUnblock(otherUserId) : onBlock(otherUserId))}>
              <Ban size={18} />
              <span>
                <strong>{blocked ? 'Unblock contact' : 'Block contact'}</strong>
                <small>{blocked ? 'Allow messages in this private chat' : 'Stop private messages with this contact'}</small>
              </span>
              <ChevronRight size={17} />
            </button>
            <button className="settings-link" type="button" onClick={() => run(() => onReport(otherUserId))}>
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

  const availableContacts = users.filter((user) => !memberIds.includes(user.id));
  return (
    <div className="settings-panel chat-info-panel">
      <button className="sidebar-action" type="button" onClick={onBack}>
        <span><MessageCircle size={17} /> Back to chats</span>
        <ChevronRight size={17} />
      </button>
      <div className="panel-heading">
        <h2>{chat.name || 'Group chat'}</h2>
        <p>{memberIds.length} members - {effectiveAdminIds.length} admin{effectiveAdminIds.length === 1 ? '' : 's'}</p>
      </div>
      <section className="info-card">
        <Avatar label={chat.name || 'Group chat'} group size="large" />
        <div>
          <strong>{chat.name || 'Group chat'}</strong>
          <span>{currentUserIsAdmin ? 'You are an admin' : 'You are a member'}</span>
          <small>Only admins can add people or manage roles.</small>
        </div>
      </section>
      <section className="member-list">
        <h2>Members</h2>
        {memberIds.map((memberId) => {
          const member = userById.get(memberId);
          const isSelf = memberId === currentUserId;
          const isAdmin = effectiveAdminIds.includes(memberId);
          const name = isSelf ? 'You' : member?.name || `Member #${memberId}`;
          return (
            <div key={memberId} className="member-option member-row">
              <Avatar label={name} status={!isSelf && member ? presenceByUser[memberId] || 'OFFLINE' : null} src={member?.avatarUrl} size="small" />
              <span>
                <strong>{name}</strong>
                <small>{isSelf ? 'Current account' : member ? member.phone : 'Profile hidden until saved as contact'}</small>
              </span>
              <div className="member-actions">
                {isAdmin && <span className="role-badge"><Crown size={13} /> Admin</span>}
                {currentUserIsAdmin && !isSelf && (
                  <>
                    <button className="icon-button mini" type="button" title={isAdmin ? 'Remove admin' : 'Make admin'} onClick={() => run(() => isAdmin ? onDemote(memberId) : onPromote(memberId))}>
                      {isAdmin ? <UserMinus size={15} /> : <Crown size={15} />}
                    </button>
                    <button className="icon-button mini danger" type="button" title="Remove member" onClick={() => run(() => onRemove(memberId))}>
                      <Trash2 size={15} />
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </section>
      {currentUserIsAdmin && (
        <section className="member-list">
          <h2>Add saved contacts</h2>
          {availableContacts.length === 0 && <p className="empty-copy">No saved contacts available to add</p>}
          {availableContacts.map((user) => (
            <button key={user.id} className="member-option" type="button" onClick={() => run(() => onAddMember(user.id))}>
              <Avatar label={user.name} status={presenceByUser[user.id] || 'OFFLINE'} src={user.avatarUrl} size="small" />
              <span>
                <strong>{user.name}</strong>
                <small>{user.phone}</small>
              </span>
              <i><UserPlus size={15} /></i>
            </button>
          ))}
        </section>
      )}
      {(notice || error) && <p className={error ? 'error' : 'settings-note'}>{error || notice}</p>}
      <button className="danger-button ghost" type="button" onClick={() => run(() => onRemove(currentUserId))}>
        <LogOut size={17} /> Leave group
      </button>
    </div>
  );
}

