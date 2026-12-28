# PulseChat — Responsive Android Real-Time Chat App

A complete full-stack chatting app built with **React Native (Expo + TypeScript)** and a **Node.js + Express + Socket.IO** backend.

## Project Structure

```text
pulsechat/
├── server/                     # Node.js + Express + Socket.IO backend
│   ├── package.json
│   └── src/
│       ├── index.js            # HTTP & Socket.IO entrypoint + LAN IP detector
│       ├── config.js           # Port, JWT secret, upload limits
│       ├── db.js               # Persistent atomic JSON database
│       ├── auth.js             # Password hashing (scrypt) + JWT auth
│       ├── seed.js             # Starter users & conversations
│       ├── socket.js           # Real-time events, presence, typing, read receipts
│       ├── uploads.js          # Multer file/image/audio uploads
│       └── routes/
│           ├── auth.js         # Register, login, profile update
│           ├── users.js        # User search & online status
│           ├── conversations.js# DMs, groups, messages, reactions, delete, leave
│           └── upload.js       # Multipart upload endpoint
├── mobile/                     # Responsive Android/iOS Expo app (TypeScript)
│   ├── App.tsx                 # Adaptive phone stack & tablet split-pane layout
│   ├── app.json                # Android permissions, edge-to-edge, adjustResize
│   ├── package.json
│   ├── tsconfig.json
│   ├── babel.config.js
│   ├── index.ts
│   └── src/
│       ├── config.ts           # Auto-detects Expo LAN host / 10.0.2.2 emulator
│       ├── theme.ts            # Light & Dark themes + Emoji catalog
│       ├── types.ts            # Shared TypeScript models
│       ├── services/
│       │   ├── api.ts          # REST API client with timeouts & upload helper
│       │   └── socket.ts       # Auto-reconnecting Socket.IO manager
│       ├── context/
│       │   ├── ThemeContext.tsx
│       │   ├── AuthContext.tsx
│       │   └── ChatContext.tsx # Live state, optimistic sends, receipts, presence
│       ├── utils/
│       │   ├── format.ts       # Time, file size, duration, emoji-only detection
│       │   └── responsive.ts   # Adaptive phone/tablet/landscape sizing
│       ├── components/
│       │   ├── Avatar.tsx
│       │   ├── EmojiPickerPanel.tsx
│       │   ├── ImageViewerModal.tsx
│       │   ├── MessageActionsModal.tsx
│       │   ├── MessageBubble.tsx
│       │   ├── TypingDots.tsx
│       │   └── VoiceNotePlayer.tsx
│       └── screens/
│           ├── AuthScreen.tsx
│           ├── ChatListScreen.tsx
│           ├── ChatScreen.tsx
│           ├── NewChatScreen.tsx
│           └── ProfileScreen.tsx
├── start-server.bat            # One-click backend startup (Windows)
└── start-mobile.bat            # One-click Expo startup (Windows)
```

## Features Included

- **Responsive Android UI**: Edge-to-edge layout, `adjustResize` keyboard handling, safe-area insets, dynamic message bubble sizing, Light/Dark/System themes, and automatic dual-pane split view on tablets/foldables (`>= 720px`).
- **Real-Time Messaging (Socket.IO)**: Optimistic sending with HTTP fallback, single/double/blue read receipts, typing indicators with animated dots, online presence, and last-seen timestamps.
- **1-on-1 & Group Chats**: Search users, start direct messages, create named groups with descriptions, view members/online status, and leave groups.
- **Rich Media & Voice Notes**:
  - Camera & gallery photo sharing with full-screen zoom modal
  - Document/file sharing with download & native Android share sheet
  - Voice message recording & playback using modern `expo-audio` with waveform progress bars
  - Categorized emoji picker + enlarged emoji-only bubbles
- **Real-Time Audio Calling (WebRTC + Socket.IO Signaling)**:
  - Tap the phone icon in any 1-on-1 chat to place a live audio call
  - Full-screen ringing UI with pulsing avatar rings, vibration, Accept/Decline, Mute/Unmute, peer mute badge, Speaker toggle, and live call timer
  - Minimize button lets you keep texting while on a call (tap the green top pill to return)
  - Automatic call history chips in chat (`Audio call • 2:14`, `Missed audio call`, `Declined audio call`) with tap-to-call-back
  - Auto-timeout for unanswered calls (45s), busy detection, and clean disconnect hang-up
  - Automatic ICE restart attempts with refreshed TURN credentials when a call's network path drops; reliable calls across restrictive mobile networks still require TURN credentials on the backend
  - Graceful fallback in **Expo Go** (signaling UI works without crashing; live microphone audio uses `react-native-webrtc` inside an Android dev build / APK)
