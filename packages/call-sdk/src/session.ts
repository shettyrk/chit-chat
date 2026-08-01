import type {
  Call,
  CallEnvelope,
  CallId,
  IceServer,
  SignalPayload,
  SignalType,
  UserId,
} from '@chitchat/shared-types';

import { mediaConstraints, type WebRtcAdapter } from './adapter.js';
import { PeerConnection } from './peer.js';

export interface CallSessionTransport {
  /** POST /api/calls/{callId}/signal */
  sendSignal(callId: CallId, toUserId: UserId, type: SignalType, payload: SignalPayload): void;
}

export interface CallSessionEvents {
  onLocalStream?(stream: MediaStream | null): void;
  onRemoteStream?(userId: UserId, stream: MediaStream | null): void;
  onPeerStateChange?(userId: UserId, state: RTCPeerConnectionState): void;
  onError?(error: Error): void;
}

export interface CallSessionOptions {
  adapter: WebRtcAdapter;
  transport: CallSessionTransport;
  localUserId: UserId;
  call: Call;
  iceServers: IceServer[];
  events?: CallSessionEvents;
}

/**
 * A live call, as a full mesh of peer connections.
 *
 * Every participant connects directly to every other, so a call of N people
 * holds N-1 connections per device. That is fine at 2-4 and is why
 * call-service caps participants; past that an SFU is the right shape.
 *
 * The session owns local media and the peer connections. Call state itself
 * (who is ringing, who joined) belongs to the server and arrives as
 * {@link CallEnvelope}s, which are fed in through {@link handleEnvelope}.
 */
export class CallSession {
  readonly callId: CallId;

  private readonly adapter: WebRtcAdapter;
  private readonly transport: CallSessionTransport;
  private readonly localUserId: UserId;
  private readonly events: CallSessionEvents;
  private readonly configuration: RTCConfiguration;
  private readonly peers = new Map<UserId, PeerConnection>();

  private call: Call;
  private localStream: MediaStream | null = null;
  private cameraTrack: MediaStreamTrack | null = null;
  private screenStream: MediaStream | null = null;
  private closed = false;

  constructor(options: CallSessionOptions) {
    this.adapter = options.adapter;
    this.transport = options.transport;
    this.localUserId = options.localUserId;
    this.events = options.events ?? {};
    this.call = options.call;
    this.callId = options.call.id;
    this.configuration = {
      iceServers: options.iceServers.map((server) => ({
        urls: server.urls,
        ...(server.username ? { username: server.username } : {}),
        ...(server.credential ? { credential: server.credential } : {}),
      })),
      // Pool a few candidates up front to shave time off connecting.
      iceCandidatePoolSize: 4,
      bundlePolicy: 'max-bundle',
    };
  }

  get isVideoCall(): boolean {
    return this.call.media === 'VIDEO';
  }

  get stream(): MediaStream | null {
    return this.localStream;
  }

  /**
   * Acquires the microphone (and camera for a video call) and opens a
   * connection to each participant who has already joined.
   *
   * Throws if permission is denied, which the UI must surface — a call with no
   * media is worse than no call.
   */
  async start(): Promise<MediaStream> {
    const stream = await this.adapter.getUserMedia(mediaConstraints(this.isVideoCall));
    this.localStream = stream;
    this.cameraTrack = stream.getVideoTracks()[0] ?? null;
    this.events.onLocalStream?.(stream);

    for (const participant of this.call.participants) {
      if (participant.userId !== this.localUserId && participant.state === 'JOINED') {
        this.connectTo(participant.userId);
      }
    }
    return stream;
  }

  /** Feeds one server envelope into the session. */
  handleEnvelope(envelope: CallEnvelope): void {
    if (this.closed || envelope.callId !== this.callId) return;

    if (envelope.kind === 'SIGNAL') {
      if (envelope.fromUserId === null || envelope.signalType === null || envelope.payload === null) {
        return;
      }
      // A peer may signal before we saw them join, so create on demand.
      const peer = this.peers.get(envelope.fromUserId) ?? this.connectTo(envelope.fromUserId);
      void peer.handleSignal(envelope.signalType, envelope.payload);
      return;
    }

    if (envelope.call) {
      this.applyCallState(envelope.call);
    }
  }

