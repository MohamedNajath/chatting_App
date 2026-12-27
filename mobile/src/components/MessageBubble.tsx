import React from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Message } from '../types';
import { useTheme } from '../context/ThemeContext';
import { resolveMediaUrl } from '../config';
import { formatFileSize, formatTime, isEmojiOnly } from '../utils/format';
import { VoiceNotePlayer } from './VoiceNotePlayer';
import { Avatar } from './Avatar';

interface MessageBubbleProps {
  message: Message;
  isMine: boolean;
  isGroup: boolean;
  showSenderHeader: boolean;
  serverUrl: string;
  currentUserId: string;
  otherParticipantIds: string[];
  maxBubbleWidth: number;
  maxImageWidth: number;
  onLongPress: (message: Message) => void;
  onPressReaction: (message: Message, emoji: string) => void;
  onOpenImage: (url: string, title?: string) => void;
  onOpenFile: (message: Message) => void;
  onCallBack?: () => void;
}

export function MessageBubble({
  message,
  isMine,
  isGroup,
  showSenderHeader,
  serverUrl,
  currentUserId,
  otherParticipantIds,
  maxBubbleWidth,
  maxImageWidth,
  onLongPress,
  onPressReaction,
  onOpenImage,
  onOpenFile,
  onCallBack,
}: MessageBubbleProps) {
  const { theme } = useTheme();

  if (message.type === 'system') {
    return (
      <View style={styles.systemWrap}>
        <View style={[styles.systemChip, { backgroundColor: theme.colors.systemChipBg }]}>
          <Text style={[styles.systemText, { color: theme.colors.systemChipText }]}>
            {message.text}
          </Text>
        </View>
      </View>
    );
  }

  if (message.type === 'call') {
    const isMissed =
      message.callMeta?.status === 'missed' ||
      message.callMeta?.status === 'declined' ||
      message.callMeta?.status === 'busy';
    return (
      <View style={styles.systemWrap}>
        <Pressable
          onPress={onCallBack}
          style={({ pressed }) => [
            styles.callChip,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <View
            style={[
              styles.callIconDot,
              {
                backgroundColor: isMissed
                  ? theme.colors.dangerSoft
                  : theme.isDark
                    ? 'rgba(34,197,94,0.18)'
                    : '#DCFCE7',
              },
            ]}
          >
            <Ionicons
              name={isMissed ? 'call-outline' : 'call'}
              size={14}
              color={isMissed ? theme.colors.danger : theme.colors.online}
            />
          </View>
          <Text
            style={[
              styles.callChipText,
              { color: isMissed ? theme.colors.danger : theme.colors.text },
            ]}
          >
            {message.text}
          </Text>
          <Text style={[styles.callChipTime, { color: theme.colors.textMuted }]}>
            {formatTime(message.createdAt)}
          </Text>
        </Pressable>
      </View>
    );
  }

  const emojiOnly =
    !message.deleted &&
    message.type === 'text' &&
    !message.replyTo &&
    isEmojiOnly(message.text);

  const reactionEntries = Object.entries(message.reactions || {}).filter(
    ([, users]) => Array.isArray(users) && users.length > 0
  );

  const textColor = isMine ? theme.colors.bubbleOutText : theme.colors.bubbleInText;
  const metaColor = isMine ? theme.colors.bubbleOutMeta : theme.colors.bubbleInMeta;

  const isReadByAll =
    otherParticipantIds.length > 0 &&
    otherParticipantIds.every((id) => message.readBy?.includes(id));
  const isReadByAny = otherParticipantIds.some((id) => message.readBy?.includes(id));
  const isDelivered = otherParticipantIds.some((id) => message.deliveredTo?.includes(id));

  const renderTicks = () => {
    if (!isMine) return null;
    if (message.failed) {
      return <Ionicons name="alert-circle" size={14} color="#FCA5A5" />;
    }
    if (message.pending) {
      return <ActivityIndicator size={10} color={metaColor} />;
    }
    if (isReadByAll || (!isGroup && isReadByAny)) {
      return <Ionicons name="checkmark-done" size={15} color={theme.colors.readTick} />;
    }
    if (isDelivered) {
      return <Ionicons name="checkmark-done" size={15} color={metaColor} />;
    }
    return <Ionicons name="checkmark" size={15} color={metaColor} />;
  };

  const mediaUrl = message.attachment?.url
    ? resolveMediaUrl(serverUrl, message.attachment.url)
    : '';

  return (
    <View style={[styles.row, isMine ? styles.rowMine : styles.rowOther]}>
      {!isMine && isGroup && (
        <View style={styles.senderAvatarSlot}>
          {showSenderHeader ? (
            <Avatar
              name={message.senderName}
              color={message.senderAvatarColor || '#64748B'}
              imageUrl={message.senderAvatarUrl}
              baseUrl={serverUrl}
              size={28}
            />
          ) : null}
        </View>
      )}

      <View style={[styles.bubbleColumn, isMine ? styles.alignEnd : styles.alignStart]}>
        <Pressable
          onLongPress={() => !message.deleted && onLongPress(message)}
          delayLongPress={260}
          style={({ pressed }) => [
            emojiOnly ? styles.emojiOnlyWrap : styles.bubble,
            !emojiOnly && {
              maxWidth: maxBubbleWidth,
              backgroundColor: isMine ? theme.colors.bubbleOut : theme.colors.bubbleIn,
              borderColor: isMine ? 'transparent' : theme.colors.border,
              borderWidth: isMine ? 0 : StyleSheet.hairlineWidth,
              borderBottomRightRadius: isMine ? 5 : 18,
              borderBottomLeftRadius: isMine ? 18 : 5,
            },
            pressed && !message.deleted && { opacity: 0.88 },
          ]}
        >
          {!isMine && isGroup && showSenderHeader && !emojiOnly && (
            <Text
              style={[
                styles.senderName,
                { color: message.senderAvatarColor || theme.colors.primary },
              ]}
              numberOfLines={1}
            >
              {message.senderName}
            </Text>
          )}

          {message.replyTo && !message.deleted && (
            <View
              style={[
                styles.replyBox,
                {
                  backgroundColor: isMine
                    ? 'rgba(255,255,255,0.16)'
                    : theme.colors.surfaceMuted,
                  borderLeftColor: isMine ? '#FFFFFF' : theme.colors.primary,
                },
              ]}
            >
              <Text
                style={[
                  styles.replyAuthor,
                  { color: isMine ? '#FFFFFF' : theme.colors.primary },
                ]}
                numberOfLines={1}
              >
                {message.replyTo.senderId === currentUserId
                  ? 'You'
                  : message.replyTo.senderName}
              </Text>
              <Text
                style={[styles.replyText, { color: metaColor }]}
                numberOfLines={1}
              >
                {message.replyTo.text ||
                  (message.replyTo.type === 'image'
                    ? '📷 Photo'
                    : message.replyTo.type === 'audio'
                      ? '🎤 Voice message'
                      : `📎 ${message.replyTo.attachmentName || 'File'}`)}
              </Text>
            </View>
          )}

          {message.deleted ? (
            <View style={styles.deletedRow}>
              <Ionicons name="ban-outline" size={14} color={metaColor} />
              <Text style={[styles.deletedText, { color: metaColor }]}>
                This message was deleted
              </Text>
            </View>
          ) : (
            <>
              {message.type === 'image' && mediaUrl ? (
                <Pressable
                  onPress={() => onOpenImage(mediaUrl, message.attachment?.originalName)}
                  onLongPress={() => onLongPress(message)}
                  style={styles.imageWrap}
                >
                  <Image
                    source={{ uri: mediaUrl }}
                    resizeMode="cover"
                    style={{
                      width: maxImageWidth,
                      height: Math.min(260, Math.round(maxImageWidth * 0.78)),
                      borderRadius: 12,
                      backgroundColor: theme.colors.surfaceMuted,
                    }}
                  />
                </Pressable>
              ) : null}

              {message.type === 'audio' && mediaUrl ? (
                <VoiceNotePlayer
                  uri={mediaUrl}
                  durationMs={message.attachment?.durationMs}
                  isMine={isMine}
                  tintColor={textColor}
                  mutedColor={metaColor}
                  trackBg={theme.colors.primarySoft}
                />
              ) : null}

              {message.type === 'file' && message.attachment ? (
                <Pressable
                  onPress={() => onOpenFile(message)}
                  onLongPress={() => onLongPress(message)}
                  style={[
                    styles.fileCard,
                    {
                      backgroundColor: isMine
                        ? 'rgba(255,255,255,0.16)'
                        : theme.colors.surfaceMuted,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.fileIconBox,
                      {
                        backgroundColor: isMine
                          ? 'rgba(255,255,255,0.22)'
                          : theme.colors.primarySoft,
                      },
                    ]}
                  >
                    <Ionicons
                      name="document-text"
                      size={20}
                      color={isMine ? '#FFFFFF' : theme.colors.primary}
                    />
                  </View>
                  <View style={styles.fileMeta}>
                    <Text
                      style={[styles.fileName, { color: textColor }]}
                      numberOfLines={1}
                    >
                      {message.attachment.originalName}
                    </Text>
                    <Text style={[styles.fileSize, { color: metaColor }]}>
                      {formatFileSize(message.attachment.size)} • Tap to open
                    </Text>
                  </View>
                  <Ionicons name="download-outline" size={18} color={metaColor} />
                </Pressable>
              ) : null}

              {message.text ? (
                <Text
                  style={
                    emojiOnly
                      ? styles.emojiOnlyText
                      : [
                          styles.text,
                          {
                            color: textColor,
                            marginTop:
                              message.type === 'image' || message.type === 'file' ? 6 : 0,
                          },
                        ]
                  }
                >
                  {message.text}
                </Text>
              ) : null}
            </>
          )}

          <View style={[styles.metaRow, emojiOnly && styles.emojiMetaRow]}>
            <Text
              style={[
                styles.time,
                { color: emojiOnly ? theme.colors.textMuted : metaColor },
              ]}
            >
              {formatTime(message.createdAt)}
            </Text>
            {renderTicks()}
          </View>
        </Pressable>

        {reactionEntries.length > 0 && (
          <View
            style={[
              styles.reactionsRow,
              isMine ? styles.reactionsMine : styles.reactionsOther,
            ]}
          >
            {reactionEntries.map(([emoji, users]) => {
              const reactedByMe = users.includes(currentUserId);
              return (
                <Pressable
                  key={emoji}
                  onPress={() => onPressReaction(message, emoji)}
                  style={[
                    styles.reactionChip,
                    {
                      backgroundColor: reactedByMe
                        ? theme.colors.primarySoft
                        : theme.colors.surfaceElevated,
                      borderColor: reactedByMe
                        ? theme.colors.primary
                        : theme.colors.border,
                    },
                  ]}
                >
                  <Text style={styles.reactionEmoji}>{emoji}</Text>
                  {users.length > 1 && (
                    <Text
                      style={[
                        styles.reactionCount,
                        {
                          color: reactedByMe
                            ? theme.colors.primary
                            : theme.colors.textSecondary,
                        },
                      ]}
                    >
                      {users.length}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  systemWrap: {
    alignItems: 'center',
    marginVertical: 8,
    paddingHorizontal: 20,
  },
  systemChip: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  systemText: {
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
  },
  callChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 6,
    paddingLeft: 8,
    paddingRight: 12,
  },
  callIconDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  callChipText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  callChipTime: {
    fontSize: 11,
    fontWeight: '500',
  },
  row: {
    flexDirection: 'row',
    marginVertical: 2.5,
    paddingHorizontal: 12,
  },
  rowMine: {
    justifyContent: 'flex-end',
  },
  rowOther: {
    justifyContent: 'flex-start',
    alignItems: 'flex-end',
  },
  senderAvatarSlot: {
    width: 32,
    marginRight: 6,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  bubbleColumn: {
    flexShrink: 1,
  },
  alignEnd: {
    alignItems: 'flex-end',
  },
  alignStart: {
    alignItems: 'flex-start',
  },
  bubble: {
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 8,
    elevation: 1,
    shadowColor: '#0F172A',
    shadowOpacity: 0.05,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  emojiOnlyWrap: {
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  emojiOnlyText: {
    fontSize: 40,
    lineHeight: 48,
  },
  senderName: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 3,
  },
  replyBox: {
    borderLeftWidth: 3,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginBottom: 6,
  },
  replyAuthor: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  replyText: {
    fontSize: 12,
    marginTop: 1,
  },
  deletedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 2,
  },
  deletedText: {
    fontSize: 13.5,
    fontStyle: 'italic',
  },
  imageWrap: {
    overflow: 'hidden',
    borderRadius: 12,
  },
  fileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 12,
    padding: 8,
    minWidth: 210,
  },
  fileIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileMeta: {
    flex: 1,
  },
  fileName: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  fileSize: {
    fontSize: 11,
    marginTop: 2,
  },
  text: {
    fontSize: 15,
    lineHeight: 21,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: 3,
  },
  emojiMetaRow: {
    marginTop: 1,
  },
  time: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  reactionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: -6,
    marginBottom: 3,
    paddingHorizontal: 6,
  },
  reactionsMine: {
    justifyContent: 'flex-end',
  },
  reactionsOther: {
    justifyContent: 'flex-start',
  },
  reactionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
    elevation: 1,
  },
  reactionEmoji: {
    fontSize: 12.5,
  },
  reactionCount: {
    fontSize: 11,
    fontWeight: '700',
  },
});
