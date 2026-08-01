import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Alert, PermissionsAndroid, Platform } from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import {
  CallController,
  IDLE_CALL_STATE,
  type CallControllerState,
} from '@chitchat/call-sdk';
import type { CallMedia, ChatId } from '@chitchat/shared-types';

import { nativeWebRtcAdapter, switchCamera } from '../features/calls/webrtcAdapter';
import { useAuthenticatedSession } from './SessionProvider';
import { useRealtime } from './RealtimeProvider';

interface CallContextValue extends CallControllerState {
  startCall: (chatId: ChatId, media: CallMedia) => Promise<void>;
  acceptCall: () => Promise<void>;
  declineCall: () => Promise<void>;
  hangUp: () => Promise<void>;
  toggleMic: () => void;
  toggleCamera: () => void;
  flipCamera: () => void;
  dismissError: () => void;
}

const CallContext = createContext<CallContextValue | null>(null);

/**
 * React binding for the shared {@link CallController}.
 *
 * Adds the mobile-only concerns: runtime permission prompts on Android and
 * keeping the screen awake while a call is up.
 */
export function CallProvider({ children }: { children: ReactNode }) {
  const { api, session } = useAuthenticatedSession();
  const { client } = useRealtime();
  const [state, setState] = useState<CallControllerState>(IDLE_CALL_STATE);

  const controller = useMemo(
    () =>
      new CallController({
        adapter: nativeWebRtcAdapter,
        api,
        localUserId: session.user.id,
        onStateChange: setState,
      }),
    [api, session.user.id],
  );

  useEffect(() => () => controller.dispose(), [controller]);

  useEffect(
    () => client.onCallSignal(session.user.id, (envelope) => controller.handleEnvelope(envelope)),
    [client, controller, session.user.id],
  );

  // A call should not be interrupted by the screen locking.
  const inCall = state.phase === 'active' || state.phase === 'connecting';
  useEffect(() => {
    if (!inCall) return undefined;
    void activateKeepAwakeAsync('call');
    // Wrapped because deactivateKeepAwake returns a promise, and an effect
    // cleanup must return void.
    return () => {
      void deactivateKeepAwake('call');
    };
  }, [inCall]);

  const value = useMemo<CallContextValue>(
    () => ({
      ...state,
      startCall: async (chatId, media) => {
        if (!(await ensureMediaPermissions(media))) return;
        await controller.start(chatId, media);
      },
      acceptCall: async () => {
        const media = state.call?.media ?? 'AUDIO';
        if (!(await ensureMediaPermissions(media))) {
          await controller.decline();
          return;
        }
        await controller.accept();
      },
      declineCall: () => controller.decline(),
      hangUp: () => controller.hangUp(),
      toggleMic: () => controller.toggleMicrophone(),
      toggleCamera: () => controller.toggleCamera(),
      flipCamera: () => switchCamera(state.localStream),
      dismissError: () => controller.dismissError(),
    }),
    [state, controller],
  );

  return <CallContext.Provider value={value}>{children}</CallContext.Provider>;
}

/**
 * Android requires runtime permission for the camera and microphone.
 *
 * Asking before `getUserMedia` gives a clear prompt instead of an opaque
 * failure once the call is already ringing. iOS prompts automatically via the
 * usage descriptions in app.json.
 */
async function ensureMediaPermissions(media: CallMedia): Promise<boolean> {
  if (Platform.OS !== 'android') return true;

  const required = [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO];
  if (media === 'VIDEO') required.push(PermissionsAndroid.PERMISSIONS.CAMERA);

  const results = await PermissionsAndroid.requestMultiple(required);
  const granted = required.every(
    (permission) => results[permission] === PermissionsAndroid.RESULTS.GRANTED,
  );

  if (!granted) {
    Alert.alert(
      'Permission needed',
      media === 'VIDEO'
        ? 'Camera and microphone access are required for video calls.'
        : 'Microphone access is required for voice calls.',
    );
  }
  return granted;
}

export function useCall(): CallContextValue {
  const context = useContext(CallContext);
  if (!context) throw new Error('useCall must be used inside a CallProvider');
  return context;
}
