import { Platform } from 'react-native';
import { trimTrailingSlash, webSocketUrlFrom } from '@chitchat/api-client';

/**
 * The Android emulator reaches the host machine through 10.0.2.2; the iOS
 * simulator shares the host's localhost. On a physical device neither works, so
 * `EXPO_PUBLIC_API_BASE_URL` must point at the machine's LAN address.
 */
const emulatorHost = Platform.OS === 'android' ? '10.0.2.2' : 'localhost';

export const API_BASE_URL = trimTrailingSlash(
  process.env.EXPO_PUBLIC_API_BASE_URL || `http://${emulatorHost}:8080`,
);

export const WS_URL = trimTrailingSlash(
  process.env.EXPO_PUBLIC_WS_URL || webSocketUrlFrom(API_BASE_URL),
);

export const STORAGE_KEYS = {
  session: 'chit-chat:session',
  settings: 'chit-chat:settings',
} as const;

export const PROFILE_ABOUT = 'Hey there! I am using Chit Chat.';
