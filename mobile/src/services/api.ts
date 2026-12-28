import { Attachment, Conversation, Message, User } from '../types';
import { normalizeServerUrl } from '../config';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}

export interface UploadFileInput {
  uri: string;
  name: string;
  mimeType: string;
  durationMs?: number;
  width?: number;
  height?: number;
}

class ApiClient {
  private baseUrl = '';
  private token: string | null = null;

  setBaseUrl(url: string) {
    this.baseUrl = normalizeServerUrl(url);
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  setToken(token: string | null) {
    this.token = token;
  }

  private async request<T>(path: string, options: RequestInit = {}): Promise<T> {
    if (!this.baseUrl) {
      throw new ApiError('Server URL is not configured');
    }

    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...(options.headers as Record<string, string>),
    };

    if (!(options.body instanceof FormData) && options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        ...options,
        headers,
        signal: controller.signal,
      });

      const contentType = response.headers.get('content-type') || '';
      const data = contentType.includes('application/json') ? await response.json() : null;

      if (!response.ok) {
        const message = data?.error || `Request failed (${response.status})`;
        throw new ApiError(message, response.status);
      }

      return data as T;
    } catch (err: unknown) {
      if (err instanceof ApiError) throw err;
      const rawMsg = err instanceof Error ? err.message : '';
      const isTimeoutOrAbort =
        (err instanceof Error && err.name === 'AbortError') ||
        /cancel(ed|led)|abort/i.test(rawMsg);
      if (isTimeoutOrAbort) {
        throw new ApiError(
          `Connection timed out trying to reach ${this.baseUrl}. Make sure the backend server is running (start-server.bat), both devices share Wi-Fi, and Windows Firewall allows port 3001.`
        );
      }
      throw new ApiError(
        rawMsg
          ? `Cannot reach ${this.baseUrl} (${rawMsg}). Check that the backend server is running.`
          : `Network error contacting ${this.baseUrl}. Check server URL and Wi-Fi connection.`
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async checkHealth(overrideBaseUrl?: string): Promise<{ ok: boolean; onlineCount?: number }> {
    const target = overrideBaseUrl ? normalizeServerUrl(overrideBaseUrl) : this.baseUrl;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(`${target}/api/health`, { signal: controller.signal });
      if (!res.ok) throw new Error('Health check failed');
      return (await res.json()) as { ok: boolean; onlineCount?: number };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  getIceServers() {
    return this.request<{
      iceServers: { urls: string | string[]; username?: string; credential?: string }[];
      relayConfigured?: boolean;
    }>('/api/config/ice');
  }

  registerPushToken(pushToken: string) {
    return this.request<{ ok: boolean }>('/api/auth/push-token', {
      method: 'POST',
      body: JSON.stringify({ pushToken }),
    });
  }

  unregisterPushToken(pushToken: string) {
    return this.request<{ ok: boolean }>('/api/auth/push-token', {
      method: 'DELETE',
      body: JSON.stringify({ pushToken }),
    });
  }

  register(payload: { name: string; email: string; password: string; bio?: string }) {
    return this.request<{ token: string; user: User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  login(payload: { email: string; password: string }) {
    return this.request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  getMe() {
    return this.request<{ user: User }>('/api/auth/me');
  }

  updateProfile(payload: { name?: string; bio?: string; avatarUrl?: string | null; avatarColor?: string }) {
    return this.request<{ user: User }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  listUsers(query = '') {
    const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
    return this.request<{ users: User[] }>(`/api/users${qs}`);
  }

  listConversations() {
    return this.request<{ conversations: Conversation[] }>('/api/conversations');
  }

  createDirectConversation(targetUserId: string) {
    return this.request<{ conversation: Conversation }>('/api/conversations/direct', {
      method: 'POST',
      body: JSON.stringify({ targetUserId }),
    });
  }

  createGroupConversation(payload: { name: string; description?: string; memberIds: string[]; avatarColor?: string }) {
    return this.request<{ conversation: Conversation }>('/api/conversations/group', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  updateGroup(id: string, payload: { name?: string; description?: string; addMemberIds?: string[] }) {
    return this.request<{ conversation: Conversation }>(`/api/conversations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  leaveGroup(id: string) {
    return this.request<{ ok: boolean }>(`/api/conversations/${id}/leave`, {
      method: 'POST',
    });
  }

  getMessages(conversationId: string, beforeId?: string, limit = 50) {
    const params = new URLSearchParams({ limit: String(limit) });
    if (beforeId) params.set('before', beforeId);
    return this.request<{ messages: Message[]; hasMore: boolean; oldestId: string | null }>(
      `/api/conversations/${conversationId}/messages?${params.toString()}`
    );
  }

  sendMessage(
    conversationId: string,
    payload: {
      type?: 'text' | 'image' | 'file' | 'audio';
      text?: string;
      attachment?: Attachment | null;
      replyToId?: string | null;
      clientTempId?: string;
    }
  ) {
    return this.request<{ message: Message }>(`/api/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  markRead(conversationId: string, messageIds?: string[]) {
    return this.request<{ ok: boolean; messageIds: string[] }>(
      `/api/conversations/${conversationId}/read`,
      {
        method: 'POST',
        body: JSON.stringify({ messageIds }),
      }
    );
  }

  reactToMessage(conversationId: string, messageId: string, emoji: string) {
    return this.request<{ message: Message }>(
      `/api/conversations/${conversationId}/messages/${messageId}/react`,
      {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      }
    );
  }

  deleteMessage(conversationId: string, messageId: string) {
    return this.request<{ message: Message }>(
      `/api/conversations/${conversationId}/messages/${messageId}`,
      {
        method: 'DELETE',
      }
    );
  }

  async uploadFile(file: UploadFileInput): Promise<Attachment> {
    const formData = new FormData();
    formData.append('file', {
      uri: file.uri,
      name: file.name || `upload_${Date.now()}`,
      type: file.mimeType || 'application/octet-stream',
    } as unknown as Blob);

    if (typeof file.durationMs === 'number') {
      formData.append('durationMs', String(Math.round(file.durationMs)));
    }
    if (typeof file.width === 'number') {
      formData.append('width', String(Math.round(file.width)));
    }
    if (typeof file.height === 'number') {
      formData.append('height', String(Math.round(file.height)));
    }

    const res = await this.request<{ attachment: Attachment }>('/api/upload', {
      method: 'POST',
      body: formData,
    });
    return res.attachment;
  }
}

export const api = new ApiClient();
