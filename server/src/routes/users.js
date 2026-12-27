const express = require('express');
const { getDb, sanitizeUser } = require('../db');
const { requireAuth } = require('../auth');

function createUsersRouter(getOnlineUserIds) {
  const router = express.Router();

  router.get('/', requireAuth, (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const onlineSet = getOnlineUserIds();
    const users = getDb()
      .users.filter((u) => u.id !== req.userId)
      .filter((u) => {
        if (!q) return true;
        return (
          u.name.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q)
        );
      })
      .map((u) => sanitizeUser(u, onlineSet))
      .sort((a, b) => {
        if (a.online !== b.online) return a.online ? -1 : 1;
        return a.name.localeCompare(b.name);
      });

    return res.json({ users });
  });

  return router;
}

module.exports = { createUsersRouter };
