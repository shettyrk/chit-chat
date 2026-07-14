import { Bell, Camera, CheckCheck, ChevronRight, Image, Lock, LogOut, MessageCircle, Moon, Send, Shield, Sun, Trash2, User, Users, Volume2 } from 'lucide-react';

export function SettingsPanel({ settings, onSettingChange, onDesktopNotificationsChange, onOpenProfile, onLogout, onDeleteAccount }) {
  return (
    <div className="settings-panel">
      <div className="panel-heading">
        <h2>Settings</h2>
        <p>Account, privacy, chats, and notifications.</p>
      </div>

      <section className="settings-group">
        <button className="settings-link" type="button" onClick={onOpenProfile}>
          <User size={18} />
          <span>
            <strong>Account</strong>
            <small>Profile photo, name, phone</small>
          </span>
          <ChevronRight size={17} />
        </button>
        <button className="settings-link" type="button">
          <Shield size={18} />
          <span>
            <strong>Linked devices</strong>
            <small>Desktop and mobile sessions</small>
          </span>
          <ChevronRight size={17} />
        </button>
      </section>

      <section className="settings-group">
        <h3>Privacy</h3>
        <SelectRow icon={Shield} title="Last seen and online" value={settings.lastSeen} onChange={(value) => onSettingChange('lastSeen', value)} options={[
          ['everyone', 'Everyone'],
          ['contacts', 'My contacts'],
          ['nobody', 'Nobody']
        ]} />
        <SelectRow icon={Camera} title="Profile photo" value={settings.profilePhoto} onChange={(value) => onSettingChange('profilePhoto', value)} options={[
          ['everyone', 'Everyone'],
          ['contacts', 'My contacts'],
          ['nobody', 'Nobody']
        ]} />
        <SelectRow icon={User} title="About" value={settings.aboutVisibility} onChange={(value) => onSettingChange('aboutVisibility', value)} options={[
          ['everyone', 'Everyone'],
          ['contacts', 'My contacts'],
          ['nobody', 'Nobody']
        ]} />
        <ToggleRow icon={CheckCheck} title="Read receipts" detail="Show blue ticks when messages are read" checked={settings.readReceipts} onChange={(checked) => onSettingChange('readReceipts', checked)} />
        <SelectRow icon={Users} title="Group invites" value={settings.groupInvites} onChange={(value) => onSettingChange('groupInvites', value)} options={[
          ['everyone', 'Everyone'],
          ['contacts', 'My contacts'],
          ['nobody', 'Nobody']
        ]} />
        <ToggleRow icon={Lock} title="App lock" detail="Require device lock before opening chats" checked={settings.appLock} onChange={(checked) => onSettingChange('appLock', checked)} />
      </section>

      <section className="settings-group">
        <h3>Chats</h3>
        <div className="theme-switcher">
          <button className={settings.theme === 'light' ? 'active' : ''} type="button" onClick={() => onSettingChange('theme', 'light')}><Sun size={16} /> Light</button>
          <button className={settings.theme === 'dark' ? 'active' : ''} type="button" onClick={() => onSettingChange('theme', 'dark')}><Moon size={16} /> Dark</button>
        </div>
        <SelectRow icon={Image} title="Chat wallpaper" value={settings.wallpaper} onChange={(value) => onSettingChange('wallpaper', value)} options={[
          ['doodle', 'Doodle'],
          ['mint', 'Mint'],
          ['plain', 'Plain']
        ]} />
        <SelectRow icon={MessageCircle} title="Font size" value={settings.fontSize} onChange={(value) => onSettingChange('fontSize', value)} options={[
          ['compact', 'Compact'],
          ['normal', 'Normal'],
          ['large', 'Large']
        ]} />
        <ToggleRow icon={Send} title="Enter to send" detail="Use Shift + Enter for a new line" checked={settings.enterToSend} onChange={(checked) => onSettingChange('enterToSend', checked)} />
      </section>

      <section className="settings-group">
        <h3>Notifications</h3>
        <ToggleRow icon={Bell} title="Message notifications" detail="Notify for private chats" checked={settings.messageNotifications} onChange={(checked) => onSettingChange('messageNotifications', checked)} />
        <ToggleRow icon={Users} title="Group notifications" detail="Notify for group messages" checked={settings.groupNotifications} onChange={(checked) => onSettingChange('groupNotifications', checked)} />
        <ToggleRow icon={Volume2} title="Sound" detail="Play a sound for new messages" checked={settings.sound} onChange={(checked) => onSettingChange('sound', checked)} />
        <ToggleRow icon={Bell} title="Desktop notifications" detail="Ask this browser for notification permission" checked={settings.desktopNotifications} onChange={onDesktopNotificationsChange} />
      </section>

      <button className="danger-button" type="button" onClick={onLogout}><LogOut size={17} /> Logout</button>
      <button className="danger-button ghost" type="button" onClick={onDeleteAccount}><Trash2 size={17} /> Delete account</button>
    </div>
  );
}

function ToggleRow({ icon: Icon, title, detail, checked, onChange }) {
  return (
    <button className="toggle-row" type="button" onClick={() => onChange(!checked)} role="switch" aria-checked={checked}>
      <Icon size={18} />
      <span>
        <strong>{title}</strong>
        {detail && <small>{detail}</small>}
      </span>
      <i className={`switch ${checked ? 'on' : ''}`} />
    </button>
  );
}

function SelectRow({ icon: Icon, title, value, options, onChange }) {
  return (
    <label className="select-row">
      <Icon size={18} />
      <span>{title}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map(([optionValue, label]) => <option key={optionValue} value={optionValue}>{label}</option>)}
      </select>
    </label>
  );
}

