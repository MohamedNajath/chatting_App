import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { formatDuration } from '../utils/format';

interface VoiceNotePlayerProps {
  uri: string;
  durationMs?: number | null;
  isMine: boolean;
  tintColor: string;
  mutedColor: string;
  trackBg: string;
}

const BAR_COUNT = 22;

export function VoiceNotePlayer({
  uri,
  durationMs,
  isMine,
  tintColor,
  mutedColor,
  trackBg,
}: VoiceNotePlayerProps) {
  const player = useAudioPlayer({ uri });
  const status = useAudioPlayerStatus(player);

  const totalSeconds =
    status.duration && status.duration > 0
      ? status.duration
      : durationMs
        ? durationMs / 1000
        : 0;
  const currentSeconds = status.currentTime || 0;
  const progress = totalSeconds > 0 ? Math.min(1, currentSeconds / totalSeconds) : 0;

  // Deterministic pseudo-waveform bars derived from URI so each voice note looks natural
  const bars = useMemo(() => {
    let seed = 0;
    for (let i = 0; i < uri.length; i++) {
      seed = (seed * 31 + uri.charCodeAt(i)) % 997;
    }
    return Array.from({ length: BAR_COUNT }, (_, idx) => {
      const wave = Math.abs(Math.sin((idx + 1) * 0.72 + seed * 0.13));
      return Math.round(7 + wave * 17);
    });
  }, [uri]);

  const handleToggle = () => {
    if (status.playing) {
      player.pause();
    } else {
      if (totalSeconds > 0 && currentSeconds >= totalSeconds - 0.15) {
        player.seekTo(0);
      }
      player.play();
    }
  };

  return (
    <View style={styles.container}>
      <Pressable
        onPress={handleToggle}
        hitSlop={8}
        style={[
          styles.playBtn,
          {
            backgroundColor: isMine ? 'rgba(255,255,255,0.22)' : trackBg,
          },
        ]}
      >
        <Ionicons
          name={status.playing ? 'pause' : 'play'}
          size={18}
          color={tintColor}
          style={status.playing ? undefined : { marginLeft: 2 }}
        />
      </Pressable>

      <View style={styles.waveWrap}>
        <View style={styles.barsRow}>
          {bars.map((height, idx) => {
            const ratio = idx / BAR_COUNT;
            const active = ratio <= progress && (status.playing || currentSeconds > 0);
            return (
              <View
                key={idx}
                style={[
                  styles.bar,
                  {
                    height,
                    backgroundColor: active ? tintColor : mutedColor,
                    opacity: active ? 1 : 0.45,
                  },
                ]}
              />
            );
          })}
        </View>
        <Text style={[styles.duration, { color: mutedColor }]}>
          {status.playing || currentSeconds > 0
            ? `${formatDuration(currentSeconds, true)} / ${formatDuration(totalSeconds, true)}`
            : formatDuration(totalSeconds, true)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 205,
    paddingVertical: 2,
  },
  playBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waveWrap: {
    flex: 1,
    gap: 4,
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
    height: 26,
  },
  bar: {
    flex: 1,
    minWidth: 2.5,
    borderRadius: 2,
  },
  duration: {
    fontSize: 11,
    fontWeight: '600',
  },
});