  /** Reconciles the mesh with the server's participant list. */
  private applyCallState(call: Call): void {
    this.call = call;

    const joined = new Set(
      call.participants.filter((p) => p.state === 'JOINED').map((p) => p.userId),
    );

    for (const userId of joined) {
      if (userId !== this.localUserId && !this.peers.has(userId)) {
        this.connectTo(userId);
      }
    }
    for (const [userId, peer] of this.peers) {
      if (!joined.has(userId)) {
        peer.close();
        this.peers.delete(userId);
        this.events.onRemoteStream?.(userId, null);
      }
    }
  }

  /**
   * Opens a connection to one peer and publishes local media to it.
   *
   * Both sides add their tracks, so both fire `onnegotiationneeded` and both
   * produce an offer. That collision is expected and is precisely what the
   * perfect-negotiation logic in {@link PeerConnection} resolves, so there is
   * no need to elect an initiator here.
   */
  private connectTo(remoteUserId: UserId): PeerConnection {
    const existing = this.peers.get(remoteUserId);
    if (existing) return existing;

    const peer = new PeerConnection(
      this.adapter,
      this.configuration,
      this.localUserId,
      remoteUserId,
      {
        sendSignal: (type, payload) => {
          this.transport.sendSignal(this.callId, remoteUserId, type, payload);
        },
        onRemoteStream: (stream) => this.events.onRemoteStream?.(remoteUserId, stream),
        onConnectionStateChange: (state) => {
          this.events.onPeerStateChange?.(remoteUserId, state);
          if (state === 'failed' || state === 'closed') {
            this.events.onRemoteStream?.(remoteUserId, null);
          }
        },
        onError: (error) => this.events.onError?.(error),
      },
    );
    this.peers.set(remoteUserId, peer);

    if (this.localStream) {
      peer.addLocalStream(this.localStream);
    }
    return peer;
  }

  // -- controls ----------------------------------------------------------

  /** Returns the new muted state. */
  toggleMicrophone(): boolean {
    const track = this.localStream?.getAudioTracks()[0];
    if (!track) return true;
    track.enabled = !track.enabled;
    return !track.enabled;
  }

  /** Returns the new camera-off state. */
  toggleCamera(): boolean {
    const track = this.localStream?.getVideoTracks()[0];
    if (!track) return true;
    track.enabled = !track.enabled;
    return !track.enabled;
  }

  setSpeakerphone(enabled: boolean): void {
    this.adapter.setSpeakerphone?.(enabled);
  }

  /**
   * Replaces the outgoing camera feed with the screen.
   *
   * Uses `replaceTrack` rather than adding a track, so no renegotiation is
   * needed and the switch is seamless for the far side.
   */
  async startScreenShare(): Promise<void> {
    if (!this.adapter.getDisplayMedia) {
      throw new Error('Screen sharing is not supported on this platform');
    }
    const screen = await this.adapter.getDisplayMedia();
    const track = screen.getVideoTracks()[0];
    if (!track) throw new Error('No screen video track was produced');

    this.screenStream = screen;
    // The browser's own "stop sharing" button ends the track directly.
    track.onended = () => {
      void this.stopScreenShare();
    };
    await Promise.all([...this.peers.values()].map((peer) => peer.replaceVideoTrack(track)));
  }

  async stopScreenShare(): Promise<void> {
    if (!this.screenStream) return;
    for (const track of this.screenStream.getTracks()) track.stop();
    this.screenStream = null;
    await Promise.all([...this.peers.values()].map((peer) => peer.replaceVideoTrack(this.cameraTrack)));
  }

  get isScreenSharing(): boolean {
    return this.screenStream !== null;
  }

  /** Tears down every connection and releases the camera and microphone. */
  close(): void {
    if (this.closed) return;
    this.closed = true;

    for (const peer of this.peers.values()) peer.close();
    this.peers.clear();

    for (const track of this.screenStream?.getTracks() ?? []) track.stop();
    this.screenStream = null;

    // Without this the camera light stays on after the call.
    for (const track of this.localStream?.getTracks() ?? []) track.stop();
    this.localStream = null;
    this.cameraTrack = null;

    this.events.onLocalStream?.(null);
  }
}
