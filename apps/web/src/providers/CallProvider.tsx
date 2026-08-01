import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  CallController,
  IDLE_CALL_STATE,
  type CallControllerState,
} from '@chitchat/call-sdk';
import type { CallMedia, ChatId } from '@chitchat/shared-types';

import { browserWebRtcAdapter, isMediaCaptureAvailable } from '../features/calls/webrtcAdapter';
import { useAuthenticatedSession } from './SessionProvider';
import { useRealtime } from './RealtimeProvider';

interface CallContextValue extends CallControllerState {
  /** False when the page is not a secure context, where getUserMedia is blocked. */
  canCall: boolean;
  startCall: (chatId: ChatId, media: CallMedia) => Promise<void>;
  acceptCall: () => Promise<void>;
  declineCall: () => Promise<void>;
  hangUp: () => Promise<void>;
  toggleMic: () => void;
  toggleCamera: () => void;
  toggleScreenShare: () => Promise<void>;
  dismissError: () => void;
}

const CallContext = createContext<CallContextValue | null>(null);

/**
 * React binding for {@link CallController}.
 *
 * The state machine and media handling live in `@chitchat/call-sdk` and are
 * shared with the mobile app; this only mirrors state into React and wires the
 * signaling subscription.
 */
export function CallProvider({ children }: { children: ReactNode }) {
  const { api, session } = useAuthenticatedSession();
  const { client } = useRealtime();
  const [state, setState] = useState<CallControllerState>(IDLE_CALL_STATE);
  const canCall = useMemo(() => isMediaCaptureAvailable(), []);

  const controller = useMemo(
    () =>
      new CallController({
        adapter: browserWebRtcAdapter,
        api,
        localUserId: session.user.id,
        onStateChange: setState,
      }),
    [api, session.user.id],
  );

  // Releases the camera and microphone when the tree unmounts.
  useEffect(() => () => controller.dispose(), [controller]);

  useEffect(
    () => client.onCallSignal(session.user.id, (envelope) => controller.handleEnvelope(envelope)),
    [client, controller, session.user.id],
  );

  const value = useMemo<CallContextValue>(
    () => ({
      ...state,
      canCall,
      startCall: async (chatId, media) => {
        if (!canCall) {
          // Surface the real reason rather than failing silently at getUserMedia.
          setState((current) => ({
            ...current,
            error: 'Calling needs a secure context. Open the app over HTTPS or on localhost.',
          }));
          return;
        }
        await controller.start(chatId, media);
      },
      acceptCall: () => controller.accept(),
      declineCall: () => controller.decline(),
      hangUp: () => controller.hangUp(),
      toggleMic: () => controller.toggleMicrophone(),
      toggleCamera: () => controller.toggleCamera(),
      toggleScreenShare: () => controller.toggleScreenShare(),
      dismissError: () => controller.dismissError(),
    }),
    [state, canCall, controller],
  );

  return <CallContext.Provider value={value}>{children}</CallContext.Provider>;
}

export function useCall(): CallContextValue {
  const context = useContext(CallContext);
  if (!context) throw new Error('useCall must be used inside a CallProvider');
  return context;
}
