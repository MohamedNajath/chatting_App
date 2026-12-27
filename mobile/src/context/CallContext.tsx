import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Alert, Vibration } from 'react-native';
import * as Haptics from 'expo-haptics';
import { AudioModule, setAudioModeAsync } from 'expo-audio';

import { ActiveCall, Conversation, User } from '../types';
import { api } from '../services/api';
import { socketManager } from '../services/socket';
import {
  getWebRTCModule,
  isWebRTCAvailable,
  MediaStreamLike,
  RTCPeerConnectionLike,
} from '../services/webrtc';
import { useAuth } from './AuthContext';

interface CallContextValue {
  activeCall: ActiveCall | null;
  minimized: boolean;
  setMinimized: (value: boolean) => void;
  startAudioCall: (conversation: Conversation) => Promise<void>;
  acceptCall: () => Promise<void>;
  rejectCall: () => void;
  endCall: () => void;
  toggleMute: () => void;
  toggleSpeaker: () => void;
}

const CallContext = createContext<CallContextValue | null>(null);

const DEFAULT_ICE_SERVERS: {
  urls: string | string[];
  username?: string;
  credential?: string;
}[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
];

export function CallProvider({ children }: { children: React.ReactNode }) {
  const { user, token } = useAuth();
  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null);
  const [minimized, setMinimized] = useState(false);

  const activeCallRef = useRef<ActiveCall | null>(null);
  activeCallRef.current = activeCall;

  const pcRef = useRef<RTCPeerConnectionLike | null>(null);
  const localStreamRef = useRef<MediaStreamLike | null>(null);
  const pendingIceRef = useRef<unknown[]>([]);
  const durationTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const endResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopRingVibration = () => {
    try {
      Vibration.cancel();
    } catch {
      // ignore
    }
  };

  const cleanupMedia = useCallback(() => {
    stopRingVibration();
    if (durationTimerRef.current) {
      clearInterval(durationTimerRef.current);
      durationTimerRef.current = null;
    }
    pendingIceRef.current = [];

    if (pcRef.current) {
      try {
        pcRef.current.onicecandidate = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.oniceconnectionstatechange = null;
        pcRef.current.ontrack = null;
        pcRef.current.close();
      } catch {
        // ignore close errors
      }
      pcRef.current = null;
    }

    if (localStreamRef.current) {
      try {
        localStreamRef.current.getTracks().forEach((track) => track.stop());
        localStreamRef.current.release?.();
      } catch {
        // ignore stop errors
      }
      localStreamRef.current = null;
    }

    setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: false,
    }).catch(() => {});
  }, []);

  const scheduleClearCall = useCallback((delayMs = 1500) => {
    if (endResetTimerRef.current) {
      clearTimeout(endResetTimerRef.current);
    }
    endResetTimerRef.current = setTimeout(() => {
      setActiveCall(null);
      setMinimized(false);
    }, delayMs);
  }, []);

  const startDurationTimer = useCallback(() => {
    if (durationTimerRef.current) return;
    durationTimerRef.current = setInterval(() => {
      setActiveCall((prev) =>
        prev && prev.status === 'connected'
          ? { ...prev, durationSec: prev.durationSec + 1 }
          : prev
      );
    }, 1000);
  }, []);

  const ensureMicPermission = async (): Promise<boolean> => {
    try {
      const status = await AudioModule.requestRecordingPermissionsAsync();
      if (!status.granted) {
        Alert.alert(
          'Microphone Required',
          'Please allow microphone permission in Android settings to make audio calls.'
        );
        return false;
      }
      return true;
    } catch {
      return true;
    }
  };

  const setupPeerConnection = useCallback(
    async (callId: string): Promise<RTCPeerConnectionLike | null> => {
      const rtc = getWebRTCModule();
      if (!rtc) return null;

      if (pcRef.current) return pcRef.current;

      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: true,
      }).catch(() => {});

      let iceServers = DEFAULT_ICE_SERVERS;
      try {
        const res = await api.getIceServers();
        if (Array.isArray(res.iceServers) && res.iceServers.length > 0) {
          iceServers = res.iceServers;
        }
      } catch {
        // use default STUN
      }

      const stream = await rtc.mediaDevices.getUserMedia({ audio: true, video: false });
      localStreamRef.current = stream;

      const pc = new rtc.RTCPeerConnection({
        iceServers,
        iceTransportPolicy: 'all',
        iceCandidatePoolSize: 2,
      });
      pcRef.current = pc;

      stream.getTracks().forEach((track) => {
        if (typeof pc.addTrack === 'function') {
          pc.addTrack(track, stream);
        }
      });

      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        const sock = socketManager.getSocket();
        const raw =
          typeof event.candidate.toJSON === 'function'
            ? event.candidate.toJSON()
            : event.candidate;
        sock?.emit('call:ice-candidate', { callId, candidate: raw });
      };

      const markConnected = () => {
        const state = pc.connectionState || pc.iceConnectionState;
        if (state === 'connected' || state === 'completed') {
          setActiveCall((prev) =>
            prev && prev.callId === callId ? { ...prev, status: 'connected' } : prev
          );
          startDurationTimer();
        } else if (state === 'failed') {
          console.warn('[call] WebRTC ICE connection failed (check TURN/network)');
          Alert.alert(
            'Audio Connection Failed',
            'Could not connect audio across your networks. Configure TURN (turns:443) credentials on the server to connect calls on 4G/5G without a VPN.'
          );
        }
      };

      pc.onconnectionstatechange = markConnected;
      pc.oniceconnectionstatechange = markConnected;

      return pc;
    },
    [startDurationTimer]
  );

  const flushPendingIce = useCallback(async (pc: RTCPeerConnectionLike) => {
    const rtc = getWebRTCModule();
    if (!rtc || pendingIceRef.current.length === 0) return;
    const items = [...pendingIceRef.current];
    pendingIceRef.current = [];
    for (const raw of items) {
      try {
        await pc.addIceCandidate(new rtc.RTCIceCandidate(raw as Record<string, unknown>));
      } catch {
        // ignore stale ICE candidates
      }
    }
  }, []);

  // Wire Socket.IO audio call signaling listeners whenever socket connects/rotates
  useEffect(() => {
    if (!user || !token) {
      cleanupMedia();
      setActiveCall(null);
      return;
    }

    return socketManager.onSocketChange((socket) => {
      if (!socket) return;

      const onIncoming = ({
        callId,
        conversationId,
        caller,
      }: {
        callId: string;
        conversationId: string;
        caller: User;
      }) => {
        if (activeCallRef.current && activeCallRef.current.status !== 'ended') {
          socket.emit('call:reject', { callId, reason: 'busy' });
          return;
        }
        if (endResetTimerRef.current) {
          clearTimeout(endResetTimerRef.current);
        }
        setMinimized(false);
        setActiveCall({
          callId,
          conversationId,
          peer: caller,
          direction: 'incoming',
          status: 'incoming',
          muted: false,
          peerMuted: false,
          speaker: false,
          durationSec: 0,
          webrtcAvailable: isWebRTCAvailable(),
        });
        Vibration.vibrate([0, 700, 500], true);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      };

      const onAccepted = async ({ callId }: { callId: string }) => {
        const current = activeCallRef.current;
        if (!current || current.callId !== callId) return;
        stopRingVibration();

        setActiveCall((prev) =>
          prev && prev.callId === callId ? { ...prev, status: 'connecting' } : prev
        );

        // Caller creates and sends the WebRTC SDP Offer
        if (current.direction === 'outgoing') {
          const rtc = getWebRTCModule();
          if (!rtc) {
            setActiveCall((prev) =>
              prev && prev.callId === callId ? { ...prev, status: 'connected' } : prev
            );
            startDurationTimer();
            return;
          }
          try {
            const pc = await setupPeerConnection(callId);
            if (!pc) return;
            const offer = await pc.createOffer({ offerToReceiveAudio: true });
            await pc.setLocalDescription(offer);
            socket.emit('call:offer', { callId, sdp: offer });
          } catch (err) {
            console.warn('[call] Offer error:', err);
            socket.emit('call:end', { callId });
          }
        } else if (!isWebRTCAvailable()) {
          setActiveCall((prev) =>
            prev && prev.callId === callId ? { ...prev, status: 'connected' } : prev
          );
          startDurationTimer();
        }
      };

      const onOffer = async ({
        callId,
        sdp,
      }: {
        callId: string;
        sdp: { type: string; sdp: string };
      }) => {
        const current = activeCallRef.current;
        if (!current || current.callId !== callId) return;
        const rtc = getWebRTCModule();
        if (!rtc) return;

        try {
          const pc = await setupPeerConnection(callId);
          if (!pc) return;
          await pc.setRemoteDescription(new rtc.RTCSessionDescription(sdp));
          await flushPendingIce(pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit('call:answer', { callId, sdp: answer });
          setActiveCall((prev) =>
            prev && prev.callId === callId && prev.status !== 'connected'
              ? { ...prev, status: 'connected' }
              : prev
          );
          startDurationTimer();
        } catch (err) {
          console.warn('[call] Answer error:', err);
          socket.emit('call:end', { callId });
        }
      };

      const onAnswer = async ({
        callId,
        sdp,
      }: {
        callId: string;
        sdp: { type: string; sdp: string };
      }) => {
        const pc = pcRef.current;
        const rtc = getWebRTCModule();
        if (!pc || !rtc || activeCallRef.current?.callId !== callId) return;

        try {
          await pc.setRemoteDescription(new rtc.RTCSessionDescription(sdp));
          await flushPendingIce(pc);
          setActiveCall((prev) =>
            prev && prev.callId === callId ? { ...prev, status: 'connected' } : prev
          );
          startDurationTimer();
        } catch (err) {
          console.warn('[call] setRemoteDescription error:', err);
        }
      };

      const onIceCandidate = async ({
        callId,
        candidate,
      }: {
        callId: string;
        candidate: Record<string, unknown>;
      }) => {
        if (activeCallRef.current?.callId !== callId) return;
        const pc = pcRef.current;
        const rtc = getWebRTCModule();
        if (!pc || !rtc || !pc.remoteDescription) {
          pendingIceRef.current.push(candidate);
          return;
        }
        try {
          await pc.addIceCandidate(new rtc.RTCIceCandidate(candidate));
        } catch {
          // ignore stale ICE candidate
        }
      };

      const onMuteState = ({ callId, muted }: { callId: string; muted: boolean }) => {
        setActiveCall((prev) =>
          prev && prev.callId === callId ? { ...prev, peerMuted: muted } : prev
        );
      };

      const onEnded = ({
        callId,
        reason,
        durationSec,
      }: {
        callId: string;
        reason: string;
        durationSec: number;
      }) => {
        if (activeCallRef.current?.callId !== callId) return;
        cleanupMedia();
        setActiveCall((prev) =>
          prev && prev.callId === callId
            ? {
                ...prev,
                status: 'ended',
                endReason: reason,
                durationSec: durationSec || prev.durationSec,
              }
            : prev
        );
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        scheduleClearCall(1400);
      };

      // Deduplicate before binding in case socket reference is re-notified
      socket.off('call:incoming', onIncoming);
      socket.off('call:accepted', onAccepted);
      socket.off('call:offer', onOffer);
      socket.off('call:answer', onAnswer);
      socket.off('call:ice-candidate', onIceCandidate);
      socket.off('call:mute-state', onMuteState);
      socket.off('call:ended', onEnded);

      socket.on('call:incoming', onIncoming);
      socket.on('call:accepted', onAccepted);
      socket.on('call:offer', onOffer);
      socket.on('call:answer', onAnswer);
      socket.on('call:ice-candidate', onIceCandidate);
      socket.on('call:mute-state', onMuteState);
      socket.on('call:ended', onEnded);
    });
  }, [user?.id, token, cleanupMedia, setupPeerConnection, flushPendingIce, startDurationTimer, scheduleClearCall]);

  useEffect(() => {
    return () => {
      cleanupMedia();
      if (endResetTimerRef.current) clearTimeout(endResetTimerRef.current);
    };
  }, [cleanupMedia]);

  const startAudioCall = useCallback(
    async (conversation: Conversation) => {
      if (!user) return;
      if (conversation.type !== 'direct') {
        Alert.alert('Direct chats only', 'Audio calling is currently available for 1-on-1 chats.');
        return;
      }
      if (activeCallRef.current && activeCallRef.current.status !== 'ended') {
        setMinimized(false);
        return;
      }

      const peer = conversation.participants.find((p) => p.id !== user.id);
      if (!peer) return;

      const hasMic = await ensureMicPermission();
      if (!hasMic) return;

      const socket = socketManager.getSocket();
      if (!socket?.connected) {
        Alert.alert('Offline', 'Reconnecting to the chat server. Please try again in a moment.');
        return;
      }

      if (endResetTimerRef.current) clearTimeout(endResetTimerRef.current);
      setMinimized(false);
      setActiveCall({
        callId: 'pending',
        conversationId: conversation.id,
        peer,
        direction: 'outgoing',
        status: 'calling',
        muted: false,
        peerMuted: false,
        speaker: false,
        durationSec: 0,
        webrtcAvailable: isWebRTCAvailable(),
      });

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

      socket.emit(
        'call:initiate',
        { conversationId: conversation.id, targetUserId: peer.id },
        (res?: { ok: boolean; callId?: string; error?: string; callee?: User }) => {
          if (!res?.ok || !res.callId) {
            cleanupMedia();
            setActiveCall(null);
            Alert.alert('Call Unavailable', res?.error || 'Could not start audio call.');
            return;
          }
          setActiveCall((prev) =>
            prev
              ? {
                  ...prev,
                  callId: res.callId!,
                  peer: res.callee || prev.peer,
                  status: 'ringing',
                }
              : prev
          );
        }
      );
    },
    [user, cleanupMedia]
  );

  const acceptCall = useCallback(async () => {
    const current = activeCallRef.current;
    if (!current || current.status !== 'incoming') return;
    stopRingVibration();

    const hasMic = await ensureMicPermission();
    if (!hasMic) {
      socketManager.getSocket()?.emit('call:reject', {
        callId: current.callId,
        reason: 'declined',
      });
      cleanupMedia();
      setActiveCall(null);
      return;
    }

    setActiveCall((prev) =>
      prev && prev.callId === current.callId ? { ...prev, status: 'connecting' } : prev
    );

    const socket = socketManager.getSocket();
    if (socket?.connected) {
      socket.emit(
        'call:accept',
        { callId: current.callId },
        (res?: { ok: boolean; error?: string }) => {
          if (!res?.ok) {
            cleanupMedia();
            setActiveCall(null);
            Alert.alert('Call Ended', res?.error || 'The call is no longer available.');
          }
        }
      );
    }
  }, [cleanupMedia]);

  const rejectCall = useCallback(() => {
    const current = activeCallRef.current;
    if (!current) return;
    socketManager.getSocket()?.emit('call:reject', {
      callId: current.callId,
      reason: 'declined',
    });
    cleanupMedia();
    setActiveCall(null);
    setMinimized(false);
  }, [cleanupMedia]);

  const endCall = useCallback(() => {
    const current = activeCallRef.current;
    if (!current) return;
    if (current.callId !== 'pending') {
      socketManager.getSocket()?.emit('call:end', { callId: current.callId });
    }
    cleanupMedia();
    setActiveCall({
      ...current,
      status: 'ended',
      endReason: current.durationSec > 0 ? 'completed' : 'canceled',
    });
    scheduleClearCall(900);
  }, [cleanupMedia, scheduleClearCall]);

  const toggleMute = useCallback(() => {
    const current = activeCallRef.current;
    if (!current) return;
    const nextMuted = !current.muted;
    localStreamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    socketManager.getSocket()?.emit('call:mute-state', {
      callId: current.callId,
      muted: nextMuted,
    });
    setActiveCall((prev) => (prev ? { ...prev, muted: nextMuted } : prev));
    Haptics.selectionAsync().catch(() => {});
  }, []);

  const toggleSpeaker = useCallback(() => {
    const current = activeCallRef.current;
    if (!current) return;
    const nextSpeaker = !current.speaker;
    // Try optional react-native-incall-manager if installed in dev build
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const InCallManager = require('react-native-incall-manager');
      InCallManager?.default?.setForceSpeakerphoneOn?.(nextSpeaker);
    } catch {
      // Fallback: keep active audio mode
    }
    setActiveCall((prev) => (prev ? { ...prev, speaker: nextSpeaker } : prev));
    Haptics.selectionAsync().catch(() => {});
  }, []);

  const value = useMemo(
    () => ({
      activeCall,
      minimized,
      setMinimized,
      startAudioCall,
      acceptCall,
      rejectCall,
      endCall,
      toggleMute,
      toggleSpeaker,
    }),
    [
      activeCall,
      minimized,
      startAudioCall,
      acceptCall,
      rejectCall,
      endCall,
      toggleMute,
      toggleSpeaker,
    ]
  );

  return <CallContext.Provider value={value}>{children}</CallContext.Provider>;
}

export function useCall() {
  const ctx = useContext(CallContext);
  if (!ctx) throw new Error('useCall must be used inside CallProvider');
  return ctx;
}
