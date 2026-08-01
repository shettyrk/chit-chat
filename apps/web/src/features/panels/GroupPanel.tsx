import { Check, Search, UserPlus, X } from 'lucide-react';
import type { PresenceStatus, User, UserId } from '@chitchat/shared-types';

import { Avatar } from '../../components/Avatar';

export interface GroupForm {
  name: string;
  memberIds: UserId[];
}

interface GroupPanelProps {
  form: GroupForm;
  users: User[];
  query: string;
  presenceByUser: Record<UserId, PresenceStatus>;
  error: string;
  busy: boolean;
  onChange: (update: (current: GroupForm) => GroupForm) => void;
  onQueryChange: (value: string) => void;
  onToggleMember: (userId: UserId) => void;
  onSubmit: (event: React.FormEvent) => void;
  onCancel: () => void;
}

export function GroupPanel({
  form,
  users,
  query,
  presenceByUser,
  error,
  busy,
  onChange,
  onQueryChange,
  onToggleMember,
  onSubmit,
  onCancel,
}: GroupPanelProps) {
  const searchText = query.trim().toLowerCase();
  const selected = users.filter((user) => form.memberIds.includes(user.id));
  const visible = users.filter((user) =>
    searchText
      ? `${user.name ?? ''} ${user.phone} ${presenceByUser[user.id] ?? ''}`
          .toLowerCase()
          .includes(searchText)
      : true,
  );

  return (
    <form className="group-panel" onSubmit={onSubmit}>
      <div className="panel-heading">
        <h2>New group</h2>
        <p>
          {selected.length} contact{selected.length === 1 ? '' : 's'} selected
        </p>
      </div>

      <label className="field">
        <span>Group name</span>
        <input
          value={form.name}
          placeholder="Group name"
          onChange={(event) =>
            onChange((current) => ({ ...current, name: event.target.value }))
          }
        />
      </label>

      <div className="selected-members">
        {selected.length === 0 ? (
          <p>No members selected</p>
        ) : (
          selected.map((user) => (
            <button
              key={user.id}
              className="selected-member"
              type="button"
              title={`Remove ${user.name ?? ''}`}
              onClick={() => onToggleMember(user.id)}
            >
              <Avatar label={user.name} src={user.avatarUrl} size="small" />
              <span>{user.name}</span>
              <X size={14} />
            </button>
          ))
        )}
      </div>

      <label className="search-box">
        <Search size={17} />
        <input
          value={query}
          placeholder="Search saved contacts"
          onChange={(event) => onQueryChange(event.target.value)}
        />
      </label>

      <section className="member-list">
        <h2>Saved contacts</h2>
        {users.length === 0 && <p className="empty-copy">Save contacts before creating a group</p>}
        {users.length > 0 && visible.length === 0 && (
          <p className="empty-copy">No matching saved contacts</p>
        )}
        {visible.map((user) => {
          const isSelected = form.memberIds.includes(user.id);
          return (
            <button
              key={user.id}
              className={`member-option ${isSelected ? 'selected' : ''}`}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onToggleMember(user.id)}
            >
              <Avatar
                label={user.name}
                status={presenceByUser[user.id] ?? 'OFFLINE'}
                src={user.avatarUrl}
                size="small"
              />
              <span>
                <strong>{user.name}</strong>
                <small>{presenceByUser[user.id] ?? 'OFFLINE'}</small>
              </span>
              <i>{isSelected ? <Check size={15} /> : <UserPlus size={15} />}</i>
            </button>
          );
        })}
      </section>

      {error && <p className="error">{error}</p>}

      <div className="group-actions">
        <button className="secondary" type="button" onClick={onCancel}>
          Cancel
        </button>
        <button className="primary" type="submit" disabled={busy || form.memberIds.length === 0}>
          {busy ? 'Creating…' : `Create group (${form.memberIds.length + 1})`}
        </button>
      </div>
    </form>
  );
}
