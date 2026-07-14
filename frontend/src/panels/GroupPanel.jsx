import { Check, Search, UserPlus, X } from 'lucide-react';
import { Avatar } from '../components/Avatar';

export function GroupPanel({ form, users, query, presenceByUser, error, busy, onChange, onQueryChange, onToggleMember, onSubmit, onCancel }) {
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
        <input value={query} onChange={(e) => onQueryChange(e.target.value)} placeholder="Search saved contacts" />
      </label>

      <section className="member-list">
        <h2>Saved contacts</h2>
        {users.length === 0 && <p className="empty-copy">Save contacts before creating a group</p>}
        {users.length > 0 && visibleUsers.length === 0 && <p className="empty-copy">No matching saved contacts</p>}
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

