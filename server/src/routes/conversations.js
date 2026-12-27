const express = require('express');
const {
  getDb,
  scheduleSave,
  createId,
  buildConversationDto,
  buildMessageDto,
} = require('../db');
const { requireAuth } = require('../auth');
const { AVATAR_COLORS } = require('../config');

function createConversationsRouter(getOnlineUserIds, helpers) {
  const router = express.Router();

  router.get('/', requireAuth, (req, res) => {
    const db = getDb();
    const onlineSet = getOnlineUserIds();
    const list = db.conversations
      .filter((c) => c.participantIds.includes(req.userId))
      .map((c) => buildConversationDto(c, req.userId, onlineSet))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

    return res.json({ conversations: list });
  });

  router.post('/direct', requireAuth, (req, res) => {
    const db = getDb();
    const targetUserId = String(req.body?.targetUserId || '').trim();
    if (!targetUserId || targetUserId === req.userId) {
      return res.status(400).json({ error: 'Valid targetUserId is required' });
    }
    const target = db.users.find((u) => u.id === targetUserId);
    if (!target) {
      return res.status(404).json({ error: 'User not found' });
    }

    let conv = db.conversations.find(
      (c) =>
        c.type === 'direct' &&
        c.participantIds.length === 2 &&
        c.participantIds.includes(req.userId) &&
        c.participantIds.includes(targetUserId)
    );

    if (!conv) {
      const now = new Date().toISOString();
      conv = {
        id: createId('conv'),
        type: 'direct',
        name: null,
        description: '',
        avatarColor: target.avatarColor || '#2563EB',
        participantIds: [req.userId, targetUserId],
        createdBy: req.userId,
        createdAt: now,
        updatedAt: now,
      };
      db.conversations.push(conv);
      scheduleSave();
      helpers.notifyConversationUpdated(conv);
    }

    return res.status(201).json({
      conversation: buildConversationDto(conv, req.userId, getOnlineUserIds()),
    });
  });

  router.post('/group', requireAuth, (req, res) => {
    const db = getDb();
    const name = String(req.body?.name || '').trim();
    const description = String(req.body?.description || '').trim().slice(0, 200);
    const rawMembers = Array.isArray(req.body?.memberIds) ? req.body.memberIds : [];

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Group name must be at least 2 characters' });
    }

    const validIds = [...new Set([req.userId, ...rawMembers])].filter((id) =>
      db.users.some((u) => u.id === id)
    );

    if (validIds.length < 2) {
      return res.status(400).json({ error: 'Select at least 1 other member for a group chat' });
    }

    const now = new Date().toISOString();
    const conv = {
      id: createId('conv'),
      type: 'group',
      name: name.slice(0, 60),
      description,
      avatarColor:
        typeof req.body?.avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(req.body.avatarColor)
          ? req.body.avatarColor
          : AVATAR_COLORS[db.conversations.length % AVATAR_COLORS.length],
      participantIds: validIds,
      createdBy: req.userId,
      createdAt: now,
      updatedAt: now,
    };

    db.conversations.push(conv);

    // Add subtle system message announcing group creation
    const sysMsg = {
      id: createId('msg'),
      conversationId: conv.id,
      senderId: req.userId,
      type: 'system',
      text: `${req.user.name} created group "${conv.name}"`,
      attachment: null,
      replyToId: null,
      reactions: {},
      readBy: [req.userId],
      deliveredTo: [req.userId],
      deleted: false,
      createdAt: now,
    };
    db.messages.push(sysMsg);
    scheduleSave();

    helpers.notifyConversationUpdated(conv);

    return res.status(201).json({
      conversation: buildConversationDto(conv, req.userId, getOnlineUserIds()),
    });
  });

  router.get('/:id', requireAuth, (req, res) => {
    const db = getDb();
    const conv = db.conversations.find((c) => c.id === req.params.id);
    if (!conv || !conv.participantIds.includes(req.userId)) {
      return res.status(404).json({ error: 'Conversation not found' });
    }
    return res.json({
      conversation: buildConversationDto(conv, req.userId, getOnlineUserIds()),
    });
  });

  router.patch('/:id', requireAuth, (req, res) => {
    const db = getDb();
    const conv = db.conversations.find((c) => c.id === req.params.id);
    if (!conv || !conv.participantIds.includes(req.userId)) {
      return res.status(404).json({ error: 'Conversation not found' });
    }
    if (conv.type !== 'group') {
      return res.status(400).json({ error: 'Only group conversations can be edited' });
    }
    if (typeof req.body?.name === 'string' && req.body.name.trim().length >= 2) {
      conv.name = req.body.name.trim().slice(0, 60);
    }
    if (typeof req.body?.description === 'string') {
      conv.description = req.body.description.trim().slice(0, 200);
    }
    if (Array.isArray(req.body?.addMemberIds)) {
      for (const mid of req.body.addMemberIds) {
        if (db.users.some((u) => u.id === mid) && !conv.participantIds.includes(mid)) {
          conv.participantIds.push(mid);
        }
      }
    }
    conv.updatedAt = new Date().toISOString();
    scheduleSave();
    helpers.notifyConversationUpdated(conv);

    return res.json({
      conversation: buildConversationDto(conv, req.userId, getOnlineUserIds()),
    });
  });

  router.post('/:id/leave', requireAuth, (req, res) => {
    const db = getDb();
    const conv = db.conversations.find((c) => c.id === req.params.id);
    if (!conv || !conv.participantIds.includes(req.userId)) {
      return res.status(404).json({ error: 'Conversation not found' });
    }
    if (conv.type !== 'group') {
      return res.status(400).json({ error: 'Cannot leave a direct chat' });
    }
    conv.participantIds = conv.participantIds.filter((id) => id !== req.userId);
    const now = new Date().toISOString();
    conv.updatedAt = now;
    db.messages.push({
      id: createId('msg'),
      conversationId: conv.id,
      senderId: req.userId,
      type: 'system',
      text: `${req.user.name} left the group`,
      attachment: null,
      replyToId: null,
      reactions: {},
      readBy: [req.userId],
      deliveredTo: [req.userId],
      deleted: false,
      createdAt: now,
    });
    scheduleSave();
    helpers.notifyConversationUpdated(conv);
    return res.json({ ok: true });
  });

  router.get('/:id/messages', requireAuth, (req, res) => {
    const db = getDb();
    const conv = db.conversations.find((c) => c.id === req.params.id);
    if (!conv || !conv.participantIds.includes(req.userId)) {
      return res.status(404).json({ error: 'Conversation not found' });
    }

    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const beforeId = String(req.query.before || '').trim();

    let allMsgs = db.messages.filter((m) => m.conversationId === conv.id);
    if (beforeId) {
      const idx = allMsgs.findIndex((m) => m.id === beforeId);
      if (idx >= 0) {
        allMsgs = allMsgs.slice(0, idx);
      }
    }

    const hasMore = allMsgs.length > limit;
    const slice = hasMore ? allMsgs.slice(allMsgs.length - limit) : allMsgs;

    return res.json({
      messages: slice.map((m) => buildMessageDto(m, db)),
      hasMore,
      oldestId: slice.length > 0 ? slice[0].id : null,
    });
  });

  router.post('/:id/messages', requireAuth, (req, res) => {
    const result = helpers.persistAndBroadcastMessage({
      conversationId: req.params.id,
      senderId: req.userId,
      type: req.body?.type,
      text: req.body?.text,
      attachment: req.body?.attachment,
      replyToId: req.body?.replyToId,
      clientTempId: req.body?.clientTempId,
    });
    if (result.error) {
      return res.status(result.status || 400).json({ error: result.error });
    }
    return res.status(201).json({ message: result.message });
  });

  router.post('/:id/read', requireAuth, (req, res) => {
    const result = helpers.markMessagesRead(req.params.id, req.userId, req.body?.messageIds);
    if (result.error) {
      return res.status(404).json({ error: result.error });
    }
    return res.json({ ok: true, messageIds: result.messageIds });
  });

  router.post('/:id/messages/:messageId/react', requireAuth, (req, res) => {
    const emoji = String(req.body?.emoji || '').trim();
    if (!emoji) {
      return res.status(400).json({ error: 'Emoji is required' });
    }
    const result = helpers.toggleReaction(req.params.id, req.params.messageId, req.userId, emoji);
    if (result.error) {
      return res.status(result.status || 404).json({ error: result.error });
    }
    return res.json({ message: result.message });
  });

  router.delete('/:id/messages/:messageId', requireAuth, (req, res) => {
    const result = helpers.deleteMessage(req.params.id, req.params.messageId, req.userId);
    if (result.error) {
      return res.status(result.status || 404).json({ error: result.error });
    }
    return res.json({ message: result.message });
  });

  return router;
}

module.exports = { createConversationsRouter };
