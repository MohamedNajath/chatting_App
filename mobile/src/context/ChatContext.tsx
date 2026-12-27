import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Attachment, Conversation, Message, TypingUser, User } from '../types';
import { api } from '../services/api';
import { socketManager } from '../services/socket';
import { useAuth } from './AuthContext';

interface ChatContextValue {
  conversations: Conversation[];
  messagesByConv: Record<string, Message[]>;
  hasMoreByConv: Record<string, boolean>;
  typingByConv: Record<string, TypingUser[]>;
  onlineUserIds: Set<string>;
  connected: boolean;
  loadingConversations: boolean;
  activeConversationId: string | null;
  setActiveConversationId: (id: string | null) => void;
  refreshConversations: () => Promise<void>;
  loadMessages: (conversationId: string, beforeId?: string) => Promise<void>;
  sendMessage: (
    conversationId: string,
    payload: {
      type?: 'text' | 'image' | 'file' | 'audio';
      text?: string;
      attachment?: Attachment | null;
      replyToId?: string | null;
    }
  ) => Promise<void>;
  emitTyping: (conversationId: string, isTyping: boolean) => void;
  markConversationRead: (conversationId: string) => void;
  toggleReaction: (conversationId: string, messageId: string, emoji: string) => Promise<void>;
  deleteMessage: (conversationId: string, messageId: string) => Promise<void>;
  upsertConversation: (conversation: Conversation) => void;
  removeConversation: (conversationId: string) => void;
}

const ChatContext = createContext<ChatContextValue | null>(null);

