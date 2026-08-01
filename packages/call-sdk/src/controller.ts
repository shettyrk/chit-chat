import {
  isCallOver,
  type Call,
  type CallEnvelope,
  type CallId,
  type CallMedia,
  type ChatId,
  type IceServersResponse,
  type SignalRequest,
  type UserId,
} from '@chitchat/shared-types';

import type { WebRtcAdapter } from './adapter.js';
import { CallSession } from './session.js';

/**
 * The slice of the REST API the controller needs.
 *
 * Declared structurally so `call-sdk` does not depend on `api-client`;
 * `ApiClient` satisfies it as-is.
 */
export interface CallApi {
  getIceServers(): Promise<IceServersResponse>;
  startCall(request: { chatId: ChatId; media: CallMedia }): Promise<Call>;
  acceptCall(callId: CallId): Promise<Call>;
  declineCall(callId: CallId): Promise<Call>;
  endCall(callId: CallId, reason?: string): Promise<Call>;
  sendSignal(callId: CallId, request: SignalRequest): Promise<void>;
}

export type CallPhase =
  | 'idle'
  | 'ringing-out'
  | 'ringing-in'
  | 'connecting'
  | 'active'
  | 'ended';

export interface CallControllerState {
  phase: CallPhase;
  call: Call | null;
  localStream: MediaStream | null;
  remoteStreams: Record<UserId, MediaStream>;
  micMuted: boolean;
  cameraOff: boolean;
  screenSharing: boolean;
  error: string | null;
}

export const IDLE_CALL_STATE: CallControllerState = {
  phase: 'idle',
  call: null,
  localStream: null,
  remoteStreams: {},
  micMuted: false,
  cameraOff: false,
  screenSharing: false,
  error: null,
};

export interface CallControllerOptions {
  adapter: WebRtcAdapter;
  api: CallApi;
  localUserId: UserId;
  onStateChange: (state: CallControllerState) => void;
  /** How long a terminal call stays on screen before the UI resets. */
  endedLingerMs?: number;
}

/**
 * Drives one call from invite to hang-up.
 *
 * All the orchestration — ringing, accepting, media setup, teardown — lives
 * here so the web and mobile apps only have to render the state and forward
 * button presses. They differ in their {@link WebRtcAdapter}, not their logic.
 */
export class CallController {
  private readonly options: CallControllerOptions;
  private state: CallControllerState = IDLE_CALL_STATE;
  private session: CallSession | null = null;
  /** Signals that land before the media session exists, e.g. an early candidate. */
  private queuedEnvelopes: CallEnvelope[] = [];
  private resetTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  constructor(options: CallControllerOptions) {
    this.options = options;
  }

  get currentState(): CallControllerState {
    return this.state;
  }

  // -- inbound ------------------------------------------------------------

  /** Feeds one server envelope in. Safe to call at any phase. */
  handleEnvelope(envelope: CallEnvelope): void {
    if (this.disposed) return;

    if (envelope.kind === 'SIGNAL') {
      if (this.session) this.session.handleEnvelope(envelope);
      else this.queuedEnvelopes.push(envelope);
      return;
    }

    const call = envelope.call;
    if (!call) return;

    if (envelope.kind === 'INCOMING_CALL') {
      // Busy: leave the live call alone and let the server time this one out.
      if (this.state.phase !== 'idle') return;
      this.patch({ phase: 'ringing-in', call });
      return;
    }

    // An envelope for a call we are not in.
    if (this.state.call && this.state.call.id !== call.id) return;

    if (isCallOver(call.status)) {
      this.finish(call);
      return;
    }

    this.patch({ call });
    this.session?.handleEnvelope(envelope);
  }

  // -- actions ------------------------------------------------------------

  async start(chatId: ChatId, media: CallMedia): Promise<void> {
    this.clearResetTimer();
    this.patch({ ...IDLE_CALL_STATE, phase: 'ringing-out' });
    try {
      const call = await this.options.api.startCall({ chatId, media });
      this.patch({ call });
      await this.openSession(call);
    } catch (error) {
      this.fail(error);
    }
  }

  async accept(): Promise<void> {
    const incoming = this.state.call;
    if (!incoming) return;
    this.patch({ phase: 'connecting' });
    try {
      const call = await this.options.api.acceptCall(incoming.id);
      this.patch({ call });
      await this.openSession(call);
    } catch (error) {
      this.fail(error);
    }
  }

