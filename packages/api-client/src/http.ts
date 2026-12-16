import type {
  Call,
  CallHistoryPage,
  CallId,
  Chat,
  ChatId,
  ChatMembers,
  ContactSaveResult,
  CreateChatRequest,
  CreateStatusRequest,
  DeliveryStatus,
  IceServersResponse,
  LoginRequest,
  Message,
  MessageId,
  MessagePage,
  OtpStartResult,
  OtpVerifyRequest,
  PresenceView,
  ProfileUpdate,
  PushTokenRequest,
  RegisterRequest,
  ReportRequest,
  SendMessageRequest,
  Session,
  SignalRequest,
  StartCallRequest,
  StatusFeed,
  StatusId,
  StatusItem,
  StatusViewer,
  User,
  UserId,
} from '@chitchat/shared-types';

import { ApiError } from './errors.js';
import { joinUrl } from './urls.js';

export interface ApiClientOptions {
  baseUrl: string;
  /** Called before every request; return null when signed out. */
  getToken: () => string | null;
  /**
   * Current refresh token, if any. Supplying this turns on transparent renewal:
   * a 401 triggers one refresh attempt and the original request is replayed.
   */
  getRefreshToken?: () => string | null;
  /**
   * Called with the new session after a successful refresh. Persist it
   * synchronously — the replayed request reads the token back through
   * `getToken` immediately afterwards.
   */
  onSessionRefreshed?: (session: Session) => void;
  /** Invoked when a 401 could not be resolved, so the app can sign out. */
  onUnauthorized?: () => void;
  /** Overridable for tests and for React Native. */
  fetchImpl?: typeof fetch;
  /** Aborts a request that takes longer than this. */
  timeoutMs?: number;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null | Array<string | number>>;
  /** Skips the Authorization header, for the pre-login endpoints. */
  anonymous?: boolean;
  /**
   * Suppresses the refresh-and-replay path. Set on the refresh call itself,
   * and on logout, where a 401 is the expected outcome rather than a problem
   * to recover from.
   */
  noRetry?: boolean;
  signal?: AbortSignal;
}

const DEFAULT_TIMEOUT_MS = 20_000;

/**
 * Typed wrapper over the REST API.
 *
 * One place defines every endpoint's path and shape, replacing the ad-hoc
 * `api.get('/api/...')` calls that were previously scattered across both apps
 * with no shared notion of what came back.
 */
export class ApiClient {
  private readonly baseUrl: string;
  private readonly getToken: () => string | null;
  private readonly getRefreshToken: (() => string | null) | undefined;
  private readonly onSessionRefreshed: ((session: Session) => void) | undefined;
  private readonly onUnauthorized: (() => void) | undefined;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  /**
   * Shared across concurrent 401s so a screen that fires six requests at once
   * performs one refresh, not six — six would rotate the token six times and
   * trip the server's reuse detection, logging the user out.
   */
  private refreshInFlight: Promise<boolean> | null = null;

