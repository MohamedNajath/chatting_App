// Safe dynamic adapter for react-native-webrtc so the app works smoothly in both
// Expo Development Builds / standalone APKs (full live WebRTC audio) AND Expo Go
// (graceful signaling-only fallback without crashing on missing native module).

export interface WebRTCModule {
  RTCPeerConnection: new (config: {
    iceServers: { urls: string | string[]; username?: string; credential?: string }[];
    iceTransportPolicy?: 'all' | 'relay';
    iceCandidatePoolSize?: number;
  }) => RTCPeerConnectionLike;
  RTCSessionDescription: new (init: { type: string; sdp: string }) => unknown;
  RTCIceCandidate: new (init: {
    candidate?: string;
    sdpMid?: string | null;
    sdpMLineIndex?: number | null;
  }) => unknown;
  mediaDevices: {
    getUserMedia: (constraints: { audio: boolean; video: boolean }) => Promise<MediaStreamLike>;
  };
}

export interface MediaTrackLike {
  enabled: boolean;
  kind: string;
  stop: () => void;
}

export interface MediaStreamLike {
  getTracks: () => MediaTrackLike[];
  getAudioTracks: () => MediaTrackLike[];
  release?: () => void;
}

export interface RTCPeerConnectionLike {
  remoteDescription: unknown;
  connectionState?: string;
  iceConnectionState?: string;
  setConfiguration: (config: {
    iceServers: { urls: string | string[]; username?: string; credential?: string }[];
    iceTransportPolicy?: 'all' | 'relay';
    iceCandidatePoolSize?: number;
  }) => void;
  addTrack: (track: MediaTrackLike, stream: MediaStreamLike) => unknown;
  addStream?: (stream: MediaStreamLike) => void;
  createOffer: (options?: Record<string, unknown>) => Promise<{ type: string; sdp: string }>;
  createAnswer: () => Promise<{ type: string; sdp: string }>;
  restartIce?: () => void;
  setLocalDescription: (desc: unknown) => Promise<void>;
  setRemoteDescription: (desc: unknown) => Promise<void>;
  addIceCandidate: (candidate: unknown) => Promise<void>;
  close: () => void;
  onicecandidate: ((event: { candidate?: { toJSON?: () => unknown } | null }) => void) | null;
  onconnectionstatechange: (() => void) | null;
  oniceconnectionstatechange: (() => void) | null;
  ontrack: ((event: unknown) => void) | null;
}

let cachedModule: WebRTCModule | null | undefined;

export function getWebRTCModule(): WebRTCModule | null {
  if (cachedModule !== undefined) {
    return cachedModule;
  }

  // Browser/web fallback if running expo start --web
  const g = globalThis as unknown as {
    RTCPeerConnection?: WebRTCModule['RTCPeerConnection'];
    RTCSessionDescription?: WebRTCModule['RTCSessionDescription'];
    RTCIceCandidate?: WebRTCModule['RTCIceCandidate'];
    navigator?: { mediaDevices?: WebRTCModule['mediaDevices'] };
  };

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const nativeMod = require('react-native-webrtc') as Partial<WebRTCModule>;
    if (nativeMod?.RTCPeerConnection && nativeMod?.mediaDevices?.getUserMedia) {
      cachedModule = nativeMod as WebRTCModule;
      return cachedModule;
    }
  } catch {
    // Native module is unavailable in Expo Go; fall through
  }

  if (
    g.RTCPeerConnection &&
    g.RTCSessionDescription &&
    g.RTCIceCandidate &&
    g.navigator?.mediaDevices?.getUserMedia
  ) {
    cachedModule = {
      RTCPeerConnection: g.RTCPeerConnection,
      RTCSessionDescription: g.RTCSessionDescription,
      RTCIceCandidate: g.RTCIceCandidate,
      mediaDevices: g.navigator.mediaDevices,
    };
    return cachedModule;
  }

  cachedModule = null;
  return null;
}

export function isWebRTCAvailable(): boolean {
  return getWebRTCModule() !== null;
}