  async decline(): Promise<void> {
    const incoming = this.state.call;
    this.reset();
    if (incoming) await this.options.api.declineCall(incoming.id).catch(() => {});
  }

  async hangUp(): Promise<void> {
    const current = this.state.call;
    this.reset();
    if (current) await this.options.api.endCall(current.id, 'hangup').catch(() => {});
  }

  toggleMicrophone(): void {
    this.patch({ micMuted: this.session?.toggleMicrophone() ?? false });
  }

  toggleCamera(): void {
    this.patch({ cameraOff: this.session?.toggleCamera() ?? false });
  }

  setSpeakerphone(enabled: boolean): void {
    this.session?.setSpeakerphone(enabled);
  }

  async toggleScreenShare(): Promise<void> {
    const active = this.session;
    if (!active) return;
    try {
      if (active.isScreenSharing) {
        await active.stopScreenShare();
        this.patch({ screenSharing: false });
      } else {
        await active.startScreenShare();
        this.patch({ screenSharing: true });
      }
    } catch (error) {
      // Dismissing the share picker rejects; that is a choice, not a failure.
      if (isPermissionDenied(error)) return;
      this.patch({ error: describeCallError(error) });
    }
  }

  dismissError(): void {
    this.patch({ error: null });
  }

  /** Releases the camera and microphone. Call this on unmount. */
  dispose(): void {
    this.disposed = true;
    this.clearResetTimer();
    this.teardown();
  }

  // -- internals ----------------------------------------------------------

  private async openSession(call: Call): Promise<void> {
    // Fetched per call because TURN credentials expire.
    const { iceServers } = await this.options.api.getIceServers();

    const session = new CallSession({
      adapter: this.options.adapter,
      transport: {
        sendSignal: (callId, toUserId, type, payload) => {
          void this.options.api.sendSignal(callId, { toUserId, type, payload }).catch(() => {
            // ICE will find another path; a dropped candidate is survivable.
          });
        },
      },
      localUserId: this.options.localUserId,
      call,
      iceServers,
      events: {
        onLocalStream: (localStream) => this.patch({ localStream }),
        onRemoteStream: (userId, stream) => {
          const remoteStreams = { ...this.state.remoteStreams };
          if (stream) remoteStreams[userId] = stream;
          else delete remoteStreams[userId];
          // Remote media arriving is what "connected" means to a user.
          this.patch(stream ? { remoteStreams, phase: 'active' } : { remoteStreams });
        },
        onError: (error) => this.patch({ error: error.message }),
      },
    });

    this.session = session;
    await session.start();

    for (const envelope of this.queuedEnvelopes) session.handleEnvelope(envelope);
    this.queuedEnvelopes = [];
  }

  private finish(call: Call): void {
    this.teardown();
    this.patch({ ...IDLE_CALL_STATE, phase: 'ended', call });
    this.clearResetTimer();
    this.resetTimer = setTimeout(() => {
      this.emit(IDLE_CALL_STATE);
    }, this.options.endedLingerMs ?? 2500);
  }

  private fail(error: unknown): void {
    this.teardown();
    this.emit({ ...IDLE_CALL_STATE, error: describeCallError(error) });
  }

  private reset(): void {
    this.clearResetTimer();
    this.teardown();
    this.emit(IDLE_CALL_STATE);
  }

  private teardown(): void {
    this.session?.close();
    this.session = null;
    this.queuedEnvelopes = [];
  }

  private clearResetTimer(): void {
    if (this.resetTimer) {
      clearTimeout(this.resetTimer);
      this.resetTimer = null;
    }
  }

  private patch(partial: Partial<CallControllerState>): void {
    this.emit({ ...this.state, ...partial });
  }

  private emit(next: CallControllerState): void {
    this.state = next;
    if (!this.disposed) this.options.onStateChange(next);
  }
}

function isPermissionDenied(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name: unknown }).name === 'NotAllowedError'
  );
}

/** Turns the common media failures into something a user can act on. */
export function describeCallError(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'name' in error) {
    switch ((error as { name: unknown }).name) {
      case 'NotAllowedError':
        return 'Camera and microphone access was denied. Allow it in settings to make calls.';
      case 'NotFoundError':
        return 'No camera or microphone was found.';
      case 'NotReadableError':
        return 'Your camera or microphone is already in use by another app.';
      default:
        break;
    }
  }
  if (error instanceof Error) return error.message;
  return 'The call could not be completed.';
}
