import { Client, type IMessage, type StompSubscription } from '@stomp/stompjs';
import {
  Destinations,
  type CallEnvelope,
  type CallId,
  type ChatId,
  type ConnectionStatus,
  type Message,
  type PresenceEvent,
  type ReadReceiptEvent,
  type TypingEvent,
  type UserId,
} from '@chitchat/shared-types';

export interface RealtimeClientOptions {
  /** STOMP endpoint, e.g. `wss://example.com/ws`. */
  url: string;
  /** Read at CONNECT time so a refreshed token is picked up on reconnect. */
  getToken: () => string | null;
  onStatusChange?: (status: ConnectionStatus) => void;
  onError?: (error: Error) => void;
  /** Injectable for React Native and tests. */
  webSocketFactory?: () => WebSocket;
  debug?: boolean;
}

type Handler<T> = (payload: T) => void;

interface Registration {
  destination: string;
  handler: (message: IMessage) => void;
  subscription?: StompSubscription;
}

/**
 * One STOMP connection carrying chat, presence and call signaling.
 *
 * Subscriptions are registered against this object rather than the underlying
 * client, so they are transparently re-established after a reconnect. That
 * matters most for calls: a dropped socket mid-call must not silently stop
 * delivering ICE candidates.
 */
export class RealtimeClient {
  private readonly client: Client;
  private readonly options: RealtimeClientOptions;
  private readonly registrations = new Map<string, Registration>();
  private status: ConnectionStatus = 'disconnected';
  private hasConnectedOnce = false;

  constructor(options: RealtimeClientOptions) {
    this.options = options;
    this.client = new Client({
      // Native WebSocket works in browsers and React Native alike.
      brokerURL: options.webSocketFactory ? undefined : options.url,
      webSocketFactory: options.webSocketFactory,
      connectHeaders: {},
      reconnectDelay: 3_000,
      // Matches the broker's 10s heartbeat, so half-open sockets are noticed.
      heartbeatIncoming: 10_000,
      heartbeatOutgoing: 10_000,
      debug: options.debug ? (message) => console.debug('[stomp]', message) : () => {},
      beforeConnect: () => {
        const token = this.options.getToken();
        // The server rejects CONNECT without this.
        this.client.connectHeaders = token ? { Authorization: `Bearer ${token}` } : {};
        this.setStatus(this.hasConnectedOnce ? 'reconnecting' : 'connecting');
      },
      onConnect: () => {
        this.hasConnectedOnce = true;
        this.setStatus('connected');
        // Re-establish everything the app asked for while we were away.
        for (const registration of this.registrations.values()) {
          this.activateRegistration(registration);
        }
      },
      onWebSocketClose: () => {
        for (const registration of this.registrations.values()) {
          registration.subscription = undefined;
        }
        this.setStatus(this.client.active ? 'reconnecting' : 'disconnected');
      },
      onStompError: (frame) => {
        this.setStatus('error');
        this.options.onError?.(new Error(frame.headers.message ?? 'STOMP error'));
      },
    });
  }

  get connectionStatus(): ConnectionStatus {
    return this.status;
  }

  activate(): void {
    if (!this.client.active) this.client.activate();
  }

  async deactivate(): Promise<void> {
    this.registrations.clear();
    await this.client.deactivate();
    this.setStatus('disconnected');
  }

  /**
   * Subscribes to a destination, returning an unsubscribe function.
   *
   * Safe to call before the connection is up: the registration is stored and
   * activated once connected.
   */
  subscribe(destination: string, handler: (message: IMessage) => void): () => void {
    const registration: Registration = { destination, handler };
    this.registrations.set(destination, registration);
    if (this.client.connected) this.activateRegistration(registration);

    return () => {
      registration.subscription?.unsubscribe();
      this.registrations.delete(destination);
    };
  }

  /** Subscribes and JSON-parses each frame body. */
  subscribeJson<T>(destination: string, handler: Handler<T>): () => void {
    return this.subscribe(destination, (message) => {
      const parsed = parseFrame<T>(message.body);
      if (parsed !== null) handler(parsed);
    });
  }

  // -- typed channels ----------------------------------------------------

  onMessage(userId: UserId, handler: Handler<Message>): () => void {
    return this.subscribeJson(Destinations.messages(userId), handler);
  }

  onReadReceipt(chatId: ChatId, handler: Handler<ReadReceiptEvent>): () => void {
    return this.subscribeJson(Destinations.read(chatId), handler);
  }

  onTyping(chatId: ChatId, handler: Handler<TypingEvent>): () => void {
    return this.subscribeJson(Destinations.typing(chatId), handler);
  }

  onPresence(handler: Handler<PresenceEvent>): () => void {
    return this.subscribeJson(Destinations.presence, handler);
  }

  /** Incoming calls and relayed SDP/ICE for this user. */
  onCallSignal(userId: UserId, handler: Handler<CallEnvelope>): () => void {
    return this.subscribeJson(Destinations.calls(userId), handler);
  }

  /** Lifecycle updates for one call, shared by every participant. */
  onCallState(callId: CallId, handler: Handler<CallEnvelope>): () => void {
    return this.subscribeJson(Destinations.callState(callId), handler);
  }

  // -- internals ---------------------------------------------------------

  private activateRegistration(registration: Registration): void {
    registration.subscription?.unsubscribe();
    registration.subscription = this.client.subscribe(registration.destination, registration.handler);
  }

  private setStatus(status: ConnectionStatus): void {
    if (this.status === status) return;
    this.status = status;
    this.options.onStatusChange?.(status);
  }
}

/**
 * Parses a frame body.
 *
 * The server forwards raw JSON for every destination, but some publishers
 * historically double-encoded it, so a string result is parsed once more.
 */
export function parseFrame<T>(body: string): T | null {
  try {
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed === 'string') return JSON.parse(parsed) as T;
    return parsed as T;
  } catch {
    return null;
  }
}
