/**
 * The small surface of WebRTC this SDK needs.
 *
 * The browser and `react-native-webrtc` implement the same API but expose it
 * through different globals, so the platform supplies an adapter rather than
 * this package reaching for `window`.
 */
export interface WebRtcAdapter {
  createPeerConnection(configuration: RTCConfiguration): RTCPeerConnection;
  getUserMedia(constraints: MediaStreamConstraints): Promise<MediaStream>;
  /** Screen sharing. Absent on React Native. */
  getDisplayMedia?(): Promise<MediaStream>;
  /** Routes audio to speaker vs earpiece. Mobile only. */
  setSpeakerphone?(enabled: boolean): void;
}

/** Media constraints for a call, derived from whether video is wanted. */
export function mediaConstraints(video: boolean): MediaStreamConstraints {
  return {
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    video: video
      ? {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30, max: 30 },
          facingMode: 'user',
        }
      : false,
  };
}
