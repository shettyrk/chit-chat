import {
  Bell,
  Camera,
  CheckCheck,
  ChevronRight,
  Image as ImageIcon,
  Lock,
  LogOut,
  MessageCircle,
  Moon,
  Send,
  Shield,
  Sun,
  Trash2,
  User as UserIcon,
  Users,
  Volume2,
  type LucideIcon,
} from 'lucide-react';

import type { UiSettings, Visibility } from '../../lib/settings';

interface SettingsPanelProps {
  settings: UiSettings;
  onSettingChange: <K extends keyof UiSettings>(key: K, value: UiSettings[K]) => void;
  onDesktopNotificationsChange: (enabled: boolean) => void;
  onOpenProfile: () => void;
  onLogout: () => void;
  onDeleteAccount: () => void;
}

const VISIBILITY_OPTIONS: Array<[Visibility, string]> = [
  ['everyone', 'Everyone'],
  ['contacts', 'My contacts'],
  ['nobody', 'Nobody'],
];

export function SettingsPanel({
  settings,
  onSettingChange,
  onDesktopNotificationsChange,
  onOpenProfile,
  onLogout,
  onDeleteAccount,
}: SettingsPanelProps) {
  return (
    <div className="settings-panel">
      <div className="panel-heading">
        <h2>Settings</h2>
        <p>Account, privacy, chats, calls, and notifications.</p>
      </div>

      <section className="settings-group">
        <button className="settings-link" type="button" onClick={onOpenProfile}>
          <UserIcon size={18} />
          <span>
            <strong>Account</strong>
            <small>Profile photo, name, phone</small>
          </span>
          <ChevronRight size={17} />
        </button>
      </section>

      <section className="settings-group">
        <h3>Privacy</h3>
        <SelectRow
          icon={Shield}
          title="Last seen and online"
          value={settings.lastSeen}
          options={VISIBILITY_OPTIONS}
          onChange={(value) => onSettingChange('lastSeen', value)}
        />
        <SelectRow
          icon={Camera}
          title="Profile photo"
          value={settings.profilePhoto}
          options={VISIBILITY_OPTIONS}
          onChange={(value) => onSettingChange('profilePhoto', value)}
        />
        <SelectRow
          icon={UserIcon}
          title="About"
          value={settings.aboutVisibility}
          options={VISIBILITY_OPTIONS}
          onChange={(value) => onSettingChange('aboutVisibility', value)}
        />
        <ToggleRow
          icon={CheckCheck}
          title="Read receipts"
          detail="Show blue ticks when messages are read"
          checked={settings.readReceipts}
          onChange={(checked) => onSettingChange('readReceipts', checked)}
        />
        <SelectRow
          icon={Users}
          title="Group invites"
          value={settings.groupInvites}
          options={VISIBILITY_OPTIONS}
          onChange={(value) => onSettingChange('groupInvites', value)}
        />
        <ToggleRow
          icon={Lock}
          title="App lock"
          detail="Require device lock before opening chats"
          checked={settings.appLock}
          onChange={(checked) => onSettingChange('appLock', checked)}
        />
      </section>

      <section className="settings-group">
        <h3>Chats</h3>
        <div className="theme-switcher">
          <button
            className={settings.theme === 'light' ? 'active' : ''}
            type="button"
            onClick={() => onSettingChange('theme', 'light')}
          >
            <Sun size={16} /> Light
          </button>
          <button
            className={settings.theme === 'dark' ? 'active' : ''}
            type="button"
            onClick={() => onSettingChange('theme', 'dark')}
          >
            <Moon size={16} /> Dark
          </button>
        </div>
        <SelectRow
          icon={ImageIcon}
          title="Chat wallpaper"
          value={settings.wallpaper}
          options={[
            ['doodle', 'Doodle'],
            ['mint', 'Mint'],
            ['plain', 'Plain'],
          ]}
          onChange={(value) => onSettingChange('wallpaper', value)}
        />
        <SelectRow
          icon={MessageCircle}
          title="Font size"
          value={settings.fontSize}
          options={[
            ['compact', 'Compact'],
            ['normal', 'Normal'],
            ['large', 'Large'],
          ]}
          onChange={(value) => onSettingChange('fontSize', value)}
        />
        <ToggleRow
          icon={Send}
          title="Enter to send"
          detail="Use Shift + Enter for a new line"
          checked={settings.enterToSend}
          onChange={(checked) => onSettingChange('enterToSend', checked)}
        />
      </section>

      <section className="settings-group">
        <h3>Notifications</h3>
        <ToggleRow
          icon={Bell}
          title="Message notifications"
          detail="Notify for private chats"
          checked={settings.messageNotifications}
          onChange={(checked) => onSettingChange('messageNotifications', checked)}
        />
        <ToggleRow
          icon={Users}
          title="Group notifications"
          detail="Notify for group messages"
          checked={settings.groupNotifications}
          onChange={(checked) => onSettingChange('groupNotifications', checked)}
        />
        <ToggleRow
          icon={Volume2}
          title="Ringtone and sounds"
          detail="Play a sound for incoming calls and messages"
          checked={settings.sound}
          onChange={(checked) => onSettingChange('sound', checked)}
        />
        <ToggleRow
          icon={Bell}
          title="Desktop notifications"
          detail="Ask this browser for notification permission"
          checked={settings.desktopNotifications}
          onChange={onDesktopNotificationsChange}
        />
      </section>

      <button className="danger-button" type="button" onClick={onLogout}>
        <LogOut size={17} /> Logout
      </button>
      <button className="danger-button ghost" type="button" onClick={onDeleteAccount}>
        <Trash2 size={17} /> Delete account
      </button>
    </div>
  );
}

interface ToggleRowProps {
  icon: LucideIcon;
  title: string;
  detail?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function ToggleRow({ icon: Icon, title, detail, checked, onChange }: ToggleRowProps) {
  return (
    <button
      className="toggle-row"
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
    >
      <Icon size={18} />
      <span>
        <strong>{title}</strong>
        {detail && <small>{detail}</small>}
      </span>
      <i className={`switch ${checked ? 'on' : ''}`} />
    </button>
  );
}

interface SelectRowProps<T extends string> {
  icon: LucideIcon;
  title: string;
  value: T;
  options: Array<[T, string]>;
  onChange: (value: T) => void;
}

function SelectRow<T extends string>({
  icon: Icon,
  title,
  value,
  options,
  onChange,
}: SelectRowProps<T>) {
  return (
    <label className="select-row">
      <Icon size={18} />
      <span>{title}</span>
      <select value={value} onChange={(event) => onChange(event.target.value as T)}>
        {options.map(([optionValue, label]) => (
          <option key={optionValue} value={optionValue}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
