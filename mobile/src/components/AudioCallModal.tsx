import React, { useEffect, useRef } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useCall } from '../context/CallContext';
import { useAuth } from '../context/AuthContext';
import { Avatar } from './Avatar';
import { formatDuration } from '../utils/format';

export function AudioCallModal() {
  const { serverUrl } = useAuth();
  const {
    activeCall,
    minimized,
    setMinimized,
    acceptCall,
    rejectCall,
    endCall,
    toggleMute,
    toggleSpeaker,
  } = useCall();

  const pulse1 = useRef(new Animated.Value(0)).current;
  const pulse2 = useRef(new Animated.Value(0)).current;

  const isRingingState =
    activeCall?.status === 'calling' ||
    activeCall?.status === 'ringing' ||
    activeCall?.status === 'incoming' ||
    activeCall?.status === 'connecting';

  useEffect(() => {
    if (!activeCall || !isRingingState) {
      pulse1.setValue(0);
      pulse2.setValue(0);
      return;
    }

    const createRing = (val: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(val, { toValue: 1, duration: 1500, useNativeDriver: true }),
          Animated.timing(val, { toValue: 0, duration: 0, useNativeDriver: true }),
        ])
      );

    const a1 = createRing(pulse1, 0);
    const a2 = createRing(pulse2, 750);
    a1.start();
    a2.start();
    return () => {
      a1.stop();
      a2.stop();
    };
  }, [activeCall?.callId, isRingingState, pulse1, pulse2]);

  if (!activeCall) return null;

  const statusText = (() => {
    switch (activeCall.status) {
      case 'calling':
        return 'Calling...';
      case 'ringing':
        return 'Ringing...';
      case 'incoming':
        return 'Incoming audio call...';
      case 'connecting':
        return 'Connecting audio...';
      case 'connected':
        return formatDuration(activeCall.durationSec, true);
      case 'ended':
        if (activeCall.endReason === 'declined') return 'Call declined';
        if (activeCall.endReason === 'missed') return 'No answer';
        if (activeCall.endReason === 'busy') return 'User busy';
        if (activeCall.durationSec > 0) {
          return `Call ended • ${formatDuration(activeCall.durationSec, true)}`;
        }
        return 'Call ended';
      default:
        return '';
    }
  })();

  // Minimized floating call pill so user can keep chatting during an active call
  if (minimized && activeCall.status !== 'incoming') {
    return (
      <SafeAreaView pointerEvents="box-none" edges={['top']} style={styles.pillOverlay}>
        <Pressable onPress={() => setMinimized(false)} style={styles.pillBar}>
          <View style={styles.pillDot} />
          <Ionicons name="call" size={16} color="#FFFFFF" />
          <Text style={styles.pillText} numberOfLines={1}>
            {activeCall.peer.name} • {statusText}
          </Text>
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              endCall();
            }}
            hitSlop={8}
            style={styles.pillHangup}
          >
            <Ionicons name="call" size={14} color="#FFFFFF" style={styles.hangupIconSmall} />
          </Pressable>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <Modal
      visible={Boolean(activeCall)}
      transparent={false}
      animationType="slide"
      statusBarTranslucent
      onRequestClose={() => {
        if (activeCall.status === 'connected' || activeCall.status === 'connecting') {
          setMinimized(true);
        }
      }}
    >
      <SafeAreaView style={styles.root}>
        {/* Top bar */}
        <View style={styles.topBar}>
          {activeCall.status !== 'incoming' && activeCall.status !== 'ended' ? (
            <Pressable onPress={() => setMinimized(true)} hitSlop={10} style={styles.topIconBtn}>
              <Ionicons name="chevron-down" size={24} color="#E2E8F0" />
            </Pressable>
          ) : (
            <View style={{ width: 42 }} />
          )}

          <View style={styles.securityPill}>
            <Ionicons name="shield-checkmark-outline" size={14} color="#34D399" />
            <Text style={styles.securityText}>PulseChat Voice</Text>
          </View>

          <View style={{ width: 42 }} />
        </View>

        {/* Center peer info & pulsing rings */}
        <View style={styles.center}>
          <View style={styles.avatarStage}>
            {isRingingState && (
              <>
                <Animated.View
                  style={[
                    styles.pulseRing,
                    {
                      opacity: pulse1.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }),
                      transform: [
                        { scale: pulse1.interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] }) },
                      ],
                    },
                  ]}
                />
                <Animated.View
                  style={[
                    styles.pulseRing,
                    {
                      opacity: pulse2.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }),
                      transform: [
                        { scale: pulse2.interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] }) },
                      ],
                    },
                  ]}
                />
              </>
            )}

            <Avatar
              name={activeCall.peer.name}
              color={activeCall.peer.avatarColor}
              imageUrl={activeCall.peer.avatarUrl}
              baseUrl={serverUrl}
              size={128}
            />
          </View>

          <Text style={styles.peerName} numberOfLines={1}>
            {activeCall.peer.name}
          </Text>
          <Text
            style={[
              styles.statusText,
              activeCall.status === 'connected' && styles.statusConnected,
            ]}
          >
            {statusText}
          </Text>

          {activeCall.peerMuted && activeCall.status === 'connected' && (
            <View style={styles.mutedBadge}>
              <Ionicons name="mic-off" size={14} color="#FCA5A5" />
              <Text style={styles.mutedBadgeText}>
                {activeCall.peer.name.split(' ')[0]} is muted
              </Text>
            </View>
          )}

          {!activeCall.webrtcAvailable && (
            <View style={styles.noticeBox}>
              <Ionicons name="information-circle-outline" size={16} color="#93C5FD" />
              <Text style={styles.noticeText}>
                Expo Go signaling mode: run an Android dev build (npx expo run:android or EAS) to enable live WebRTC microphone audio.
              </Text>
            </View>
          )}
        </View>

        {/* Bottom Controls */}
        <View style={styles.controlsArea}>
          {activeCall.status === 'incoming' ? (
            <View style={styles.incomingRow}>
              <View style={styles.actionItem}>
                <Pressable onPress={rejectCall} style={[styles.bigCircle, styles.redBtn]}>
                  <Ionicons name="call" size={30} color="#FFFFFF" style={styles.hangupIcon} />
                </Pressable>
                <Text style={styles.controlLabel}>Decline</Text>
              </View>

              <View style={styles.actionItem}>
                <Pressable onPress={acceptCall} style={[styles.bigCircle, styles.greenBtn]}>
                  <Ionicons name="call" size={30} color="#FFFFFF" />
                </Pressable>
                <Text style={styles.controlLabel}>Accept</Text>
              </View>
            </View>
          ) : (
            <View style={styles.activeRow}>
              <View style={styles.actionItem}>
                <Pressable
                  onPress={toggleMute}
                  disabled={activeCall.status === 'ended'}
                  style={[
                    styles.ctrlCircle,
                    activeCall.muted && styles.ctrlActive,
                  ]}
                >
                  <Ionicons
                    name={activeCall.muted ? 'mic-off' : 'mic'}
                    size={26}
                    color={activeCall.muted ? '#0F172A' : '#FFFFFF'}
                  />
                </Pressable>
                <Text style={styles.controlLabel}>{activeCall.muted ? 'Unmute' : 'Mute'}</Text>
              </View>

              <View style={styles.actionItem}>
                <Pressable
                  onPress={endCall}
                  disabled={activeCall.status === 'ended'}
                  style={[styles.bigCircle, styles.redBtn]}
                >
                  <Ionicons name="call" size={30} color="#FFFFFF" style={styles.hangupIcon} />
                </Pressable>
                <Text style={styles.controlLabel}>End</Text>
              </View>

              <View style={styles.actionItem}>
                <Pressable
                  onPress={toggleSpeaker}
                  disabled={activeCall.status === 'ended'}
                  style={[
                    styles.ctrlCircle,
                    activeCall.speaker && styles.ctrlActive,
                  ]}
                >
                  <Ionicons
                    name={activeCall.speaker ? 'volume-high' : 'volume-medium-outline'}
                    size={26}
                    color={activeCall.speaker ? '#0F172A' : '#FFFFFF'}
                  />
                </Pressable>
                <Text style={styles.controlLabel}>Speaker</Text>
              </View>
            </View>
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0B1220',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingBottom: 28,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
  },
  topIconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  securityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  securityText: {
    color: '#CBD5E1',
    fontSize: 12.5,
    fontWeight: '600',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  avatarStage: {
    width: 220,
    height: 220,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  pulseRing: {
    position: 'absolute',
    width: 128,
    height: 128,
    borderRadius: 64,
    borderWidth: 2,
    borderColor: '#3B82F6',
    backgroundColor: 'rgba(59,130,246,0.18)',
  },
  peerName: {
    color: '#F8FAFC',
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.4,
    maxWidth: '90%',
  },
  statusText: {
    color: '#94A3B8',
    fontSize: 17,
    fontWeight: '600',
  },
  statusConnected: {
    color: '#34D399',
    fontVariant: ['tabular-nums'],
  },
  mutedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(239,68,68,0.18)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    marginTop: 6,
  },
  mutedBadgeText: {
    color: '#FCA5A5',
    fontSize: 12.5,
    fontWeight: '600',
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(59,130,246,0.14)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginTop: 18,
    maxWidth: 340,
  },
  noticeText: {
    flex: 1,
    color: '#BFDBFE',
    fontSize: 12,
    lineHeight: 16,
  },
  controlsArea: {
    paddingBottom: 14,
  },
  incomingRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  activeRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  actionItem: {
    alignItems: 'center',
    gap: 10,
  },
  ctrlCircle: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctrlActive: {
    backgroundColor: '#F8FAFC',
  },
  bigCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
  },
  redBtn: {
    backgroundColor: '#EF4444',
  },
  greenBtn: {
    backgroundColor: '#16A34A',
  },
  hangupIcon: {
    transform: [{ rotate: '135deg' }],
  },
  hangupIconSmall: {
    transform: [{ rotate: '135deg' }],
  },
  controlLabel: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '600',
  },
  pillOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 99,
    paddingHorizontal: 16,
    paddingTop: 4,
  },
  pillBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#16A34A',
    paddingVertical: 9,
    paddingLeft: 14,
    paddingRight: 10,
    borderRadius: 999,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  pillDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#DCFCE7',
  },
  pillText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
    maxWidth: 230,
  },
  pillHangup: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
  },
});
