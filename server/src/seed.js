const { getDb, persistNow, createId } = require('./db');
const { hashPassword } = require('./auth');

function minutesAgo(mins) {
  return new Date(Date.now() - mins * 60 * 1000).toISOString();
}

function seedIfEmpty() {
  const db = getDb();
  if (db.users.length > 0) return;

  const passwordHash = hashPassword('password123');

  const alex = {
    id: 'usr_alex',
    name: 'Alex Rivera',
    username: 'alex',
    email: 'alex@pulsechat.app',
    passwordHash,
    bio: 'Building ultra-responsive Android apps',
    avatarColor: '#2563EB',
    avatarUrl: null,
    lastSeen: minutesAgo(2),
    createdAt: minutesAgo(1440),
  };

  const maya = {
    id: 'usr_maya',
    name: 'Maya Lin',
    username: 'maya',
    email: 'maya@pulsechat.app',
    passwordHash,
    bio: 'UI/UX designer • Coffee & photography',
    avatarColor: '#DB2777',
    avatarUrl: null,
    lastSeen: minutesAgo(5),
    createdAt: minutesAgo(1400),
  };

  const omar = {
    id: 'usr_omar',
    name: 'Omar Hassan',
    username: 'omar',
    email: 'omar@pulsechat.app',
    passwordHash,
    bio: 'Real-time systems & Socket.IO enthusiast',
    avatarColor: '#0D9488',
    avatarUrl: null,
    lastSeen: minutesAgo(18),
    createdAt: minutesAgo(1350),
  };

  const elena = {
    id: 'usr_elena',
    name: 'Elena Petrova',
    username: 'elena',
    email: 'elena@pulsechat.app',
    passwordHash,
    bio: 'Music, travel & weekend hikes',
    avatarColor: '#7C3AED',
    avatarUrl: null,
    lastSeen: minutesAgo(45),
    createdAt: minutesAgo(1300),
  };

  db.users.push(alex, maya, omar, elena);

  const dmMaya = {
    id: 'conv_alex_maya',
    type: 'direct',
    name: null,
    description: '',
    avatarColor: '#DB2777',
    participantIds: [alex.id, maya.id],
    createdBy: maya.id,
    createdAt: minutesAgo(320),
    updatedAt: minutesAgo(4),
  };

  const dmOmar = {
    id: 'conv_alex_omar',
    type: 'direct',
    name: null,
    description: '',
    avatarColor: '#0D9488',
    participantIds: [alex.id, omar.id],
    createdBy: omar.id,
    createdAt: minutesAgo(500),
    updatedAt: minutesAgo(42),
  };

  const groupBuilders = {
    id: 'conv_group_builders',
    type: 'group',
    name: 'Android Builders Lab',
    description: 'Design reviews, Expo builds, and quick standups.',
    avatarColor: '#4F46E5',
    participantIds: [alex.id, maya.id, omar.id, elena.id],
    createdBy: alex.id,
    createdAt: minutesAgo(720),
    updatedAt: minutesAgo(12),
  };

  db.conversations.push(dmMaya, groupBuilders, dmOmar);

  const m1 = {
    id: createId('msg'),
    conversationId: dmMaya.id,
    senderId: maya.id,
    type: 'text',
    text: 'Hey Alex! Just tested the new Android layout on my Pixel — the animations feel super snappy!',
    attachment: null,
    replyToId: null,
    reactions: { '🔥': [alex.id] },
    readBy: [maya.id, alex.id],
    deliveredTo: [maya.id, alex.id],
    deleted: false,
    createdAt: minutesAgo(35),
  };

  const m2 = {
    id: createId('msg'),
    conversationId: dmMaya.id,
    senderId: alex.id,
    type: 'text',
    text: 'Awesome! I also added keyboard-aware scrolling, dark mode, and voice note recording.',
    attachment: null,
    replyToId: m1.id,
    reactions: { '❤️': [maya.id] },
    readBy: [alex.id, maya.id],
    deliveredTo: [alex.id, maya.id],
    deleted: false,
    createdAt: minutesAgo(28),
  };

  const m3 = {
    id: createId('msg'),
    conversationId: dmMaya.id,
    senderId: maya.id,
    type: 'text',
    text: 'Try long-pressing any message to drop an emoji reaction or reply. Looks so clean in dark mode too!',
    attachment: null,
    replyToId: null,
    reactions: {},
    readBy: [maya.id],
    deliveredTo: [maya.id, alex.id],
    deleted: false,
    createdAt: minutesAgo(4),
  };

  const g1 = {
    id: createId('msg'),
    conversationId: groupBuilders.id,
    senderId: omar.id,
    type: 'text',
    text: 'Socket.IO presence & typing indicators are live on the backend. Latency is under 20ms locally!',
    attachment: null,
    replyToId: null,
    reactions: { '🚀': [alex.id, maya.id, elena.id] },
    readBy: [omar.id, alex.id, maya.id, elena.id],
    deliveredTo: [omar.id, alex.id, maya.id, elena.id],
    deleted: false,
    createdAt: minutesAgo(95),
  };

  const g2 = {
    id: createId('msg'),
    conversationId: groupBuilders.id,
    senderId: elena.id,
    type: 'text',
    text: 'Can we share screenshots, PDFs, and quick voice notes directly from the composer?',
    attachment: null,
    replyToId: null,
    reactions: {},
    readBy: [elena.id, alex.id, maya.id, omar.id],
    deliveredTo: [elena.id, alex.id, maya.id, omar.id],
    deleted: false,
    createdAt: minutesAgo(50),
  };

  const g3 = {
    id: createId('msg'),
    conversationId: groupBuilders.id,
    senderId: alex.id,
    type: 'text',
    text: 'Yep! Tap the attachment icon for photos/camera/files, or hold/tap the mic for voice messages.',
    attachment: null,
    replyToId: g2.id,
    reactions: { '👍': [elena.id, omar.id] },
    readBy: [alex.id, elena.id, maya.id, omar.id],
    deliveredTo: [alex.id, elena.id, maya.id, omar.id],
    deleted: false,
    createdAt: minutesAgo(12),
  };

  const o1 = {
    id: createId('msg'),
    conversationId: dmOmar.id,
    senderId: omar.id,
    type: 'text',
    text: 'Ping me once you spin up Expo on Android — I can send a test voice note right away.',
    attachment: null,
    replyToId: null,
    reactions: {},
    readBy: [omar.id],
    deliveredTo: [omar.id, alex.id],
    deleted: false,
    createdAt: minutesAgo(42),
  };

  db.messages.push(m1, m2, m3, g1, g2, g3, o1);
  persistNow();
  console.log('[seed] Created demo users (password: password123) and starter conversations');
}

module.exports = { seedIfEmpty };
