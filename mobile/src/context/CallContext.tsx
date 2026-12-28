import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Alert, AppState, Platform, Vibration } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import * as Haptics from 'expo-haptics';
import { AudioModule, setAudioModeAsync } from 'expo-audio';

import { ActiveCall, Conversation, User } from '../types';
import { api } from '../services/api';
import {
  PUSH_TOKEN_STORAGE_KEY,
  registerForPushNotificationsAsync,
} from '../services/pushNotifications';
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
  const remoteDescriptionPendingRef = useRef(false);
  const durationTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const endResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const iceRecoveryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const iceRestartTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const iceRecoveryPendingRef = useRef(false);
  const iceRecoveryExhaustedRef = useRef(false);
  const pendingIncomingPushCallRef = useRef<string | null>(null);
  const incomingPushLookupRef = useRef<string | null>(null);

  const stopRingVibration = () => {
    try {
      Vibration.cancel();
    } catch {
      // ignore
    }
  };

  const presentIncomingCall = useCallback(
    ({
      callId,
      conversationId,
      caller,
    }: {
      callId: string;
      conversationId: string;
      caller: User;
    }) => {
      const current = activeCallRef.current;
      if (current?.callId === callId) return;
      if (current && current.status !== 'ended') {
        socketManager.getSocket()?.emit('call:reject', { callId, reason: 'busy' });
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
    },
    []
  );

  const resolveIncomingPushCall = useCallback(
    (callId: string) => {
      const socket = socketManager.getSocket();
      if (!socket?.connected) {
        pendingIncomingPushCallRef.current = callId;
        return;
      }
      if (incomingPushLookupRef.current === callId) return;

      incomingPushLookupRef.current = callId;
      pendingIncomingPushCallRef.current = callId;
      socket.timeout(5000).emit(
        'call:lookup',
        { callId },
        (
          err: Error | null,
          res?: {
            ok: boolean;
            callId?: string;
            conversationId?: string;
            caller?: User;
          }
        ) => {
          incomingPushLookupRef.current = null;
          if (pendingIncomingPushCallRef.current === callId) {
            pendingIncomingPushCallRef.current = null;
          }
          if (err || !res?.ok || !res.caller || !res.conversationId) return;
          presentIncomingCall({
            callId,
            conversationId: res.conversationId,
            caller: res.caller,
          });
        }
      );
    },
    [presentIncomingCall]
  );

  useEffect(() => {
    if (!user || !token) return;
    let active = true;
    let registering = false;
    let registeredToken: string | null = null;

    const syncPushToken = async () => {
      if (registering) return;
      registering = true;
      try {
        const pushToken = await registerForPushNotificationsAsync();
        if (!pushToken || !active || pushToken === registeredToken) return;
        await api.registerPushToken(pushToken);
        if (!active) return;
        await AsyncStorage.setItem(PUSH_TOKEN_STORAGE_KEY, pushToken);
        registeredToken = pushToken;
      } catch (err) {
        console.warn('[push] Could not register this device for incoming calls:', err);
      } finally {
        registering = false;
      }
    };

    void syncPushToken();
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void syncPushToken();
    });
    return () => {
      active = false;
      appStateSubscription.remove();
    };
  }, [user?.id, token]);

  useEffect(() => {
    if (Platform.OS === 'web') return;

    const handleNotificationResponse = (response: Notifications.NotificationResponse) => {
      const data = response.notification.request.content.data;
      const callId = data?.type === 'incoming_call' ? data.callId : null;
      if (typeof callId !== 'string' || pendingIncomingPushCallRef.current === callId) return;

      pendingIncomingPushCallRef.current = callId;
      resolveIncomingPushCall(callId);
      Notifications.dismissNotificationAsync(response.notification.request.identifier).catch(
        (err) => console.warn('[push] Could not dismiss the answered call notification:', err)
      );
      Notifications.clearLastNotificationResponse();
    };

    const subscription =
      Notifications.addNotificationResponseReceivedListener(handleNotificationResponse);
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (response) handleNotificationResponse(response);
      })
      .catch((err) => console.warn('[push] Could not read the last notification response:', err));

    return () => subscription.remove();
  }, [resolveIncomingPushCall]);

  const cleanupMedia = useCallback(() => {
    stopRingVibration();
    if (durationTimerRef.current) {
      clearInterval(durationTimerRef.current);
      durationTimerRef.current = null;
    }
    if (iceRecoveryTimerRef.current) {
      clearTimeout(iceRecoveryTimerRef.current);
      iceRecoveryTimerRef.current = null;
    }
    if (iceRestartTimeoutRef.current) {
      clearTimeout(iceRestartTimeoutRef.current);
      iceRestartTimeoutRef.current = null;
    }
    iceRecoveryPendingRef.current = false;
    iceRecoveryExhaustedRef.current = false;
    pendingIceRef.current = [];
    remoteDescriptionPendingRef.current = false;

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

  const restartIce = useCallback(async (callId: string) => {
    const pc = pcRef.current;
    const current = activeCallRef.current;
    if (
      !pc ||
      !current ||
      current.callId !== callId ||
      current.direction !== 'outgoing' ||
      iceRecoveryPendingRef.current
    ) {
      return;
    }

    iceRecoveryPendingRef.current = true;
    setActiveCall((prev) =>
      prev && prev.callId === callId && prev.status === 'connected'
        ? { ...prev, status: 'connecting' }
        : prev
    );
    try {
      try {
        const res = await api.getIceServers();
        if (res.relayConfigured && res.iceServers.length > 0) {
          pc.setConfiguration({
            iceServers: res.iceServers,
            iceTransportPolicy: 'all',
            iceCandidatePoolSize: 2,
          });
        }
      } catch (err) {
        console.warn('[call] Could not refresh ICE server credentials:', err);
      }

      pc.restartIce?.();
      const offer = await pc.createOffer({ iceRestart: true });
      await pc.setLocalDescription(offer);
      socketManager.getSocket()?.emit('call:offer', { callId, sdp: offer });
      iceRestartTimeoutRef.current = setTimeout(() => {
        iceRestartTimeoutRef.current = null;
        iceRecoveryPendingRef.current = false;
        iceRecoveryExhaustedRef.current = true;
        Alert.alert(
          'Audio Reconnecting',
          'The audio connection could not be restored. Check your network and TURN server configuration.'
        );
      }, 12000);
    } catch (err) {
      iceRecoveryPendingRef.current = false;
      iceRecoveryExhaustedRef.current = true;
      console.warn('[call] ICE restart error:', err);
      Alert.alert(
        'Audio Reconnecting',
        'The audio connection could not be restored. Check your network and TURN server configuration.'
      );
    }
  }, []);

  const requestIceRecovery = useCallback(
    (callId: string, immediate = false) => {
      const current = activeCallRef.current;
      if (
        !current ||
        current.callId !== callId ||
        iceRecoveryPendingRef.current ||
        iceRecoveryExhaustedRef.current
      ) {
        return;
      }

      if (iceRecoveryTimerRef.current) clearTimeout(iceRecoveryTimerRef.current);
      iceRecoveryTimerRef.current = setTimeout(() => {
        iceRecoveryTimerRef.current = null;
        const latest = activeCallRef.current;
        if (!latest || latest.callId !== callId) return;

        const pc = pcRef.current;
        if (
          pc?.connectionState === 'connected' ||
          pc?.iceConnectionState === 'connected' ||
          pc?.iceConnectionState === 'completed'
        ) {
          return;
        }

        if (latest.direction === 'outgoing') {
          void restartIce(callId);
        } else {
          iceRecoveryPendingRef.current = true;
          socketManager.getSocket()?.emit('call:ice-restart-request', { callId });
          iceRestartTimeoutRef.current = setTimeout(() => {
            iceRestartTimeoutRef.current = null;
            iceRecoveryPendingRef.current = false;
            iceRecoveryExhaustedRef.current = true;
            Alert.alert(
              'Audio Reconnecting',
              'The audio connection could not be restored. Check your network and TURN server configuration.'
            );
          }, 12000);
        }
      }, immediate ? 0 : 5000);
    },
    [restartIce]
  );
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
          if (!res.relayConfigured) {
            console.warn('[call] No TURN relay is configured; calls may fail on restrictive networks');
          }
        }
      } catch {
        console.warn('[call] Could not load ICE server configuration; using STUN fallback');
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
        const connectionState = pc.connectionState;
        const iceState = pc.iceConnectionState;
        if (
          connectionState === 'connected' ||
          iceState === 'connected' ||
          iceState === 'completed'
        ) {
          if (iceRecoveryTimerRef.current) {
            clearTimeout(iceRecoveryTimerRef.current);
            iceRecoveryTimerRef.current = null;
          }
          if (iceRestartTimeoutRef.current) {
            clearTimeout(iceRestartTimeoutRef.current);
            iceRestartTimeoutRef.current = null;
          }
          iceRecoveryPendingRef.current = false;
          iceRecoveryExhaustedRef.current = false;
          setActiveCall((prev) =>
            prev && prev.callId === callId ? { ...prev, status: 'connected' } : prev
          );
          startDurationTimer();
        } else if (
          connectionState === 'failed' ||
          iceState === 'failed' ||
          connectionState === 'disconnected' ||
          iceState === 'disconnected'
        ) {
          requestIceRecovery(
            callId,
            connectionState === 'failed' || iceState === 'failed'
          );
        }
        if (connectionState === 'failed' || iceState === 'failed') {
          console.warn('[call] WebRTC ICE connection failed (check TURN/network)');
        }
      };

      pc.onconnectionstatechange = markConnected;
      pc.oniceconnectionstatechange = markConnected;

      return pc;
    },
    [startDurationTimer, requestIceRecovery]
  );

  const flushPendingIce = useCallback(async (pc: RTCPeerConnectionLike) => {
    const rtc = getWebRTCModule();
    if (!rtc) return;
    while (pendingIceRef.current.length > 0) {
      const items = pendingIceRef.current.splice(0);
      for (const raw of items) {
        try {
          await pc.addIceCandidate(new rtc.RTCIceCandidate(raw as Record<string, unknown>));
        } catch {
          // Ignore candidates from a superseded ICE generation.
        }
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
        presentIncomingCall({ callId, conversationId, caller });
      };

      const onSocketConnect = () => {
        const pendingCallId = pendingIncomingPushCallRef.current;
        if (pendingCallId) {
          incomingPushLookupRef.current = null;
          resolveIncomingPushCall(pendingCallId);
        }

        const current = activeCallRef.current;
        if (!current || current.status === 'ended' || current.callId === 'pending') return;

        socket.emit(
          'call:resume',
          { callId: current.callId },
          (res?: { ok: boolean }) => {
            if (activeCallRef.current?.callId !== current.callId) return;
            if (!res?.ok) {
              cleanupMedia();
              setActiveCall((prev) =>
                prev && prev.callId === current.callId
                  ? {
                      ...prev,
                      status: 'ended',
                      endReason: prev.durationSec > 0 ? 'completed' : 'canceled',
                    }
                  : prev
              );
              scheduleClearCall();
              return;
            }

            const pc = pcRef.current;
            if (
              pc?.connectionState === 'disconnected' ||
              pc?.connectionState === 'failed' ||
              pc?.iceConnectionState === 'disconnected' ||
              pc?.iceConnectionState === 'failed'
            ) {
              requestIceRecovery(current.callId, true);
            }
          }
        );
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
          remoteDescriptionPendingRef.current = true;
          await pc.setRemoteDescription(new rtc.RTCSessionDescription(sdp));
          await flushPendingIce(pc);
          remoteDescriptionPendingRef.current = false;
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit('call:answer', { callId, sdp: answer });
        } catch (err) {
          remoteDescriptionPendingRef.current = false;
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
          remoteDescriptionPendingRef.current = true;
          await pc.setRemoteDescription(new rtc.RTCSessionDescription(sdp));
          await flushPendingIce(pc);
          remoteDescriptionPendingRef.current = false;
        } catch (err) {
          remoteDescriptionPendingRef.current = false;
          console.warn('[call] setRemoteDescription error:', err);
        }
      };

      const onIceRestartRequest = ({ callId }: { callId: string }) => {
        if (activeCallRef.current?.callId === callId) {
          void restartIce(callId);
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
        if (!pc || !rtc || remoteDescriptionPendingRef.current || !pc.remoteDescription) {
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
      socket.off('connect', onSocketConnect);
      socket.off('call:accepted', onAccepted);
      socket.off('call:offer', onOffer);
      socket.off('call:answer', onAnswer);
      socket.off('call:ice-restart-request', onIceRestartRequest);
      socket.off('call:ice-candidate', onIceCandidate);
      socket.off('call:mute-state', onMuteState);
      socket.off('call:ended', onEnded);

      socket.on('call:incoming', onIncoming);
      socket.on('connect', onSocketConnect);
      socket.on('call:accepted', onAccepted);
      socket.on('call:offer', onOffer);
      socket.on('call:answer', onAnswer);
      socket.on('call:ice-restart-request', onIceRestartRequest);
      socket.on('call:ice-candidate', onIceCandidate);
      socket.on('call:mute-state', onMuteState);
      socket.on('call:ended', onEnded);
      if (socket.connected) onSocketConnect();
    });
  }, [
    user?.id,
    token,
    cleanupMedia,
    setupPeerConnection,
    flushPendingIce,
    startDurationTimer,
    scheduleClearCall,
    restartIce,
    requestIceRecovery,
    presentIncomingCall,
    resolveIncomingPushCall,
  ]);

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
