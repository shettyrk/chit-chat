/** Mirrors {@code CallDtos} in call-service. */

import type { ChatId } from './chat.js';
import type { UserId } from './user.js';

export type CallId = string;

export const CALL_MEDIA = ['AUDIO', 'VIDEO'] as const;
export type CallMedia = (typeof CALL_MEDIA)[number];

export const CALL_STATUSES = [
  'RINGING',
  'ACTIVE',
  'ENDED',
  'MISSED',
  'DECLINED',
  'FAILED',
] as const;
export type CallStatus = (typeof CALL_STATUSES)[number];

export const PARTICIPANT_STATES = [
  'INVITED',
  'RINGING',
  'JOINED',
  'LEFT',
  'DECLINED',
] as const;
export type ParticipantState = (typeof PARTICIPANT_STATES)[number];

export function isCallOver(status: CallStatus): boolean {
  return status === 'ENDED' || status === 'MISSED' || status === 'DECLINED' || status === 'FAILED';
}

export interface CallParticipant {
  userId: UserId;
  state: ParticipantState;
  joinedAt: string | null;
  leftAt: string | null;
}

export interface Call {
  id: CallId;
  chatId: ChatId;
  initiatorId: UserId;
  media: CallMedia;
  status: CallStatus;
  startedAt: string;
  /** Null until someone accepts; talk time is measured from here. */
  answeredAt: string | null;
  endedAt: string | null;
  endReason: string | null;
  durationSeconds: number;
  participants: CallParticipant[];
}

export interface StartCallRequest {
  chatId: ChatId;
  media: CallMedia;
}

export const SIGNAL_TYPES = ['OFFER', 'ANSWER', 'ICE_CANDIDATE', 'RENEGOTIATE'] as const;
export type SignalType = (typeof SIGNAL_TYPES)[number];

/**
 * SDP and ICE payloads are passed through the server untouched, so their shape
 * is whatever the WebRTC implementation produced.
 */
export type SignalPayload = Record<string, unknown>;

export interface SignalRequest {
  toUserId: UserId;
  type: SignalType;
  payload: SignalPayload;
}

export const ENVELOPE_KINDS = [
  'INCOMING_CALL',
  'CALL_ACCEPTED',
  'CALL_DECLINED',
  'CALL_ENDED',
  'PARTICIPANT_JOINED',
  'PARTICIPANT_LEFT',
  'SIGNAL',
] as const;
export type CallEnvelopeKind = (typeof ENVELOPE_KINDS)[number];

/** What arrives on `/topic/calls/{userId}` and `/topic/call-state/{callId}`. */
export interface CallEnvelope {
  kind: CallEnvelopeKind;
  callId: CallId;
  fromUserId: UserId | null;
  toUserId: UserId | null;
  /** Present on every lifecycle envelope; null on SIGNAL. */
  call: Call | null;
  /** Present only on SIGNAL. */
  signalType: SignalType | null;
  payload: SignalPayload | null;
}

/** Exactly the shape `new RTCPeerConnection({ iceServers })` expects. */
export interface IceServer {
  urls: string[];
  username: string | null;
  credential: string | null;
}

export interface IceServersResponse {
  iceServers: IceServer[];
  /** TURN credentials are time-limited; refetch rather than caching past this. */
  expiresAt: string;
}

export interface CallHistoryPage {
  calls: Call[];
  hasMore: boolean;
}
