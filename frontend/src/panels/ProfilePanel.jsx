import { Phone } from 'lucide-react';
import { PROFILE_ABOUT } from '../constants';
import { Avatar } from '../components/Avatar';

export function ProfilePanel({ form, phone, verified, notice, onChange, onSubmit }) {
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