  constructor(options: ApiClientOptions) {
    this.baseUrl = options.baseUrl;
    this.getToken = options.getToken;
    this.getRefreshToken = options.getRefreshToken;
    this.onSessionRefreshed = options.onSessionRefreshed;
    this.onUnauthorized = options.onUnauthorized;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  // -- auth -------------------------------------------------------------

  startOtp(phone: string): Promise<OtpStartResult> {
    return this.request('/api/users/otp/start', {
      method: 'POST',
      body: { phone },
      anonymous: true,
    });
  }

  verifyOtp(request: OtpVerifyRequest): Promise<Session> {
    return this.request('/api/users/otp/verify', {
      method: 'POST',
      body: request,
      anonymous: true,
    });
  }

  register(request: RegisterRequest): Promise<User> {
    return this.request('/api/users/register', { method: 'POST', body: request, anonymous: true });
  }

  login(request: LoginRequest): Promise<Session> {
    return this.request('/api/users/login', { method: 'POST', body: request, anonymous: true });
  }

  /**
   * Exchanges a refresh token for a new session. Rarely needed directly —
   * requests renew themselves when `getRefreshToken` is configured.
   */
  refreshSession(refreshToken: string): Promise<Session> {
    return this.request('/api/users/token/refresh', {
      method: 'POST',
      body: { refreshToken },
      anonymous: true,
      noRetry: true,
    });
  }

  /**
   * Ends the session server-side: revokes the refresh token and denylists the
   * access token for its remaining life. Best-effort — clearing local state is
   * the caller's job and must happen regardless of whether this succeeds.
   */
  async logout(): Promise<void> {
    const refreshToken = this.getRefreshToken?.() ?? null;
    try {
      // Not anonymous: the Authorization header is what lets the server
      // denylist this access token rather than only revoking the refresh one.
      await this.request('/api/users/logout', {
        method: 'POST',
        body: { refreshToken },
        noRetry: true,
      });
    } catch {
      // An expired or already-revoked token is a perfectly normal way to
      // arrive here, and the user is signing out either way.
    }
  }

  // -- users and contacts -----------------------------------------------

  getUser(userId: UserId): Promise<User> {
    return this.request(`/api/users/${userId}`);
  }

  updateProfile(userId: UserId, update: ProfileUpdate): Promise<User> {
    return this.request(`/api/users/${userId}/profile`, { method: 'PATCH', body: update });
  }

  updateUserStatus(userId: UserId, status: string): Promise<User> {
    return this.request(`/api/users/${userId}/status`, { method: 'PATCH', body: { status } });
  }

  deleteAccount(): Promise<{ deleted: boolean }> {
    return this.request('/api/users/me', { method: 'DELETE' });
  }

  listContacts(): Promise<User[]> {
    return this.request('/api/users/contacts');
  }

  /** Matches device phone numbers against registered users. Not stored server-side. */
  lookupContacts(phones: string[]): Promise<User[]> {
    return this.request('/api/users/contacts/lookup', { method: 'POST', body: { phones } });
  }

  saveContact(phone: string): Promise<ContactSaveResult> {
    return this.request('/api/users/contacts', { method: 'POST', body: { phone } });
  }

  deleteContact(phone: string): Promise<{ phone: string; removed: boolean }> {
    return this.request('/api/users/contacts', { method: 'DELETE', query: { phone } });
  }

  // -- moderation --------------------------------------------------------

  listBlocked(): Promise<UserId[]> {
    return this.request('/api/users/blocks');
  }

  blockUser(userId: UserId): Promise<UserId[]> {
    return this.request(`/api/users/blocks/${userId}`, { method: 'POST' });
  }

  unblockUser(userId: UserId): Promise<UserId[]> {
    return this.request(`/api/users/blocks/${userId}`, { method: 'DELETE' });
  }

  reportUser(request: ReportRequest): Promise<{ id: number; status: string }> {
    return this.request('/api/users/reports', { method: 'POST', body: request });
  }

  // -- chats -------------------------------------------------------------

  createChat(request: CreateChatRequest): Promise<Chat> {
    return this.request('/api/chats', { method: 'POST', body: request });
  }

  getChat(chatId: ChatId): Promise<Chat> {
    return this.request(`/api/chats/${chatId}`);
  }

  listChats(userId: UserId): Promise<Chat[]> {
    return this.request(`/api/chats/users/${userId}`);
  }

  getChatMembers(chatId: ChatId): Promise<ChatMembers> {
    return this.request(`/api/chats/${chatId}/members`);
  }

  addChatMember(chatId: ChatId, userId: UserId): Promise<Chat> {
    return this.request(`/api/chats/${chatId}/members/${userId}`, { method: 'POST' });
  }

  removeChatMember(chatId: ChatId, userId: UserId): Promise<Chat> {
    return this.request(`/api/chats/${chatId}/members/${userId}`, { method: 'DELETE' });
  }

  promoteAdmin(chatId: ChatId, userId: UserId): Promise<Chat> {
    return this.request(`/api/chats/${chatId}/admins/${userId}`, { method: 'POST' });
  }

  demoteAdmin(chatId: ChatId, userId: UserId): Promise<Chat> {
    return this.request(`/api/chats/${chatId}/admins/${userId}`, { method: 'DELETE' });
  }

  // -- messages ----------------------------------------------------------

  sendMessage(request: SendMessageRequest): Promise<Message> {
    return this.request('/api/messages', { method: 'POST', body: request });
  }

  /**
   * One page of history, newest first. Pass the previous page's `nextCursor`
   * as `before` to page backwards.
   */
  getMessages(chatId: ChatId, options: { before?: string; size?: number } = {}): Promise<MessagePage> {
    return this.request(`/api/messages/chats/${chatId}`, {
      query: { before: options.before, size: options.size },
    });
  }

  /** Newest message per chat, so the chat list needs one request rather than N. */
  getLatestMessages(chatIds: ChatId[]): Promise<Message[]> {
    if (chatIds.length === 0) return Promise.resolve([]);
    return this.request('/api/messages/latest', { query: { chatIds } });
  }

  updateMessageStatus(messageId: MessageId, status: DeliveryStatus): Promise<unknown> {
    return this.request(`/api/messages/${messageId}/status`, { method: 'PATCH', body: { status } });
  }

  /** Marks a whole chat read in one call rather than one PATCH per message. */
  markChatRead(chatId: ChatId, status: DeliveryStatus = 'READ'): Promise<unknown> {
    return this.request(`/api/messages/chats/${chatId}/read`, { method: 'POST', body: { status } });
  }

  deleteMessage(messageId: MessageId): Promise<Message> {
    return this.request(`/api/messages/${messageId}`, { method: 'DELETE' });
  }

  /** Uploads media and returns its server-relative URL. */
  async uploadMedia(file: Blob | File, filename?: string): Promise<{ url: string }> {
    const form = new FormData();
    form.append('file', file, filename ?? (file instanceof File ? file.name : 'upload.bin'));
    return this.requestRaw('/api/messages/media', { method: 'POST' }, form);
  }

  // -- presence ----------------------------------------------------------

  setOnline(userId: UserId): Promise<unknown> {
    return this.request(`/api/presence/${userId}/online`, { method: 'POST' });
  }

  setOffline(userId: UserId): Promise<unknown> {
    return this.request(`/api/presence/${userId}/offline`, { method: 'POST' });
  }

  getPresence(userId: UserId): Promise<PresenceView> {
    return this.request(`/api/presence/${userId}`);
  }

  /** Bulk presence, so a chat list costs one request instead of one per peer. */
  getPresenceBulk(userIds: UserId[]): Promise<PresenceView[]> {
    if (userIds.length === 0) return Promise.resolve([]);
    return this.request('/api/presence/bulk', { method: 'POST', body: { userIds } });
  }

  sendTyping(chatId: ChatId, typing: boolean): Promise<unknown> {
    return this.request('/api/presence/typing', { method: 'POST', body: { chatId, typing } });
  }

  // -- calls -------------------------------------------------------------

  /**
   * ICE servers with fresh TURN credentials.
   *
   * Fetch this immediately before creating a peer connection: the credentials
   * expire, so a value cached at app start will eventually stop working.
   */
  getIceServers(): Promise<IceServersResponse> {
    return this.request('/api/calls/ice-servers');
  }

  startCall(request: StartCallRequest): Promise<Call> {
    return this.request('/api/calls', { method: 'POST', body: request });
  }

  getCall(callId: CallId): Promise<Call> {
    return this.request(`/api/calls/${callId}`);
  }

  acceptCall(callId: CallId): Promise<Call> {
    return this.request(`/api/calls/${callId}/accept`, { method: 'POST' });
  }

  declineCall(callId: CallId): Promise<Call> {
    return this.request(`/api/calls/${callId}/decline`, { method: 'POST' });
  }

  endCall(callId: CallId, reason?: string): Promise<Call> {
    return this.request(`/api/calls/${callId}/end`, { method: 'POST', body: { reason } });
  }

  /** Relays one SDP or ICE payload to a peer. Fire-and-forget; the server returns 202. */
  sendSignal(callId: CallId, request: SignalRequest): Promise<void> {
    return this.request(`/api/calls/${callId}/signal`, { method: 'POST', body: request });
  }

  getCallHistory(options: { chatId?: ChatId; page?: number; size?: number } = {}): Promise<CallHistoryPage> {
    return this.request('/api/calls', { query: { ...options } });
  }

  // -- status updates ----------------------------------------------------

  getStatusFeed(): Promise<StatusFeed> {
    return this.request('/api/statuses');
  }

  createStatus(request: CreateStatusRequest): Promise<StatusItem> {
    return this.request('/api/statuses', { method: 'POST', body: request });
  }

  markStatusViewed(statusId: StatusId): Promise<unknown> {
    return this.request(`/api/statuses/${statusId}/views`, { method: 'POST' });
  }

  getStatusViewers(statusId: StatusId): Promise<StatusViewer[]> {
    return this.request(`/api/statuses/${statusId}/views`);
  }

  deleteStatus(statusId: StatusId): Promise<unknown> {
    return this.request(`/api/statuses/${statusId}`, { method: 'DELETE' });
  }

  // -- push notifications ------------------------------------------------

  registerPushToken(request: PushTokenRequest): Promise<unknown> {
    return this.request('/api/users/me/push-tokens', { method: 'POST', body: request });
  }

  unregisterPushToken(token: string): Promise<unknown> {
    return this.request('/api/users/me/push-tokens', { method: 'DELETE', query: { token } });
  }

  // -- transport ---------------------------------------------------------

  /**
   * Refreshes the session, at most one attempt at a time.
   *
   * <p>Returns false when there is nothing to refresh with or the refresh was
   * rejected — in both cases the caller should treat the session as over.
   */
  private async renewSession(): Promise<boolean> {
    if (this.refreshInFlight) return this.refreshInFlight;

    const refreshToken = this.getRefreshToken?.() ?? null;
    if (!refreshToken || !this.onSessionRefreshed) return false;

    const attempt = (async () => {
      try {
        const session = await this.refreshSession(refreshToken);
        this.onSessionRefreshed?.(session);
        return true;
      } catch {
        // Expired, revoked, or killed by reuse detection. Either way this
        // session cannot continue.
        return false;
      }
    })();

    this.refreshInFlight = attempt;
    try {
      return await attempt;
    } finally {
      this.refreshInFlight = null;
    }
  }

  private async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    let payload: string | undefined;
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(options.body);
    }
    return this.send<T>(path, options, headers, payload);
  }

  private async requestRaw<T>(path: string, options: RequestOptions, body: FormData): Promise<T> {
    // Content-Type is deliberately unset so the runtime adds the multipart boundary.
    return this.send<T>(path, options, { Accept: 'application/json' }, body);
  }

  private async send<T>(
    path: string,
    options: RequestOptions,
    headers: Record<string, string>,
    body: BodyInit | undefined,
  ): Promise<T> {
    if (!options.anonymous) {
      const token = this.getToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }

    const url = joinUrl(this.baseUrl, path) + buildQuery(options.query);

    // Time out rather than hanging forever on a dead network.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    if (options.signal) {
      options.signal.addEventListener('abort', () => controller.abort(), { once: true });
    }

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: options.method ?? 'GET',
        headers,
        body,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.status === 401 && !options.anonymous) {
      // The access token is short-lived, so expiry is the ordinary way a
      // session continues rather than an error. Renew once and replay; `send`
      // re-reads `getToken`, so the replay carries the new token.
      if (!options.noRetry && (await this.renewSession())) {
        return this.send<T>(path, { ...options, noRetry: true }, headers, body);
      }
      this.onUnauthorized?.();
    }

    if (response.status === 204 || response.headers.get('content-length') === '0') {
      return undefined as T;
    }

    const text = await response.text();
    const parsed = text ? safeJsonParse(text) : undefined;

    if (!response.ok) {
      throw new ApiError(
        response.status,
        path,
        parsed ?? text,
        ApiError.messageFrom(parsed, `Request to ${path} failed with ${response.status}`),
      );
    }
    return parsed as T;
  }
}

function buildQuery(query: RequestOptions['query']): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    // Repeated params, which is what Spring binds a List<T> from.
    if (Array.isArray(value)) {
      for (const item of value) params.append(key, String(item));
    } else {
      params.append(key, String(value));
    }
  }
  const encoded = params.toString();
  return encoded ? `?${encoded}` : '';
}

function safeJsonParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
