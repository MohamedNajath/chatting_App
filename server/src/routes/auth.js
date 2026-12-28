const express = require('express');
const { getDb, scheduleSave, createId, sanitizeUser } = require('../db');
const { hashPassword, verifyPassword, signToken, requireAuth } = require('../auth');
const { AVATAR_COLORS } = require('../config');
const { isExpoPushToken } = require('../push');

function createAuthRouter(getOnlineUserIds) {
  const router = express.Router();

  router.post('/register', (req, res) => {
    const db = getDb();
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const bio = String(req.body?.bio || '').trim().slice(0, 140);

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Name must be at least 2 characters' });
    }
    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }
    if (!password || password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }
    if (db.users.some((u) => u.email === email)) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const baseUsername = email.split('@')[0].replace(/[^a-z0-9_]/g, '') || 'user';
    let username = baseUsername;
    let suffix = 1;
    while (db.users.some((u) => u.username === username)) {
      username = `${baseUsername}${suffix++}`;
    }

    const now = new Date().toISOString();
    const user = {
      id: createId('usr'),
      name,
      username,
      email,
      passwordHash: hashPassword(password),
      bio: bio || 'Hey there! I am using PulseChat.',
      avatarColor: AVATAR_COLORS[db.users.length % AVATAR_COLORS.length],
      avatarUrl: null,
      lastSeen: now,
      createdAt: now,
    };

    db.users.push(user);

    // Add newcomer to the default community group so their inbox immediately feels alive
    const welcomeGroup = db.conversations.find((c) => c.id === 'conv_group_builders');
    if (welcomeGroup && !welcomeGroup.participantIds.includes(user.id)) {
      welcomeGroup.participantIds.push(user.id);
      welcomeGroup.updatedAt = now;
    }

    scheduleSave();
    const token = signToken(user.id);
    return res.status(201).json({
      token,
      user: sanitizeUser(user, getOnlineUserIds()),
    });
  });

  router.post('/login', (req, res) => {
    const db = getDb();
    const identifier = String(req.body?.email || req.body?.username || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!identifier || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = db.users.find((u) => u.email === identifier || u.username === identifier);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    user.lastSeen = new Date().toISOString();
    scheduleSave();
    const token = signToken(user.id);
    return res.json({
      token,
      user: sanitizeUser(user, getOnlineUserIds()),
    });
  });

  router.get('/me', requireAuth, (req, res) => {
    return res.json({ user: sanitizeUser(req.user, getOnlineUserIds()) });
  });

  router.patch('/profile', requireAuth, (req, res) => {
    const user = req.user;
    if (typeof req.body?.name === 'string') {
      const name = req.body.name.trim();
      if (name.length < 2) {
        return res.status(400).json({ error: 'Display name must be at least 2 characters' });
      }
      user.name = name.slice(0, 60);
    }
    if (typeof req.body?.bio === 'string') {
      user.bio = req.body.bio.trim().slice(0, 140);
    }
    if (typeof req.body?.avatarUrl === 'string' || req.body?.avatarUrl === null) {
      user.avatarUrl = req.body.avatarUrl;
    }
    if (typeof req.body?.avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(req.body.avatarColor)) {
      user.avatarColor = req.body.avatarColor;
    }

    scheduleSave();
    const sanitized = sanitizeUser(user, getOnlineUserIds());
    const io = req.app.get('io');
    if (io) {
      io.emit('user:updated', { user: sanitized });
    }
    return res.json({ user: sanitized });
  });

  router.post('/push-token', requireAuth, (req, res) => {
    const pushToken = req.body?.pushToken;
    if (!isExpoPushToken(pushToken)) {
      return res.status(400).json({ error: 'A valid Expo push token is required' });
    }

    const db = getDb();
    for (const user of db.users) {
      if (user.id !== req.userId && Array.isArray(user.pushTokens)) {
        user.pushTokens = user.pushTokens.filter((token) => token !== pushToken);
      }
    }

    const user = req.user;
    const pushTokens = Array.isArray(user.pushTokens) ? user.pushTokens : [];
    user.pushTokens = pushTokens.filter((token) => token !== pushToken);
    user.pushTokens.push(pushToken);
    if (user.pushTokens.length > 10) {
      user.pushTokens.splice(0, user.pushTokens.length - 10);
    }
    scheduleSave();
    return res.json({ ok: true });
  });

  router.delete('/push-token', requireAuth, (req, res) => {
    const pushToken = req.body?.pushToken;
    if (!isExpoPushToken(pushToken)) {
      return res.status(400).json({ error: 'A valid Expo push token is required' });
    }

    const user = req.user;
    if (Array.isArray(user.pushTokens)) {
      user.pushTokens = user.pushTokens.filter((token) => token !== pushToken);
      scheduleSave();
    }
    return res.json({ ok: true });
  });

  return router;
}

module.exports = { createAuthRouter };
