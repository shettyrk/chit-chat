import type {
  Call,
  CallHistoryPage,
  CallId,
  Chat,
  ChatId,
  ChatMembers,
  ContactSaveResult,
  CreateChatRequest,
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
  RegisterRequest,
  ReportRequest,
  SendMessageRequest,
  Session,
  SignalRequest,
  StartCallRequest,
  User,
  UserId,
} from '@chitchat/shared-types';

import { ApiError } from './errors.js';
import { joinUrl } from './urls.js';

export interface ApiClientOptions {
  baseUrl: string;
  /** Called before every request; return null when signed out. */
  getToken: () => string | null;
  /** Invoked on a 401 so the app can clear its session. */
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
  private readonly onUnauthorized: (() => void) | undefined;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(options: ApiClientOptions) {
    this.baseUrl = options.baseUrl;
    this.getToken = options.getToken;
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

  // -- transport ---------------------------------------------------------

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