function sortConversations(list: Conversation[]): Conversation[] {
  return [...list].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

export function ChatProvider({ children }: { children: React.ReactNode }) {
  const { user, token, serverUrl, setUserLocal } = useAuth();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messagesByConv, setMessagesByConv] = useState<Record<string, Message[]>>({});
  const [hasMoreByConv, setHasMoreByConv] = useState<Record<string, boolean>>({});
  const [typingByConv, setTypingByConv] = useState<Record<string, TypingUser[]>>({});
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [connected, setConnected] = useState(false);
  const [loadingConversations, setLoadingConversations] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);

  const activeConvRef = useRef<string | null>(null);
  activeConvRef.current = activeConversationId;
  const userRef = useRef<User | null>(user);
  userRef.current = user;
  const typingTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const upsertConversation = useCallback((incoming: Conversation) => {
    setConversations((prev) => {
      const idx = prev.findIndex((c) => c.id === incoming.id);
      if (idx === -1) {
        return sortConversations([incoming, ...prev]);
      }
      const next = [...prev];
      next[idx] = {
        ...incoming,
        unreadCount: activeConvRef.current === incoming.id ? 0 : incoming.unreadCount,
      };
      return sortConversations(next);
    });
  }, []);

  const removeConversation = useCallback((conversationId: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== conversationId));
    setMessagesByConv((prev) => {
      const copy = { ...prev };
      delete copy[conversationId];
      return copy;
    });
  }, []);

  const refreshConversations = useCallback(async () => {
    if (!token) return;
    setLoadingConversations(true);
    try {
      const { conversations: list } = await api.listConversations();
      setConversations(sortConversations(list));
    } catch {
      // Keep existing cached list
    } finally {
      setLoadingConversations(false);
    }
  }, [token]);

  const markConversationRead = useCallback((conversationId: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c))
    );
    const sock = socketManager.getSocket();
    if (sock?.connected) {
      sock.emit('message:read', { conversationId });
    } else {
      api.markRead(conversationId).catch(() => {});
    }
  }, []);

  const loadMessages = useCallback(async (conversationId: string, beforeId?: string) => {
    const { messages, hasMore } = await api.getMessages(conversationId, beforeId, 50);
    setHasMoreByConv((prev) => ({ ...prev, [conversationId]: hasMore }));
    setMessagesByConv((prev) => {
      const existing = prev[conversationId] || [];
      if (!beforeId) {
        // Merge any pending local messages not yet confirmed
        const pending = existing.filter((m) => m.pending);
        const byId = new Map(messages.map((m) => [m.id, m]));
        for (const p of pending) {
          if (!messages.some((m) => m.clientTempId && m.clientTempId === p.clientTempId)) {
            byId.set(p.id, p);
          }
        }
        return {
          ...prev,
          [conversationId]: Array.from(byId.values()).sort(
            (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
          ),
        };
      }
      const existingIds = new Set(existing.map((m) => m.id));
      const older = messages.filter((m) => !existingIds.has(m.id));
      return {
        ...prev,
        [conversationId]: [...older, ...existing],
      };
    });
  }, []);

  const applyPresence = useCallback((nextOnline: Set<string>, lastSeenMap?: Record<string, string>) => {
    setOnlineUserIds(new Set(nextOnline));
    setConversations((prev) =>
      prev.map((c) => ({
        ...c,
        participants: c.participants.map((p) => ({
          ...p,
          online: nextOnline.has(p.id),
          lastSeen: lastSeenMap?.[p.id] || p.lastSeen,
        })),
      }))
    );
  }, []);

  // Connect Socket.IO whenever session changes
  useEffect(() => {
    if (!user || !token) {
      socketManager.disconnect();
      setConversations([]);
      setMessagesByConv({});
      setTypingByConv({});
      setOnlineUserIds(new Set());
      setConnected(false);
      return;
    }

    refreshConversations();
    const socket = socketManager.connect(serverUrl, token);

    const onConnect = () => {
      setConnected(true);
      refreshConversations();
      if (activeConvRef.current) {
        markConversationRead(activeConvRef.current);
      }
    };

    const onDisconnect = () => setConnected(false);

    const onPresenceSnapshot = ({ onlineUserIds: ids }: { onlineUserIds: string[] }) => {
      applyPresence(new Set(ids));
    };

    const onPresenceUpdate = ({
      userId,
      online,
      lastSeen,
    }: {
      userId: string;
      online: boolean;
      lastSeen: string;
    }) => {
      setOnlineUserIds((prev) => {
        const next = new Set(prev);
        if (online) next.add(userId);
        else next.delete(userId);
        return next;
      });
      setConversations((prev) =>
        prev.map((c) => ({
          ...c,
          participants: c.participants.map((p) =>
            p.id === userId ? { ...p, online, lastSeen } : p
          ),
        }))
      );
    };

    const onUserUpdated = ({ user: updated }: { user: User }) => {
      if (updated.id === userRef.current?.id) {
        setUserLocal(updated);
      }
      setConversations((prev) =>
        prev.map((c) => ({
          ...c,
          participants: c.participants.map((p) => (p.id === updated.id ? updated : p)),
        }))
      );
    };

    const onConversationUpdated = ({ conversation }: { conversation: Conversation }) => {
      upsertConversation(conversation);
    };

    const onMessageNew = ({
      message,
      conversation,
    }: {
      message: Message;
      conversation?: Conversation;
    }) => {
      setMessagesByConv((prev) => {
        const existing = prev[message.conversationId] || [];
        // Replace optimistic message if clientTempId matches
        const withoutTemp = message.clientTempId
          ? existing.filter((m) => m.clientTempId !== message.clientTempId && m.id !== message.id)
          : existing.filter((m) => m.id !== message.id);
        return {
          ...prev,
          [message.conversationId]: [...withoutTemp, message],
        };
      });

      if (conversation) {
        upsertConversation(conversation);
      } else {
        setConversations((prev) =>
          sortConversations(
            prev.map((c) =>
              c.id === message.conversationId
                ? {
                    ...c,
                    lastMessage: message,
                    updatedAt: message.createdAt,
                    unreadCount:
                      activeConvRef.current === message.conversationId ||
                      message.senderId === userRef.current?.id
                        ? c.unreadCount
                        : c.unreadCount + 1,
                  }
                : c
            )
          )
        );
      }

      // Auto-clear typing state for sender
      setTypingByConv((prev) => {
        const list = prev[message.conversationId];
        if (!list) return prev;
        return {
          ...prev,
          [message.conversationId]: list.filter((t) => t.userId !== message.senderId),
        };
      });

      // Immediately mark as read if this conversation is open
      if (
        activeConvRef.current === message.conversationId &&
        message.senderId !== userRef.current?.id
      ) {
        socket.emit('message:read', {
          conversationId: message.conversationId,
          messageIds: [message.id],
        });
      }
    };

    const onMessageUpdated = ({
      conversationId,
      message,
    }: {
      conversationId: string;
      message: Message;
    }) => {
      setMessagesByConv((prev) => {
        const existing = prev[conversationId] || [];
        return {
          ...prev,
          [conversationId]: existing.map((m) => (m.id === message.id ? message : m)),
        };
      });
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId && c.lastMessage?.id === message.id
            ? { ...c, lastMessage: message }
            : c
        )
      );
    };

    const onMessageStatus = ({
      conversationId,
      messageIds,
      status,
      userId,
    }: {
      conversationId: string;
      messageIds: string[];
      status: 'delivered' | 'read';
      userId: string;
    }) => {
      const idSet = new Set(messageIds);
      setMessagesByConv((prev) => {
        const existing = prev[conversationId];
        if (!existing) return prev;
        return {
          ...prev,
          [conversationId]: existing.map((m) => {
            if (!idSet.has(m.id)) return m;
            const deliveredTo = m.deliveredTo.includes(userId)
              ? m.deliveredTo
              : [...m.deliveredTo, userId];
            const readBy =
              status === 'read' && !m.readBy.includes(userId) ? [...m.readBy, userId] : m.readBy;
            return { ...m, deliveredTo, readBy };
          }),
        };
      });

      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== conversationId || !c.lastMessage || !idSet.has(c.lastMessage.id)) {
            return c;
          }
          const lm = c.lastMessage;
          const deliveredTo = lm.deliveredTo.includes(userId)
            ? lm.deliveredTo
            : [...lm.deliveredTo, userId];
          const readBy =
            status === 'read' && !lm.readBy.includes(userId) ? [...lm.readBy, userId] : lm.readBy;
          return { ...c, lastMessage: { ...lm, deliveredTo, readBy } };
        })
      );
    };

    const onTypingUpdate = ({
      conversationId,
      userId,
      userName,
      isTyping,
    }: {
      conversationId: string;
      userId: string;
      userName: string;
      isTyping: boolean;
    }) => {
      const timerKey = `${conversationId}:${userId}`;
      if (typingTimersRef.current[timerKey]) {
        clearTimeout(typingTimersRef.current[timerKey]);
        delete typingTimersRef.current[timerKey];
      }

      setTypingByConv((prev) => {
        const list = prev[conversationId] || [];
        const filtered = list.filter((t) => t.userId !== userId);
        return {
          ...prev,
          [conversationId]: isTyping ? [...filtered, { userId, userName }] : filtered,
        };
      });

      if (isTyping) {
        typingTimersRef.current[timerKey] = setTimeout(() => {
          setTypingByConv((prev) => ({
            ...prev,
            [conversationId]: (prev[conversationId] || []).filter((t) => t.userId !== userId),
          }));
        }, 5000);
      }
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('presence:snapshot', onPresenceSnapshot);
    socket.on('presence:update', onPresenceUpdate);
    socket.on('user:updated', onUserUpdated);
    socket.on('conversation:updated', onConversationUpdated);
    socket.on('message:new', onMessageNew);
    socket.on('message:updated', onMessageUpdated);
    socket.on('message:status', onMessageStatus);
    socket.on('typing:update', onTypingUpdate);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('presence:snapshot', onPresenceSnapshot);
      socket.off('presence:update', onPresenceUpdate);
      socket.off('user:updated', onUserUpdated);
      socket.off('conversation:updated', onConversationUpdated);
      socket.off('message:new', onMessageNew);
      socket.off('message:updated', onMessageUpdated);
      socket.off('message:status', onMessageStatus);
      socket.off('typing:update', onTypingUpdate);
      Object.values(typingTimersRef.current).forEach(clearTimeout);
      typingTimersRef.current = {};
    };
  }, [user?.id, token, serverUrl]);

  const sendMessage = useCallback(
    async (
      conversationId: string,
      payload: {
        type?: 'text' | 'image' | 'file' | 'audio';
        text?: string;
        attachment?: Attachment | null;
        replyToId?: string | null;
      }
    ) => {
      if (!user) return;
      const clientTempId = `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const existingMsgs = messagesByConv[conversationId] || [];
      const replyTarget = payload.replyToId
        ? existingMsgs.find((m) => m.id === payload.replyToId)
        : null;

      const optimistic: Message = {
        id: clientTempId,
        clientTempId,
        conversationId,
        senderId: user.id,
        senderName: user.name,
        senderAvatarColor: user.avatarColor,
        senderAvatarUrl: user.avatarUrl,
        type: payload.type || 'text',
        text: payload.text || '',
        attachment: payload.attachment || null,
        replyToId: payload.replyToId || null,
        replyTo: replyTarget
          ? {
              id: replyTarget.id,
              senderId: replyTarget.senderId,
              senderName: replyTarget.senderName,
              type: replyTarget.type,
              text: replyTarget.text,
              attachmentName: replyTarget.attachment?.originalName || null,
            }
          : null,
        reactions: {},
        readBy: [user.id],
        deliveredTo: [user.id],
        deleted: false,
        pending: true,
        createdAt: new Date().toISOString(),
      };

      setMessagesByConv((prev) => ({
        ...prev,
        [conversationId]: [...(prev[conversationId] || []), optimistic],
      }));

      setConversations((prev) =>
        sortConversations(
          prev.map((c) =>
            c.id === conversationId
              ? { ...c, lastMessage: optimistic, updatedAt: optimistic.createdAt }
              : c
          )
        )
      );

      const socket = socketManager.getSocket();
      const deliverViaHttp = async () => {
        const { message } = await api.sendMessage(conversationId, { ...payload, clientTempId });
        setMessagesByConv((prev) => {
          const list = prev[conversationId] || [];
          const cleaned = list.filter((m) => m.clientTempId !== clientTempId && m.id !== message.id);
          return { ...prev, [conversationId]: [...cleaned, message] };
        });
      };

      try {
        if (socket?.connected) {
          await new Promise<void>((resolve, reject) => {
            socket
              .timeout(8000)
              .emit(
                'message:send',
                { conversationId, ...payload, clientTempId },
                (err: Error | null, res?: { ok: boolean; error?: string; message?: Message }) => {
                  if (err) {
                    reject(err);
                    return;
                  }
                  if (!res?.ok) {
                    reject(new Error(res?.error || 'Failed to send message'));
                    return;
                  }
                  resolve();
                }
              );
          });
        } else {
          await deliverViaHttp();
        }
      } catch {
        try {
          await deliverViaHttp();
        } catch {
          setMessagesByConv((prev) => ({
            ...prev,
            [conversationId]: (prev[conversationId] || []).map((m) =>
              m.clientTempId === clientTempId ? { ...m, pending: false, failed: true } : m
            ),
          }));
        }
      }
    },
    [user, messagesByConv]
  );

  const emitTyping = useCallback((conversationId: string, isTyping: boolean) => {
    const socket = socketManager.getSocket();
    if (!socket?.connected) return;
    socket.emit(isTyping ? 'typing:start' : 'typing:stop', { conversationId });
  }, []);

  const toggleReaction = useCallback(
    async (conversationId: string, messageId: string, emoji: string) => {
      const socket = socketManager.getSocket();
      if (socket?.connected) {
        socket.emit('message:react', { conversationId, messageId, emoji });
      } else {
        const { message } = await api.reactToMessage(conversationId, messageId, emoji);
        setMessagesByConv((prev) => ({
          ...prev,
          [conversationId]: (prev[conversationId] || []).map((m) =>
            m.id === message.id ? message : m
          ),
        }));
      }
    },
    []
  );

  const deleteMessage = useCallback(async (conversationId: string, messageId: string) => {
    const socket = socketManager.getSocket();
    if (socket?.connected) {
      socket.emit('message:delete', { conversationId, messageId });
    } else {
      const { message } = await api.deleteMessage(conversationId, messageId);
      setMessagesByConv((prev) => ({
        ...prev,
        [conversationId]: (prev[conversationId] || []).map((m) =>
          m.id === message.id ? message : m
        ),
      }));
    }
  }, []);

  const value = useMemo(
    () => ({
      conversations,
      messagesByConv,
      hasMoreByConv,
      typingByConv,
      onlineUserIds,
      connected,
      loadingConversations,
      activeConversationId,
      setActiveConversationId,
      refreshConversations,
      loadMessages,
      sendMessage,
      emitTyping,
      markConversationRead,
      toggleReaction,
      deleteMessage,
      upsertConversation,
      removeConversation,
    }),
    [
      conversations,
      messagesByConv,
      hasMoreByConv,
      typingByConv,
      onlineUserIds,
      connected,
      loadingConversations,
      activeConversationId,
      refreshConversations,
      loadMessages,
      sendMessage,
      emitTyping,
      markConversationRead,
      toggleReaction,
      deleteMessage,
      upsertConversation,
      removeConversation,
    ]
  );

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat() {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat must be used inside ChatProvider');
  return ctx;
}
