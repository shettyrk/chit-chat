import type { SignalPayload, SignalType, UserId } from '@chitchat/shared-types';
import type { WebRtcAdapter } from './adapter.js';

/**
 * SDP and ICE objects cross the wire as opaque JSON. WebRTC's own types have no
 * index signature, so converting in either direction needs an explicit hop
 * through `unknown`; these keep that noise in one place.
 */
function toPayload(value: RTCSessionDescriptionInit | RTCIceCandidateInit): SignalPayload {
  return value as unknown as SignalPayload;
}

function asDescription(payload: SignalPayload): RTCSessionDescriptionInit {
  return payload as unknown as RTCSessionDescriptionInit;
}

function asCandidate(payload: SignalPayload): RTCIceCandidateInit {
  return payload as unknown as RTCIceCandidateInit;
}

export interface PeerCallbacks {
  /** Send a signaling payload to this peer, via the server. */
  sendSignal(type: SignalType, payload: SignalPayload): void;
  onRemoteStream(stream: MediaStream): void;
  onConnectionStateChange(state: RTCPeerConnectionState): void;
  onError(error: Error): void;
}

/**
 * One leg of the mesh: the connection to a single remote participant.
 *
 * Implements "perfect negotiation" so both sides can renegotiate at any time —
 * needed when someone starts screen sharing or toggles their camera mid-call —
 * without the two offers colliding.
 *
 * Politeness is decided by comparing user ids, which is deterministic and
 * needs no extra round trip: the higher id is polite and yields on collision.
 *
 * @see https://w3c.github.io/webrtc-pc/#perfect-negotiation-example
 */
export class PeerConnection {
  readonly remoteUserId: UserId;

  private readonly pc: RTCPeerConnection;
  private readonly callbacks: PeerCallbacks;
  private readonly polite: boolean;

  private makingOffer = false;
  private ignoreOffer = false;
  private closed = false;

  /**
   * Candidates that arrived before the remote description was set. Adding one
   * in that state throws, and dropping them loses connectivity paths.
   */
  private pendingCandidates: RTCIceCandidateInit[] = [];

  constructor(
    adapter: WebRtcAdapter,
    configuration: RTCConfiguration,
    localUserId: UserId,
    remoteUserId: UserId,
    callbacks: PeerCallbacks,
  ) {
    this.remoteUserId = remoteUserId;
    this.callbacks = callbacks;
    this.polite = localUserId > remoteUserId;
    this.pc = adapter.createPeerConnection(configuration);

    this.pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.callbacks.sendSignal('ICE_CANDIDATE', toPayload(event.candidate.toJSON()));
      }
    };

    this.pc.ontrack = (event) => {
      const [stream] = event.streams;
      if (stream) this.callbacks.onRemoteStream(stream);
    };

    this.pc.onnegotiationneeded = () => {
      void this.negotiate();
    };

    this.pc.onconnectionstatechange = () => {
      this.callbacks.onConnectionStateChange(this.pc.connectionState);
    };

    this.pc.oniceconnectionstatechange = () => {
      // A failed ICE state can often be recovered by restarting gathering
      // rather than tearing the whole call down.
      if (this.pc.iceConnectionState === 'failed') {
        this.pc.restartIce();
      }
    };
  }

  get connectionState(): RTCPeerConnectionState {
    return this.pc.connectionState;
  }

  /** Publishes the local tracks. Triggers negotiation via `onnegotiationneeded`. */
  addLocalStream(stream: MediaStream): void {
    for (const track of stream.getTracks()) {
      this.pc.addTrack(track, stream);
    }
  }

  /** Swaps the outgoing video track in place — no renegotiation needed. */
  async replaceVideoTrack(track: MediaStreamTrack | null): Promise<void> {
    const sender = this.pc.getSenders().find((candidate) => candidate.track?.kind === 'video');
    if (sender) await sender.replaceTrack(track);
  }

  async handleSignal(type: SignalType, payload: SignalPayload): Promise<void> {
    if (this.closed) return;
    try {
      if (type === 'ICE_CANDIDATE') {
        await this.addIceCandidate(asCandidate(payload));
        return;
      }
      if (type === 'OFFER' || type === 'ANSWER') {
        await this.applyDescription(asDescription(payload));
      }
    } catch (error) {
      this.callbacks.onError(error instanceof Error ? error : new Error(String(error)));
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.pc.onicecandidate = null;
    this.pc.ontrack = null;
    this.pc.onnegotiationneeded = null;
    this.pc.onconnectionstatechange = null;
    this.pc.oniceconnectionstatechange = null;
    this.pc.close();
  }

  private async negotiate(): Promise<void> {
    if (this.closed) return;
    try {
      this.makingOffer = true;
      // Argument-less setLocalDescription lets the browser pick offer vs answer.
      await this.pc.setLocalDescription();
      const description = this.pc.localDescription;
      if (description) {
        this.callbacks.sendSignal('OFFER', toPayload(description.toJSON()));
      }
    } catch (error) {
      this.callbacks.onError(error instanceof Error ? error : new Error(String(error)));
    } finally {
      this.makingOffer = false;
    }
  }

  private async applyDescription(description: RTCSessionDescriptionInit): Promise<void> {
    const offerCollision =
      description.type === 'offer' && (this.makingOffer || this.pc.signalingState !== 'stable');

    // Only one side may back down, or both would and the call would stall.
    this.ignoreOffer = !this.polite && offerCollision;
    if (this.ignoreOffer) return;

    await this.pc.setRemoteDescription(description);
    await this.flushPendingCandidates();

    if (description.type === 'offer') {
      await this.pc.setLocalDescription();
      const answer = this.pc.localDescription;
      if (answer) {
        this.callbacks.sendSignal('ANSWER', toPayload(answer.toJSON()));
      }
    }
  }

  private async addIceCandidate(candidate: RTCIceCandidateInit): Promise<void> {
    if (!this.pc.remoteDescription) {
      this.pendingCandidates.push(candidate);
      return;
    }
    try {
      await this.pc.addIceCandidate(candidate);
    } catch (error) {
      // Expected when we deliberately ignored the offer this candidate belongs to.
      if (!this.ignoreOffer) throw error;
    }
  }

  private async flushPendingCandidates(): Promise<void> {
    const queued = this.pendingCandidates;
    this.pendingCandidates = [];
    for (const candidate of queued) {
      try {
        await this.pc.addIceCandidate(candidate);
      } catch {
        // A stale candidate is not worth failing the connection over.
      }
    }
  }
}
