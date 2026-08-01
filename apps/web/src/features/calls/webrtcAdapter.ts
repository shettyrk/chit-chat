import type { WebRtcAdapter } from '@chitchat/call-sdk';

/** Browser implementation of the WebRTC surface the call SDK needs. */
export const browserWebRtcAdapter: WebRtcAdapter = {
  createPeerConnection: (configuration) => new RTCPeerConnection(configuration),

  getUserMedia: (constraints) => navigator.mediaDevices.getUserMedia(constraints),

  getDisplayMedia: () =>
    navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 15, max: 30 } },
      // Sharing a tab can include its audio; harmless when unavailable.
      audio: true,
    }),
};

/**
 * True when the page can use `getUserMedia` at all.
 *
 * Browsers only expose it on a secure context, so calling silently does not
 * work when the app is served over plain HTTP from a non-localhost host — a
 * common surprise when testing on a LAN IP.
 */
export function isMediaCaptureAvailable(): boolean {
  return Boolean(navigator.mediaDevices?.getUserMedia) && window.isSecureContext;
}
