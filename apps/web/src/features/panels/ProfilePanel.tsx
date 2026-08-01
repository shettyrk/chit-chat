import { Phone } from 'lucide-react';

import { Avatar } from '../../components/Avatar';
import { PROFILE_ABOUT } from '../../config';

export interface ProfileForm {
  name: string;
  about: string;
  avatarUrl: string;
}

interface ProfilePanelProps {
  form: ProfileForm;
  phone: string;
  verified: boolean;
  notice: string;
  onChange: (update: (current: ProfileForm) => ProfileForm) => void;
  onSubmit: (event: React.FormEvent) => void;
}

export function ProfilePanel({
  form,
  phone,
  verified,
  notice,
  onChange,
  onSubmit,
}: ProfilePanelProps) {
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
        <input
          value={form.avatarUrl}
          placeholder="https://example.com/photo.jpg"
          onChange={(event) =>
            onChange((current) => ({ ...current, avatarUrl: event.target.value }))
          }
        />
      </label>

      <label className="field">
        <span>Display name</span>
        <input
          value={form.name}
          placeholder="Your name"
          onChange={(event) => onChange((current) => ({ ...current, name: event.target.value }))}
        />
      </label>

      <label className="field">
        <span>About</span>
        <textarea
          value={form.about}
          rows={3}
          onChange={(event) => onChange((current) => ({ ...current, about: event.target.value }))}
        />
      </label>

      <div className="profile-meta">
        <Phone size={17} />
        <div>
          <strong>{phone}</strong>
          <span>{verified ? 'Phone verified' : 'Phone not verified'}</span>
        </div>
      </div>

      {notice && <p className="settings-note">{notice}</p>}
      <button className="primary" type="submit">
        Save profile
      </button>
    </form>
  );
}
