export type Visibility = 'everyone' | 'contacts' | 'nobody';

export interface UiSettings {
  theme: 'light' | 'dark';
  wallpaper: 'doodle' | 'mint' | 'plain';
  fontSize: 'compact' | 'normal' | 'large';
  enterToSend: boolean;
  lastSeen: Visibility;
  profilePhoto: Visibility;
  aboutVisibility: Visibility;
  readReceipts: boolean;
  groupInvites: Visibility;
  appLock: boolean;
  messageNotifications: boolean;
  groupNotifications: boolean;
  sound: boolean;
  desktopNotifications: boolean;
  /** Route call audio to the loudspeaker rather than the default device. */
  speakerphone: boolean;
}

export const DEFAULT_SETTINGS: UiSettings = {
  theme: 'light',
  wallpaper: 'doodle',
  fontSize: 'normal',
  enterToSend: true,
  lastSeen: 'contacts',
  profilePhoto: 'everyone',
  aboutVisibility: 'contacts',
  readReceipts: true,
  groupInvites: 'contacts',
  appLock: false,
  messageNotifications: true,
  groupNotifications: true,
  sound: true,
  desktopNotifications: false,
  speakerphone: false,
};
