import {
  RTCPeerConnection as NativeRTCPeerConnection,
  mediaDevices,
  registerGlobals,
} from 'react-native-webrtc';
import type { WebRtcAdapter } from '@chitchat/call-sdk';

/**
 * Installs WebRTC's types on the global object.
 *
 * `@chitchat/call-sdk` is written against the standard API, so the RN
 * implementations of RTCPeerConnection, MediaStream and friends have to be
 * globally visible before any of it runs.
 */
registerGlobals();

/**
 * react-native-webrtc mirrors the browser API closely but its TypeScript types
 * are declared separately from lib.dom, so the shapes are structurally
 * compatible without being nominally identical.
 */
export const nativeWebRtcAdapter: WebRtcAdapter = {
  // Aliased on import so this cast targets the DOM type the SDK expects,
  // not the react-native-webrtc class of the same name.
  createPeerConnection: (configuration) =>
    new NativeRTCPeerConnection(configuration as object) as unknown as RTCPeerConnection,

  getUserMedia: (constraints) =>
    mediaDevices.getUserMedia(constraints as never) as unknown as Promise<MediaStream>,

  // Screen capture on mobile needs a foreground service on Android and a
  // Broadcast Upload Extension on iOS; not wired up yet.
  setSpeakerphone: undefined,
};

/**
 * Switches the camera between front and back.
 *
 * Uses the track's own `_switchCamera` helper, which flips the source without
 * renegotiating, so the far side sees no interruption.
 */
export function switchCamera(stream: MediaStream | null): void {
  const track = stream?.getVideoTracks()[0] as
    | (MediaStreamTrack & { _switchCamera?: () => void })
    | undefined;
  track?._switchCamera?.();
}
