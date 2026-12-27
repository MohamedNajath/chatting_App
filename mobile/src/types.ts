export interface User {
  id: string;
  name: string;
  username: string;
  email: string;
  bio: string;
  avatarUrl: string | null;
  avatarColor: string;
  lastSeen: string;
  online: boolean;
  createdAt: string;
}

export interface Attachment {
  url: string;
  fileName?: string;
  originalName: string;
  mimeType: string;
  size: number;
  category: 'image' | 'audio' | 'file';
  durationMs?: number | null;
  width?: number | null;
  height?: number | null;
}

export interface ReplyPreview {
  id: string;
  senderId: string;
  senderName: string;
  type: MessageType;
  text: string;
  attachmentName?: string | null;
}

export type MessageType = 'text' | 'image' | 'file' | 'audio' | 'system' | 'call';

export interface CallMeta {
  media: 'audio';
  status: 'completed' | 'missed' | 'declined' | 'busy' | 'canceled';
  durationSec: number;
  callerId: string;
}

export type CallStatus =
  | 'idle'
  | 'calling'
  | 'ringing'
  | 'incoming'
  | 'connecting'
  | 'connected'
  | 'ended';

export interface ActiveCall {
  callId: string;
  conversationId: string;
  peer: User;
  direction: 'outgoing' | 'incoming';
  status: CallStatus;
  muted: boolean;
  peerMuted: boolean;
  speaker: boolean;
  durationSec: number;
  endReason?: string;
  webrtcAvailable: boolean;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderAvatarColor?: string;
  senderAvatarUrl?: string | null;
  type: MessageType;
  text: string;
  attachment: Attachment | null;
  callMeta?: CallMeta | null;
  replyToId: string | null;
  replyTo: ReplyPreview | null;
  reactions: Record<string, string[]>;
  readBy: string[];
  deliveredTo: string[];
  deleted: boolean;
  clientTempId?: string | null;
  pending?: boolean;
  failed?: boolean;
  createdAt: string;
}

export interface Conversation {
  id: string;
  type: 'direct' | 'group';
  name: string | null;
  description: string;
  avatarColor: string;
  avatarUrl: string | null;
  participantIds: string[];
  participants: User[];
  createdBy: string | null;
  lastMessage: Message | null;
  unreadCount: number;
  updatedAt: string;
  createdAt: string;
}

export interface TypingUser {
  userId: string;
  userName: string;
}