- **Message Interactions**: Long-press any message to add quick emoji reactions, reply with quoted previews, or delete your own messages for everyone.
- **Auth & Profiles**: Email/password sign-up and sign-in (JWT + `scrypt` hashed passwords), editable display name, bio, profile photo upload, and avatar color picker.

## Quick Start (Windows)

### 1. Start the Backend Server

```powershell
cd c:\Users\hp\Documents\pulsechat\server
npm install
npm start
```

The server starts on port `3001` and prints both:
- Android Emulator URL: `http://10.0.2.2:3001`
- Your PC's LAN IP (for testing on a physical Android phone over Wi-Fi)

### 2. Start the Expo Android App

Open a second terminal:

```powershell
cd c:\Users\hp\Documents\pulsechat\mobile
npm install
npx expo install --fix
npx expo start
```

- Press **`a`** to open on an Android Emulator, **or** scan the QR code with **Expo Go** on your physical Android phone (on the same Wi-Fi).
- The app auto-detects your backend URL, and you can also customize/test it anytime on the Sign-In screen or inside **Profile → Server Connection**.

> **Note:** `npx expo install --fix` ensures all Expo native module versions match your exact installed Expo SDK cleanly.

## Demo Accounts

All starter accounts use password **`password123`**:
- `alex@pulsechat.app`
- `maya@pulsechat.app`
- `omar@pulsechat.app`
- `elena@pulsechat.app`

Sign in as **Alex** on an emulator and **Maya** on a second emulator/phone to test live typing indicators, read receipts, photos, files, and voice notes right away!

## Full Android App (APK) With Live Audio Calls — No VPN Required

Because `react-native-webrtc` is a native Android module, **Expo Go** only rings/signals calls. To get a **standalone installable Android APK** with **real two-way voice calls across any Wi-Fi / 4G / 5G network (no VPN)**:

### Step 1 — Host the Backend Online (free, always-on HTTPS)

Push `server/` to GitHub and deploy to **Render** (uses `server/render.yaml`) or any Docker host (uses `server/Dockerfile`).
Add free **Metered.ca TURN** env vars (or any `turns:443` TURN server — see `server/.env.example`) so WebRTC audio traverses strict mobile carrier NATs without a VPN:

```text
METERED_TURN_DOMAIN=your-app.metered.live
METERED_TURN_API_KEY=your-api-key
```

### Step 2 — Bake Your Public Server URL into the APK (optional)

Set `EXPO_PUBLIC_SERVER_URL` in `mobile/eas.json` (under `build.preview.env`), e.g.:

```json
"EXPO_PUBLIC_SERVER_URL": "https://pulsechat-server.onrender.com"
```

That way, anyone who installs the APK connects immediately without typing a server URL!

### Step 3 — Build the Installable Android APK

PulseChat includes a custom Expo SDK 58 WebRTC config plugin (`mobile/plugins/withPulseChatWebRTC.js`) — no outdated `@config-plugins/react-native-webrtc` peer conflicts.

```powershell
cd c:\Users\hp\Documents\mobile
eas login
eas build -p android --profile preview
```

(Or double-click `build-android-apk.bat`.) When finished, Expo gives you a download link & QR code to share with anyone — they just install the APK on Android, create an account, and call you!

## Incoming Calls While the App Is in the Background

PulseChat registers an Expo push token for each signed-in device. The backend sends high-priority incoming-call notifications through Expo Push Service, so Android can display and sound the call alert even after the app's Socket.IO connection is suspended. Tapping the notification opens PulseChat and resumes the pending call.

For Android APKs, configure Firebase Cloud Messaging v1 credentials for this EAS project in the EAS dashboard before building. iOS builds also require APNs credentials. Users must allow notifications; Android's **Incoming calls** notification channel must not be silenced. Expo Go is not a substitute for testing push delivery—use an EAS development or production build on a physical device.

## Production Checklist

- Set a strong `JWT_SECRET` environment variable on the server.
- Replace `server/src/db.js` JSON storage with PostgreSQL/MongoDB and store uploads in S3/Cloudflare R2 if scaling beyond local/small teams.
- Host the backend behind HTTPS/WSS.
