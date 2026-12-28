const { getDb, scheduleSave, createId, buildMessageDto, buildConversationDto, sanitizeUser } = require('./db');
const { verifyToken } = require('./auth');
const { isExpoPushToken, sendExpoPushNotifications } = require('./push');

const RING_TIMEOUT_MS = 45000;
const CALL_DISCONNECT_GRACE_MS = 30000;

function formatCallDuration(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

function setupSocket(io) {
  // Map<userId, Set<socketId>>
  const userSockets = new Map();
  // Map<callId, CallRecord>
  const activeCalls = new Map();
  // Map<userId, callId>
  const userActiveCall = new Map();

  function getOnlineUserIds() {
    return new Set(userSockets.keys());
  }

  function emitToUser(userId, event, payload) {
    const sockets = userSockets.get(userId);
    if (!sockets) return;
    for (const sid of sockets) {
      io.to(sid).emit(event, payload);
    }
  }

  function notifyConversationUpdated(conv) {
    const onlineSet = getOnlineUserIds();
    for (const pid of conv.participantIds) {
      emitToUser(pid, 'conversation:updated', {
        conversation: buildConversationDto(conv, pid, onlineSet),
      });
    }
  }

  function persistCallLogMessage({ conversationId, callerId, status, durationSec = 0 }) {
    const db = getDb();
    const conv = db.conversations.find((c) => c.id === conversationId);
    if (!conv) return;

    const now = new Date().toISOString();
    const label =
      status === 'completed'
        ? `Audio call • ${formatCallDuration(durationSec)}`
        : status === 'missed'
          ? 'Missed audio call'
          : status === 'declined'
            ? 'Declined audio call'
            : status === 'busy'
              ? 'Busy • No answer'
              : 'Canceled audio call';

    const onlineSet = getOnlineUserIds();
    const msg = {
      id: createId('msg'),
      conversationId: conv.id,
      senderId: callerId,
      type: 'call',
      text: label,
      attachment: null,
      callMeta: {
        media: 'audio',
        status,
        durationSec: Math.max(0, Math.floor(durationSec || 0)),
        callerId,
      },
      replyToId: null,
      reactions: {},
      readBy: [callerId],
      deliveredTo: conv.participantIds.filter((pid) => pid === callerId || onlineSet.has(pid)),
      deleted: false,
      createdAt: now,
    };

    db.messages.push(msg);
    conv.updatedAt = now;
    scheduleSave();

    const messageDto = buildMessageDto(msg, db);
    for (const pid of conv.participantIds) {
      emitToUser(pid, 'message:new', {
        message: messageDto,
        conversation: buildConversationDto(conv, pid, onlineSet),
      });
    }
  }

  function finalizeCall(callId, reason, endedByUserId) {
    const call = activeCalls.get(callId);
    if (!call) return null;

    if (call.ringTimer) {
      clearTimeout(call.ringTimer);
      call.ringTimer = null;
    }
    for (const timer of call.disconnectTimers.values()) {
      clearTimeout(timer);
    }
    call.disconnectTimers.clear();

    activeCalls.delete(callId);
    if (userActiveCall.get(call.callerId) === callId) {
      userActiveCall.delete(call.callerId);
    }
    if (userActiveCall.get(call.calleeId) === callId) {
      userActiveCall.delete(call.calleeId);
    }

    const durationSec = call.acceptedAt
      ? Math.max(1, Math.round((Date.now() - call.acceptedAt) / 1000))
      : 0;

    let logStatus = reason;
    if (call.acceptedAt) {
      logStatus = 'completed';
    } else if (reason === 'rejected' || reason === 'declined') {
      logStatus = 'declined';
    } else if (reason === 'missed' || reason === 'timeout') {
      logStatus = 'missed';
    } else if (reason === 'busy') {
      logStatus = 'busy';
    } else {
      logStatus = 'canceled';
    }

    const payload = {
      callId,
      conversationId: call.conversationId,
      byUserId: endedByUserId || null,
      reason: logStatus,
      durationSec,
    };

    emitToUser(call.callerId, 'call:ended', payload);
    emitToUser(call.calleeId, 'call:ended', payload);

    persistCallLogMessage({
      conversationId: call.conversationId,
      callerId: call.callerId,
      status: logStatus,
      durationSec,
    });

    return payload;
  }

  function persistAndBroadcastMessage({
    conversationId,
    senderId,
    type = 'text',
    text = '',
    attachment = null,
    replyToId = null,
    clientTempId = null,
  }) {
    const db = getDb();
    const conv = db.conversations.find((c) => c.id === conversationId);
    if (!conv || !conv.participantIds.includes(senderId)) {
      return { error: 'Conversation not found', status: 404 };
    }

    const allowedTypes = ['text', 'image', 'file', 'audio'];
    const msgType = allowedTypes.includes(type) ? type : 'text';
    const cleanText = String(text || '').trim().slice(0, 4000);

    if (msgType === 'text' && !cleanText) {
      return { error: 'Message text cannot be empty', status: 400 };
    }
    if (msgType !== 'text' && !attachment?.url) {
      return { error: 'Attachment URL is required for media messages', status: 400 };
    }

    const now = new Date().toISOString();
    const onlineSet = getOnlineUserIds();
    const deliveredTo = conv.participantIds.filter((pid) => pid === senderId || onlineSet.has(pid));

    const msg = {
      id: createId('msg'),
      conversationId: conv.id,
      senderId,
      type: msgType,
      text: cleanText,
      attachment: attachment
        ? {
            url: attachment.url,
            fileName: attachment.fileName || '',
            originalName: attachment.originalName || 'Attachment',
            mimeType: attachment.mimeType || 'application/octet-stream',
            size: Number(attachment.size) || 0,
            category: attachment.category || msgType,
            durationMs: attachment.durationMs ? Number(attachment.durationMs) : null,
            width: attachment.width ? Number(attachment.width) : null,
            height: attachment.height ? Number(attachment.height) : null,
          }
        : null,
      replyToId: replyToId || null,
      reactions: {},
      readBy: [senderId],
      deliveredTo,
      deleted: false,
      clientTempId: clientTempId || null,
      createdAt: now,
    };

    db.messages.push(msg);
    conv.updatedAt = now;
    scheduleSave();

    const messageDto = buildMessageDto(msg, db);

    for (const pid of conv.participantIds) {
      emitToUser(pid, 'message:new', {
        message: messageDto,
        conversation: buildConversationDto(conv, pid, onlineSet),
      });
    }

    return { message: messageDto };
  }

  function markMessagesRead(conversationId, userId, messageIds) {
    const db = getDb();
    const conv = db.conversations.find((c) => c.id === conversationId);
    if (!conv || !conv.participantIds.includes(userId)) {
      return { error: 'Conversation not found' };
    }

    const idFilter = Array.isArray(messageIds) && messageIds.length > 0 ? new Set(messageIds) : null;
    const updatedIds = [];

    for (const msg of db.messages) {
      if (msg.conversationId !== conversationId) continue;
      if (msg.senderId === userId) continue;
      if (idFilter && !idFilter.has(msg.id)) continue;

      if (!Array.isArray(msg.readBy)) msg.readBy = [msg.senderId];
      if (!Array.isArray(msg.deliveredTo)) msg.deliveredTo = [msg.senderId];

      let changed = false;
      if (!msg.deliveredTo.includes(userId)) {
        msg.deliveredTo.push(userId);
        changed = true;
      }
      if (!msg.readBy.includes(userId)) {
        msg.readBy.push(userId);
        changed = true;
      }
      if (changed) {
        updatedIds.push(msg.id);
      }
    }

    if (updatedIds.length > 0) {
      scheduleSave();
      const readAt = new Date().toISOString();
      for (const pid of conv.participantIds) {
        emitToUser(pid, 'message:status', {
          conversationId,
          messageIds: updatedIds,
          status: 'read',
          userId,
          readAt,
        });
      }
    }

    return { messageIds: updatedIds };
  }

  function toggleReaction(conversationId, messageId, userId, emoji) {
    const db = getDb();
    const conv = db.conversations.find((c) => c.id === conversationId);
    if (!conv || !conv.participantIds.includes(userId)) {
      return { error: 'Conversation not found', status: 404 };
    }
    const msg = db.messages.find((m) => m.id === messageId && m.conversationId === conversationId);
    if (!msg || msg.deleted) {
      return { error: 'Message not found', status: 404 };
    }
    if (!msg.reactions || typeof msg.reactions !== 'object') {
      msg.reactions = {};
    }
    const users = Array.isArray(msg.reactions[emoji]) ? [...msg.reactions[emoji]] : [];
    const existingIdx = users.indexOf(userId);
    if (existingIdx >= 0) {
      users.splice(existingIdx, 1);
      if (users.length === 0) {
        delete msg.reactions[emoji];
      } else {
        msg.reactions[emoji] = users;
      }
    } else {
      users.push(userId);
      msg.reactions[emoji] = users;
    }

    scheduleSave();
    const dto = buildMessageDto(msg, db);
    for (const pid of conv.participantIds) {
      emitToUser(pid, 'message:updated', { conversationId, message: dto });
    }
    return { message: dto };
  }

  function deleteMessage(conversationId, messageId, userId) {
    const db = getDb();
    const conv = db.conversations.find((c) => c.id === conversationId);
    if (!conv || !conv.participantIds.includes(userId)) {
      return { error: 'Conversation not found', status: 404 };
    }
    const msg = db.messages.find((m) => m.id === messageId && m.conversationId === conversationId);
    if (!msg) {
      return { error: 'Message not found', status: 404 };
    }
    if (msg.senderId !== userId) {
      return { error: 'You can only delete your own messages', status: 403 };
    }
    msg.deleted = true;
    msg.text = '';
    msg.attachment = null;
    msg.reactions = {};
    scheduleSave();

    const dto = buildMessageDto(msg, db);
    const onlineSet = getOnlineUserIds();
    for (const pid of conv.participantIds) {
      emitToUser(pid, 'message:updated', { conversationId, message: dto });
      emitToUser(pid, 'conversation:updated', {
        conversation: buildConversationDto(conv, pid, onlineSet),
      });
    }
    return { message: dto };
  }

  io.use((socket, next) => {
    const token =
      socket.handshake.auth?.token ||
      (typeof socket.handshake.query?.token === 'string' ? socket.handshake.query.token : null);
    if (!token) {
      return next(new Error('Unauthorized'));
    }
    const userId = verifyToken(token);
    if (!userId) {
      return next(new Error('Invalid token'));
    }
    const user = getDb().users.find((u) => u.id === userId);
    if (!user) {
      return next(new Error('User not found'));
    }
    socket.userId = user.id;
    socket.userName = user.name;
    return next();
  });

  io.on('connection', (socket) => {
    const { userId, userName } = socket;
    const db = getDb();

    let set = userSockets.get(userId);
    const wasOffline = !set || set.size === 0;
    if (!set) {
      set = new Set();
      userSockets.set(userId, set);
    }
    set.add(socket.id);

    const activeCallId = userActiveCall.get(userId);
    const activeCall = activeCalls.get(activeCallId);
    const disconnectTimer = activeCall?.disconnectTimers.get(userId);
    if (disconnectTimer) {
      clearTimeout(disconnectTimer);
      activeCall.disconnectTimers.delete(userId);
    }

    // Mark undelivered messages to this user as delivered
    const userConvs = db.conversations.filter((c) => c.participantIds.includes(userId));
    for (const conv of userConvs) {
      const deliveredIds = [];
      for (const msg of db.messages) {
        if (msg.conversationId !== conv.id || msg.senderId === userId) continue;
        if (!Array.isArray(msg.deliveredTo)) msg.deliveredTo = [msg.senderId];
        if (!msg.deliveredTo.includes(userId)) {
          msg.deliveredTo.push(userId);
          deliveredIds.push(msg.id);
        }
      }
      if (deliveredIds.length > 0) {
        scheduleSave();
        for (const pid of conv.participantIds) {
          emitToUser(pid, 'message:status', {
            conversationId: conv.id,
            messageIds: deliveredIds,
            status: 'delivered',
            userId,
          });
        }
      }
    }

    socket.emit('presence:snapshot', { onlineUserIds: Array.from(getOnlineUserIds()) });

    if (wasOffline) {
      io.emit('presence:update', {
        userId,
        online: true,
        lastSeen: new Date().toISOString(),
      });
    }

    socket.on('typing:start', ({ conversationId } = {}) => {
      const conv = getDb().conversations.find((c) => c.id === conversationId);
      if (!conv || !conv.participantIds.includes(userId)) return;
      for (const pid of conv.participantIds) {
        if (pid === userId) continue;
        emitToUser(pid, 'typing:update', {
          conversationId,
          userId,
          userName,
          isTyping: true,
        });
      }
    });

    socket.on('typing:stop', ({ conversationId } = {}) => {
      const conv = getDb().conversations.find((c) => c.id === conversationId);
      if (!conv || !conv.participantIds.includes(userId)) return;
      for (const pid of conv.participantIds) {
        if (pid === userId) continue;
        emitToUser(pid, 'typing:update', {
          conversationId,
          userId,
          userName,
          isTyping: false,
        });
      }
    });

    socket.on('message:send', (payload, ack) => {
      const result = persistAndBroadcastMessage({
        conversationId: payload?.conversationId,
        senderId: userId,
        type: payload?.type,
        text: payload?.text,
        attachment: payload?.attachment,
        replyToId: payload?.replyToId,
        clientTempId: payload?.clientTempId,
      });
      if (typeof ack === 'function') {
        ack(result.error ? { ok: false, error: result.error } : { ok: true, message: result.message });
      }
    });

    socket.on('message:read', ({ conversationId, messageIds } = {}) => {
      if (!conversationId) return;
      markMessagesRead(conversationId, userId, messageIds);
    });

    socket.on('message:react', ({ conversationId, messageId, emoji } = {}, ack) => {
      if (!conversationId || !messageId || !emoji) return;
      const result = toggleReaction(conversationId, messageId, userId, emoji);
      if (typeof ack === 'function') {
        ack(result.error ? { ok: false, error: result.error } : { ok: true, message: result.message });
      }
    });

    socket.on('message:delete', ({ conversationId, messageId } = {}, ack) => {
      if (!conversationId || !messageId) return;
      const result = deleteMessage(conversationId, messageId, userId);
      if (typeof ack === 'function') {
        ack(result.error ? { ok: false, error: result.error } : { ok: true, message: result.message });
      }
    });

    // =========================================================================
    // Real-time Audio Call Signaling (WebRTC Offer / Answer / ICE)
    // =========================================================================
    socket.on('call:initiate', ({ conversationId, targetUserId } = {}, ack) => {
      const reply = (obj) => typeof ack === 'function' && ack(obj);
      const dbNow = getDb();
      const conv = dbNow.conversations.find((c) => c.id === conversationId);
      if (!conv || !conv.participantIds.includes(userId)) {
        return reply({ ok: false, error: 'Conversation not found' });
      }

      const resolvedTargetId =
        targetUserId || conv.participantIds.find((pid) => pid !== userId);
      if (!resolvedTargetId || !conv.participantIds.includes(resolvedTargetId)) {
        return reply({ ok: false, error: 'Recipient not found in this conversation' });
      }

      const caller = dbNow.users.find((u) => u.id === userId);
      const callee = dbNow.users.find((u) => u.id === resolvedTargetId);
      if (!caller || !callee) {
        return reply({ ok: false, error: 'User not found' });
      }

      if (userActiveCall.has(userId)) {
        return reply({ ok: false, error: 'You are already on another call', busy: true });
      }

      const onlineSet = getOnlineUserIds();
      const pushTokens = Array.isArray(callee.pushTokens)
        ? Array.from(new Set(callee.pushTokens.filter(isExpoPushToken)))
        : [];
      const targetOnline = onlineSet.has(resolvedTargetId);
      if (!targetOnline && pushTokens.length === 0) {
        persistCallLogMessage({
          conversationId,
          callerId: userId,
          status: 'missed',
          durationSec: 0,
        });
        return reply({
          ok: false,
          error: `${callee.name} is offline right now`,
          offline: true,
        });
      }

      if (userActiveCall.has(resolvedTargetId)) {
        persistCallLogMessage({
          conversationId,
          callerId: userId,
          status: 'busy',
          durationSec: 0,
        });
        return reply({
          ok: false,
          error: `${callee.name} is currently busy on another call`,
          busy: true,
        });
      }

      const callId = createId('call');
      const callRecord = {
        id: callId,
        conversationId,
        callerId: userId,
        calleeId: resolvedTargetId,
        state: 'ringing',
        startedAt: Date.now(),
        acceptedAt: null,
        ringTimer: null,
        disconnectTimers: new Map(),
      };

      callRecord.ringTimer = setTimeout(() => {
        if (activeCalls.has(callId) && !callRecord.acceptedAt) {
          finalizeCall(callId, 'missed', null);
        }
      }, RING_TIMEOUT_MS);

      activeCalls.set(callId, callRecord);
      userActiveCall.set(userId, callId);
      userActiveCall.set(resolvedTargetId, callId);

      if (targetOnline) {
        emitToUser(resolvedTargetId, 'call:incoming', {
          callId,
          conversationId,
          caller: sanitizeUser(caller, onlineSet),
        });
      }

      if (pushTokens.length > 0) {
        const messages = pushTokens.map((pushToken) => ({
          to: pushToken,
          title: 'Incoming audio call',
          body: `${caller.name} is calling you`,
          sound: 'default',
          priority: 'high',
          channelId: 'incoming-calls',
          ttl: Math.ceil(RING_TIMEOUT_MS / 1000),
          data: { type: 'incoming_call', callId, conversationId },
        }));

        void sendExpoPushNotifications(messages)
          .then((tickets) => {
            const invalidTokens = new Set();
            tickets.forEach((ticket, index) => {
              if (ticket.status !== 'error') return;
              if (ticket.details?.error === 'DeviceNotRegistered') {
                invalidTokens.add(pushTokens[index]);
              } else {
                console.warn('[push] Expo rejected an incoming-call notification:', ticket.message);
              }
            });
            if (invalidTokens.size > 0) {
              callee.pushTokens = pushTokens.filter((pushToken) => !invalidTokens.has(pushToken));
              scheduleSave();
            }
          })
          .catch((err) => {
            console.warn('[push] Failed to deliver incoming-call notification:', err.message);
          });
      }

      emitToUser(userId, 'call:ringing', {
        callId,
        conversationId,
        callee: sanitizeUser(callee, onlineSet),
      });

      return reply({
        ok: true,
        callId,
        callee: sanitizeUser(callee, onlineSet),
      });
    });

    socket.on('call:accept', ({ callId } = {}, ack) => {
      const reply = (obj) => typeof ack === 'function' && ack(obj);
      const call = activeCalls.get(callId);
      if (!call || call.calleeId !== userId) {
        return reply({ ok: false, error: 'Call is no longer available' });
      }
      if (call.ringTimer) {
        clearTimeout(call.ringTimer);
        call.ringTimer = null;
      }
      call.state = 'connected';
      call.acceptedAt = Date.now();

      emitToUser(call.callerId, 'call:accepted', {
        callId,
        conversationId: call.conversationId,
        byUserId: userId,
      });
      emitToUser(call.calleeId, 'call:accepted', {
        callId,
        conversationId: call.conversationId,
        byUserId: userId,
      });
      return reply({ ok: true });
    });

    socket.on('call:reject', ({ callId, reason = 'declined' } = {}) => {
      const call = activeCalls.get(callId);
      if (!call || (call.calleeId !== userId && call.callerId !== userId)) return;
      finalizeCall(callId, reason, userId);
    });

    socket.on('call:end', ({ callId } = {}) => {
      const call = activeCalls.get(callId);
      if (!call || (call.calleeId !== userId && call.callerId !== userId)) return;
      finalizeCall(callId, call.acceptedAt ? 'completed' : 'canceled', userId);
    });

    socket.on('call:resume', ({ callId } = {}, ack) => {
      const call = activeCalls.get(callId);
      const isParticipant = call && (call.calleeId === userId || call.callerId === userId);
      if (typeof ack === 'function') {
        ack({ ok: Boolean(isParticipant) });
      }
    });

    socket.on('call:lookup', ({ callId } = {}, ack) => {
      const call = activeCalls.get(callId);
      if (!call || call.calleeId !== userId || call.acceptedAt) {
        if (typeof ack === 'function') ack({ ok: false });
        return;
      }

      const caller = getDb().users.find((user) => user.id === call.callerId);
      if (typeof ack === 'function') {
        ack(
          caller
            ? {
                ok: true,
                callId,
                conversationId: call.conversationId,
                caller: sanitizeUser(caller, getOnlineUserIds()),
              }
            : { ok: false }
        );
      }
    });

    socket.on('call:offer', ({ callId, sdp } = {}) => {
      const call = activeCalls.get(callId);
      if (!call || !sdp) return;
      const peerId = call.callerId === userId ? call.calleeId : call.callerId;
      emitToUser(peerId, 'call:offer', { callId, fromUserId: userId, sdp });
    });

    socket.on('call:answer', ({ callId, sdp } = {}) => {
      const call = activeCalls.get(callId);
      if (!call || !sdp) return;
      const peerId = call.callerId === userId ? call.calleeId : call.callerId;
      emitToUser(peerId, 'call:answer', { callId, fromUserId: userId, sdp });
    });

    socket.on('call:ice-restart-request', ({ callId } = {}) => {
      const call = activeCalls.get(callId);
      if (!call || call.calleeId !== userId) return;
      emitToUser(call.callerId, 'call:ice-restart-request', { callId });
    });

    socket.on('call:ice-candidate', ({ callId, candidate } = {}) => {
      const call = activeCalls.get(callId);
      if (!call || !candidate) return;
      const peerId = call.callerId === userId ? call.calleeId : call.callerId;
      emitToUser(peerId, 'call:ice-candidate', { callId, fromUserId: userId, candidate });
    });

    socket.on('call:mute-state', ({ callId, muted } = {}) => {
      const call = activeCalls.get(callId);
      if (!call) return;
      const peerId = call.callerId === userId ? call.calleeId : call.callerId;
      emitToUser(peerId, 'call:mute-state', { callId, userId, muted: Boolean(muted) });
    });

    socket.on('disconnect', () => {
      const s = userSockets.get(userId);
      if (s) {
        s.delete(socket.id);
        if (s.size === 0) {
          userSockets.delete(userId);

          // Give established calls a short window to survive a brief Socket.IO reconnect.
          const activeCallId = userActiveCall.get(userId);
          if (activeCallId) {
            const call = activeCalls.get(activeCallId);
            if (call && call.acceptedAt) {
              const disconnectTimer = setTimeout(() => {
                call.disconnectTimers.delete(userId);
                if (!userSockets.has(userId)) {
                  finalizeCall(activeCallId, 'ended', userId);
                }
              }, CALL_DISCONNECT_GRACE_MS);
              call.disconnectTimers.set(userId, disconnectTimer);
            } else if (call) {
              finalizeCall(activeCallId, 'ended', userId);
            }
          }

          const now = new Date().toISOString();
          const user = getDb().users.find((u) => u.id === userId);
          if (user) {
            user.lastSeen = now;
            scheduleSave();
          }
          io.emit('presence:update', {
            userId,
            online: false,
            lastSeen: now,
          });
        }
      }
    });
  });

  return {
    getOnlineUserIds,
    notifyConversationUpdated,
    persistAndBroadcastMessage,
    markMessagesRead,
    toggleReaction,
    deleteMessage,
  };
}

module.exports = { setupSocket };
