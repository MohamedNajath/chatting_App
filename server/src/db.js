
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DATA_DIR, DB_FILE, UPLOAD_DIR } = require('./config');

const DEFAULT_DB = {
  users: [],
  conversations: [],
  messages: [],
};

let state = null;
let saveTimer = null;

// Create required directories
function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  }
}

// Load database from JSON file
function loadDb() {
  ensureDirs();

  if (!fs.existsSync(DB_FILE)) {
    state = structuredClone(DEFAULT_DB);
    persistNow();
    return state;
  }

  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw);

    state = {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      conversations: Array.isArray(parsed.conversations)
        ? parsed.conversations
        : [],
      messages: Array.isArray(parsed.messages)
        ? parsed.messages
        : [],
    };

    console.log('[db] Database loaded successfully.');
  } catch (err) {
    console.error('[db] Failed to load db.json:', err.message);

    state = structuredClone(DEFAULT_DB);
    persistNow();
  }

  return state;
}

// Get database state
function getDb() {
  if (!state) {
    loadDb();
  }

  return state;
}

// Save database immediately
function persistNow() {
  ensureDirs();

  const tmpPath = path.join(
    DATA_DIR,
    `db.${crypto.randomBytes(4).toString('hex')}.tmp`
  );

  fs.writeFileSync(
    tmpPath,
    JSON.stringify(state || DEFAULT_DB, null, 2),
    'utf8'
  );

  fs.renameSync(tmpPath, DB_FILE);
}

// Schedule database save
function scheduleSave() {
  if (saveTimer) return;

  saveTimer = setTimeout(() => {
    saveTimer = null;

    try {
      persistNow();
    } catch (err) {
      console.error('[db] Persist error:', err.message);
    }
  }, 120);
}

// Generate unique ID
function createId(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

// Convert user object into safe response data
function sanitizeUser(user, onlineSet) {
  if (!user) return null;

  const isOnline = onlineSet ? onlineSet.has(user.id) : false;

  return {
    id: user.id,
    name: user.name,
    username: user.username,
    email: user.email,
    bio: user.bio || '',
    avatarUrl: user.avatarUrl || null,
    avatarColor: user.avatarColor || '#2563EB',
    lastSeen: isOnline
      ? new Date().toISOString()
      : user.lastSeen || user.createdAt,
    online: isOnline,
    createdAt: user.createdAt,
  };
}

// Build message response object
function buildMessageDto(msg, db) {
  if (!msg) return null;

  const sender = db.users.find((u) => u.id === msg.senderId);

  let replyTo = null;

  if (msg.replyToId) {
    const parent = db.messages.find((m) => m.id === msg.replyToId);

    if (parent) {
      const parentSender = db.users.find(
        (u) => u.id === parent.senderId
      );

      replyTo = {
        id: parent.id,
        senderId: parent.senderId,
        senderName: parentSender ? parentSender.name : 'Unknown',
        type: parent.deleted ? 'text' : parent.type,
        text: parent.deleted
          ? 'This message was deleted'
          : parent.text || '',
        attachmentName: parent.deleted
          ? null
          : parent.attachment?.originalName || null,
      };
    }
  }

  return {
    id: msg.id,
    conversationId: msg.conversationId,
    senderId: msg.senderId,
    senderName: sender ? sender.name : 'Unknown',
    senderAvatarColor: sender
      ? sender.avatarColor
      : '#64748B',
    senderAvatarUrl: sender ? sender.avatarUrl : null,
    type: msg.type || 'text',
    text: msg.deleted
      ? 'This message was deleted'
      : msg.text || '',
    attachment: msg.deleted ? null : msg.attachment || null,
    callMeta: msg.callMeta || null,
    replyToId: msg.replyToId || null,
    replyTo,
    reactions: msg.deleted ? {} : msg.reactions || {},
    readBy: Array.isArray(msg.readBy)
      ? msg.readBy
      : [msg.senderId],
    deliveredTo: Array.isArray(msg.deliveredTo)
      ? msg.deliveredTo
      : [msg.senderId],
    deleted: Boolean(msg.deleted),
    clientTempId: msg.clientTempId || null,
    createdAt: msg.createdAt,
  };
}

// Build conversation response object
function buildConversationDto(
  conv,
  currentUserId,
  onlineSet
) {
  const db = getDb();

  const participants = conv.participantIds
    .map((pid) => db.users.find((u) => u.id === pid))
    .filter(Boolean)
    .map((u) => sanitizeUser(u, onlineSet));

  const convMessages = db.messages.filter(
    (m) => m.conversationId === conv.id
  );

  const lastMsg =
    convMessages.length > 0
      ? convMessages[convMessages.length - 1]
      : null;

  const unreadCount = convMessages.reduce((count, m) => {
    if (m.senderId === currentUserId) return count;

    const readBy = Array.isArray(m.readBy)
      ? m.readBy
      : [];

    return readBy.includes(currentUserId)
      ? count
      : count + 1;
  }, 0);

  return {
    id: conv.id,
    type: conv.type,
    name: conv.name || null,
    description: conv.description || '',
    avatarColor: conv.avatarColor || '#0D9488',
    avatarUrl: conv.avatarUrl || null,
    participantIds: conv.participantIds,
    participants,
    createdBy: conv.createdBy || null,
    lastMessage: lastMsg
      ? buildMessageDto(lastMsg, db)
      : null,
    unreadCount,
    updatedAt: lastMsg
      ? lastMsg.createdAt
      : conv.updatedAt || conv.createdAt,
    createdAt: conv.createdAt,
  };
}

module.exports = {
  loadDb,
  getDb,
  persistNow,
  scheduleSave,
  createId,
  sanitizeUser,
  buildMessageDto,
  buildConversationDto,
};
