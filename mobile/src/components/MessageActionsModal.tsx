import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Message } from '../types';
import { QUICK_REACTIONS } from '../theme';
import { useTheme } from '../context/ThemeContext';

interface MessageActionsModalProps {
  message: Message | null;
  isMine: boolean;
  onClose: () => void;
  onReact: (emoji: string) => void;
  onReply: () => void;
  onDelete: () => void;
}

export function MessageActionsModal({
  message,
  isMine,
  onClose,
  onReact,
  onReply,
  onDelete,
}: MessageActionsModalProps) {
  const { theme } = useTheme();
  if (!message) return null;

  return (
    <Modal visible={Boolean(message)} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: theme.colors.overlay }]}
        onPress={onClose}
      >
        <Pressable
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <View style={styles.reactionRow}>
            {QUICK_REACTIONS.map((emoji) => (
              <Pressable
                key={emoji}
                onPress={() => {
                  onReact(emoji);
                  onClose();
                }}
                style={({ pressed }) => [
                  styles.reactionBtn,
                  { backgroundColor: theme.colors.surfaceMuted },
                  pressed && { transform: [{ scale: 1.15 }] },
                ]}
              >
                <Text style={styles.reactionText}>{emoji}</Text>
              </Pressable>
            ))}
          </View>

          <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />

          <Pressable
            onPress={() => {
              onReply();
              onClose();
            }}
            style={styles.actionRow}
          >
            <Ionicons name="return-up-back-outline" size={20} color={theme.colors.text} />
            <Text style={[styles.actionLabel, { color: theme.colors.text }]}>Reply</Text>
          </Pressable>

          {isMine && !message.deleted && (
            <Pressable
              onPress={() => {
                onDelete();
                onClose();
              }}
              style={styles.actionRow}
            >
              <Ionicons name="trash-outline" size={20} color={theme.colors.danger} />
              <Text style={[styles.actionLabel, { color: theme.colors.danger }]}>
                Delete for everyone
              </Text>
            </Pressable>
          )}

          <Pressable onPress={onClose} style={[styles.actionRow, { justifyContent: 'center' }]}>
            <Text style={[styles.cancelText, { color: theme.colors.textMuted }]}>Cancel</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: 16,
  },
  sheet: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  reactionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingBottom: 12,
    gap: 6,
  },
  reactionBtn: {
    flex: 1,
    aspectRatio: 1,
    maxWidth: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reactionText: {
    fontSize: 22,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginBottom: 4,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 6,
  },
  actionLabel: {
    fontSize: 15.5,
    fontWeight: '600',
  },
  cancelText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
