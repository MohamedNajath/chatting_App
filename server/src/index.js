const http = require('http');
const express = require('express');
const cors = require('cors');
const os = require('os');
const { Server } = require('socket.io');

const { PORT, HOST, UPLOAD_DIR } = require('./config');
const { loadDb } = require('./db');
const { seedIfEmpty } = require('./seed');
const { setupSocket } = require('./socket');
const { createAuthRouter } = require('./routes/auth');
const { createUsersRouter } = require('./routes/users');
const { createConversationsRouter } = require('./routes/conversations');
const { createUploadRouter } = require('./routes/upload');

loadDb();
seedIfEmpty();

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  },
  pingInterval: 20000,
  pingTimeout: 20000,
});

app.set('io', io);

app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));

app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d' }));

const socketHelpers = setupSocket(io);

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'pulsechat-server',
    version: '1.1.0',
    features: ['messaging', 'media', 'voice-notes', 'audio-calls'],
    uptimeSec: Math.round(process.uptime()),
    onlineCount: socketHelpers.getOnlineUserIds().size,
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/config/ice', async (_req, res) => {
  const iceServers = [
    {
      urls: [
        'stun:stun.l.google.com:19302',
        'stun:stun1.l.google.com:19302',
        'stun:stun2.l.google.com:19302',
      ],
    },
  ];

  // Option A: Fetch fresh short-lived TURN credentials (including turns:443 TLS) from Metered.ca
  if (process.env.METERED_TURN_DOMAIN && process.env.METERED_TURN_API_KEY) {
    try {
      const domain = process.env.METERED_TURN_DOMAIN.replace(/^https?:\/\//, '').replace(/\/+$/, '');
      const apiKey = encodeURIComponent(process.env.METERED_TURN_API_KEY);
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);
      const meteredRes = await fetch(
        `https://${domain}/api/v1/turn/credentials?apiKey=${apiKey}`,
        { signal: controller.signal }
      );
      clearTimeout(timeoutId);
      if (meteredRes.ok) {
        const dynamicServers = await meteredRes.json();
        if (Array.isArray(dynamicServers) && dynamicServers.length > 0) {
          return res.json({
            iceServers: [...iceServers, ...dynamicServers],
            relayConfigured: true,
          });
        }
      }
    } catch (err) {
      console.warn('[ice] Failed to fetch Metered TURN credentials:', err.message);
    }
  }

  // Option B: Static TURN server URLs (supports comma-separated TURN_URLS with udp/tcp/turns:443)
  let relayConfigured = false;
  const rawTurnUrls = process.env.TURN_URLS || process.env.TURN_URL || '';
  const turnUrls = rawTurnUrls
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);

  if (turnUrls.length > 0) {
    const turnEntry = { urls: turnUrls.length === 1 ? turnUrls[0] : turnUrls };
    if (process.env.TURN_USERNAME) turnEntry.username = process.env.TURN_USERNAME;
    if (process.env.TURN_CREDENTIAL) turnEntry.credential = process.env.TURN_CREDENTIAL;
    iceServers.push(turnEntry);
    relayConfigured = true;
  }

  return res.json({ iceServers, relayConfigured });
});

app.use('/api/auth', createAuthRouter(socketHelpers.getOnlineUserIds));
app.use('/api/users', createUsersRouter(socketHelpers.getOnlineUserIds));
app.use('/api/conversations', createConversationsRouter(socketHelpers.getOnlineUserIds, socketHelpers));
app.use('/api/upload', createUploadRouter());

app.use((err, _req, res, _next) => {
  console.error('[server] Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

function getLocalLanIps() {
  const interfaces = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  return ips;
}

server.listen(PORT, HOST, () => {
  if (
    !(process.env.METERED_TURN_DOMAIN && process.env.METERED_TURN_API_KEY) &&
    !(process.env.TURN_URLS || process.env.TURN_URL)
  ) {
    console.warn('[ice] TURN relay is not configured; only STUN candidates will be available');
  }

  const lanIps = getLocalLanIps();
  console.log(`\n🚀 PulseChat server running on http://localhost:${PORT}`);
  console.log(`   Android Emulator URL : http://10.0.2.2:${PORT}`);
  if (lanIps.length > 0) {
    for (const ip of lanIps) {
      console.log(`   Android Phone (LAN)  : http://${ip}:${PORT}`);
    }
  }
  console.log(`   Demo accounts (password123): alex@pulsechat.app, maya@pulsechat.app, omar@pulsechat.app, elena@pulsechat.app\n`);
});
