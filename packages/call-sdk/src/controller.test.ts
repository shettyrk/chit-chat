import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Call, CallEnvelope } from '@chitchat/shared-types';

import { CallController, IDLE_CALL_STATE, type CallApi } from './controller.js';
import type { WebRtcAdapter } from './adapter.js';

const ALICE = 1;
const BOB = 2;

function makeCall(overrides: Partial<Call> = {}): Call {
  return {
    id: 'call-1',
    chatId: 10,
    initiatorId: BOB,
    media: 'AUDIO',
    status: 'RINGING',
    startedAt: '2026-01-01T00:00:00Z',
    answeredAt: null,
    endedAt: null,
    endReason: null,
    durationSeconds: 0,
    participants: [
      { userId: BOB, state: 'JOINED', joinedAt: '2026-01-01T00:00:00Z', leftAt: null },
      { userId: ALICE, state: 'INVITED', joinedAt: null, leftAt: null },
    ],
    ...overrides,
  };
}

function lifecycleEnvelope(kind: CallEnvelope['kind'], call: Call): CallEnvelope {
  return { kind, callId: call.id, fromUserId: null, toUserId: null, call, signalType: null, payload: null };
}

/**
 * Media is never actually acquired in these tests; only the state machine is
 * exercised, so the adapter throws if anything tries to touch a device.
 */
const inertAdapter: WebRtcAdapter = {
  createPeerConnection: () => {
    throw new Error('not used');
  },
  getUserMedia: () => Promise.reject(new Error('no media in tests')),
};

function makeApi(overrides: Partial<CallApi> = {}): CallApi {
  return {
    getIceServers: vi.fn().mockResolvedValue({ iceServers: [], expiresAt: '2026-01-01T12:00:00Z' }),
    startCall: vi.fn().mockResolvedValue(makeCall()),
    acceptCall: vi.fn().mockResolvedValue(makeCall({ status: 'ACTIVE' })),
    declineCall: vi.fn().mockResolvedValue(makeCall({ status: 'DECLINED' })),
    endCall: vi.fn().mockResolvedValue(makeCall({ status: 'ENDED' })),
    sendSignal: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe('CallController', () => {
  let states: Array<ReturnType<CallController['currentState']> | never>;

  beforeEach(() => {
    states = [];
  });

  function makeController(api: CallApi = makeApi()) {
    return new CallController({
      adapter: inertAdapter,
      api,
      localUserId: ALICE,
      onStateChange: (state) => states.push(state),
    });
  }

  it('starts idle', () => {
    expect(makeController().currentState).toEqual(IDLE_CALL_STATE);
  });

  it('rings on an incoming invite', () => {
    const controller = makeController();
    const call = makeCall();

    controller.handleEnvelope(lifecycleEnvelope('INCOMING_CALL', call));

    expect(controller.currentState.phase).toBe('ringing-in');
    expect(controller.currentState.call).toEqual(call);
  });

  it('ignores a second invite while already busy', () => {
    const controller = makeController();
    controller.handleEnvelope(lifecycleEnvelope('INCOMING_CALL', makeCall()));

    const second = makeCall({ id: 'call-2', chatId: 11 });
    controller.handleEnvelope(lifecycleEnvelope('INCOMING_CALL', second));

    // The live call must not be clobbered by a second ring.
    expect(controller.currentState.call?.id).toBe('call-1');
  });

  it('ignores envelopes belonging to a different call', () => {
    const controller = makeController();
    controller.handleEnvelope(lifecycleEnvelope('INCOMING_CALL', makeCall()));

    const other = makeCall({ id: 'call-99', status: 'ENDED', endedAt: '2026-01-01T00:01:00Z' });
    controller.handleEnvelope(lifecycleEnvelope('CALL_ENDED', other));

    expect(controller.currentState.phase).toBe('ringing-in');
  });

  it('moves to ended when the server reports a terminal status', () => {
    const controller = makeController();
    controller.handleEnvelope(lifecycleEnvelope('INCOMING_CALL', makeCall()));

    const ended = makeCall({ status: 'ENDED', endedAt: '2026-01-01T00:01:00Z' });
    controller.handleEnvelope(lifecycleEnvelope('CALL_ENDED', ended));

    expect(controller.currentState.phase).toBe('ended');
    expect(controller.currentState.call?.status).toBe('ENDED');
  });

  it('tells the server when a ringing call is declined', async () => {
    const api = makeApi();
    const controller = makeController(api);
    controller.handleEnvelope(lifecycleEnvelope('INCOMING_CALL', makeCall()));

    await controller.decline();

    expect(api.declineCall).toHaveBeenCalledWith('call-1');
    expect(controller.currentState).toEqual(IDLE_CALL_STATE);
  });

  it('returns to idle and surfaces the reason when media is unavailable', async () => {
    const controller = makeController();

    // getUserMedia rejects in the inert adapter, standing in for a denied prompt.
    await controller.start(10, 'VIDEO');

    expect(controller.currentState.phase).toBe('idle');
    expect(controller.currentState.error).toBe('no media in tests');
  });

  it('reports a friendly message when permission is denied', async () => {
    const denied = Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' });
    const controller = new CallController({
      adapter: { ...inertAdapter, getUserMedia: () => Promise.reject(denied) },
      api: makeApi(),
      localUserId: ALICE,
      onStateChange: (state) => states.push(state),
    });

    await controller.start(10, 'AUDIO');

    expect(controller.currentState.error).toContain('denied');
  });

  it('stops emitting once disposed', async () => {
    const controller = makeController();
    controller.handleEnvelope(lifecycleEnvelope('INCOMING_CALL', makeCall()));
    const emittedBefore = states.length;

    controller.dispose();
    controller.handleEnvelope(lifecycleEnvelope('CALL_ENDED', makeCall({ status: 'ENDED' })));

    // A late frame after unmount must not update a torn-down tree.
    expect(states.length).toBe(emittedBefore);
  });
});
