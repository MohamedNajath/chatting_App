import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as Haptics from 'expo-haptics';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';

import { Conversation, Message } from '../types';
import { useAuth } from '../context/AuthContext';
import { useChat } from '../context/ChatContext';
import { useCall } from '../context/CallContext';
import { useTheme } from '../context/ThemeContext';
import { api } from '../services/api';
import { resolveMediaUrl } from '../config';
import { useResponsive } from '../utils/responsive';
import {
  formatDateDivider,
  formatDuration,
  formatLastSeen,
  isSameDay,
} from '../utils/format';
import { Avatar } from '../components/Avatar';
import { MessageBubble } from '../components/MessageBubble';
import { EmojiPickerPanel } from '../components/EmojiPickerPanel';
import { MessageActionsModal } from '../components/MessageActionsModal';
import { ImageViewerModal } from '../components/ImageViewerModal';
import { TypingDots } from '../components/TypingDots';

interface ChatScreenProps {
  conversation: Conversation;
  onBack?: () => void;
  showBackButton?: boolean;
}

type ListItem =
  | { kind: 'date'; id: string; label: string }
  | { kind: 'msg'; id: string; message: Message; showSenderHeader: boolean };

export function ChatScreen({ conversation, onBack, showBackButton = true }: ChatScreenProps) {
  const { user, serverUrl } = useAuth();
  const {
    conversations,
    messagesByConv,
    hasMoreByConv,
    typingByConv,
    onlineUserIds,
    setActiveConversationId,
    loadMessages,
    sendMessage,
    emitTyping,
    markConversationRead,
    toggleReaction,
    deleteMessage,
    removeConversation,
  } = useChat();
  const { theme } = useTheme();
  const { startAudioCall } = useCall();
  const { maxBubbleWidth, maxImageWidth } = useResponsive();

  const liveConv = useMemo(
    () => conversations.find((c) => c.id === conversation.id) || conversation,
    [conversations, conversation]
  );

  const messages = messagesByConv[liveConv.id] || [];
  const hasMore = hasMoreByConv[liveConv.id] || false;
  const typingUsers = (typingByConv[liveConv.id] || []).filter((t) => t.userId !== user?.id);

  const [draft, setDraft] = useState('');
  const [loadingInit, setLoadingInit] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showAttachSheet, setShowAttachSheet] = useState(false);
  const [showGroupInfo, setShowGroupInfo] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [actionTarget, setActionTarget] = useState<Message | null>(null);
  const [viewerImage, setViewerImage] = useState<{ url: string; title?: string } | null>(null);
  const [recordingMs, setRecordingMs] = useState(0);

  const listRef = useRef<FlatList<ListItem>>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isTypingRef = useRef(false);
  const recordIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordStartRef = useRef(0);

  // Modern expo-audio recorder (SDK 55+)
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(audioRecorder);

  const isGroup = liveConv.type === 'group';
  const otherUser = useMemo(
    () => (!isGroup ? liveConv.participants.find((p) => p.id !== user?.id) : null),
    [isGroup, liveConv.participants, user?.id]
  );
  const otherParticipantIds = useMemo(
    () => liveConv.participantIds.filter((id) => id !== user?.id),
    [liveConv.participantIds, user?.id]
  );
  const isOtherOnline = otherUser ? onlineUserIds.has(otherUser.id) || otherUser.online : false;

  const headerTitle = isGroup
    ? liveConv.name || 'Group Chat'
    : otherUser?.name || 'Direct Chat';
  const headerSubtitle = useMemo(() => {
    if (typingUsers.length > 0) {
      if (isGroup) {
        return typingUsers.length === 1
          ? `${typingUsers[0].userName.split(' ')[0]} is typing...`
          : `${typingUsers.length} people typing...`;
      }
      return 'typing...';
    }
    if (isGroup) {
      const onlineCount = liveConv.participants.filter(
        (p) => onlineUserIds.has(p.id) || p.online
      ).length;
      return `${liveConv.participants.length} members • ${onlineCount} online`;
    }
    if (isOtherOnline) return 'Online';
    return formatLastSeen(otherUser?.lastSeen);
  }, [typingUsers, isGroup, liveConv.participants, onlineUserIds, isOtherOnline, otherUser?.lastSeen]);

  // Register active conversation, fetch history, and clear unread
  useEffect(() => {
    setActiveConversationId(liveConv.id);
    let mounted = true;
    (async () => {
      setLoadingInit(true);
      try {
        await loadMessages(liveConv.id);
        if (mounted) markConversationRead(liveConv.id);
      } finally {
        if (mounted) setLoadingInit(false);
      }
    })();

    return () => {
      mounted = false;
      setActiveConversationId(null);
      if (isTypingRef.current) {
        emitTyping(liveConv.id, false);
        isTypingRef.current = false;
      }
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      if (recordIntervalRef.current) clearInterval(recordIntervalRef.current);
    };
  }, [liveConv.id]);

  // Build rows with date dividers and sender grouping headers
  const listItems = useMemo<ListItem[]>(() => {
    const out: ListItem[] = [];
    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];
      const prev = i > 0 ? messages[i - 1] : null;
      if (!prev || !isSameDay(prev.createdAt, msg.createdAt)) {
        out.push({
          kind: 'date',
          id: `date_${msg.createdAt}_${i}`,
          label: formatDateDivider(msg.createdAt),
        });
      }
      const showSenderHeader =
        !prev ||
        prev.senderId !== msg.senderId ||
        prev.type === 'system' ||
        !isSameDay(prev.createdAt, msg.createdAt);
      out.push({
        kind: 'msg',
        id: msg.id,
        message: msg,
        showSenderHeader,
      });
    }
    return out;
  }, [messages]);

  // Scroll to bottom when new messages arrive
  useEffect(() => {
    if (messages.length === 0) return;
    const t = setTimeout(() => {
      listRef.current?.scrollToEnd({ animated: true });
    }, 80);
    return () => clearTimeout(t);
  }, [messages.length, typingUsers.length]);

  const handleDraftChange = (value: string) => {
    setDraft(value);
    if (value.trim().length > 0 && !isTypingRef.current) {
      isTypingRef.current = true;
      emitTyping(liveConv.id, true);
    }
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    if (value.trim().length === 0) {
      isTypingRef.current = false;
      emitTyping(liveConv.id, false);
      return;
    }
    typingTimerRef.current = setTimeout(() => {
      isTypingRef.current = false;
      emitTyping(liveConv.id, false);
    }, 2400);
  };

  const handleSendText = async () => {
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    const replyId = replyTo?.id || null;
    setReplyTo(null);
    if (isTypingRef.current) {
      isTypingRef.current = false;
      emitTyping(liveConv.id, false);
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    await sendMessage(liveConv.id, { type: 'text', text, replyToId: replyId });
  };

  const handleLoadOlder = async () => {
    if (!hasMore || loadingMore || messages.length === 0) return;
    setLoadingMore(true);
    try {
      await loadMessages(liveConv.id, messages[0].id);
    } finally {
      setLoadingMore(false);
    }
  };

  const uploadAndSendMedia = async (params: {
    uri: string;
    name: string;
    mimeType: string;
    type: 'image' | 'file' | 'audio';
    caption?: string;
    durationMs?: number;
    width?: number;
    height?: number;
  }) => {
    setUploading(true);
    try {
      const attachment = await api.uploadFile({
        uri: params.uri,
        name: params.name,
        mimeType: params.mimeType,
        durationMs: params.durationMs,
        width: params.width,
        height: params.height,
      });
      await sendMessage(liveConv.id, {
        type: params.type,
        text: params.caption || '',
        attachment,
        replyToId: replyTo?.id || null,
      });
      setReplyTo(null);
    } catch (err: unknown) {
      Alert.alert('Upload failed', err instanceof Error ? err.message : 'Please try again');
    } finally {
      setUploading(false);
    }
  };

  const handlePickImage = async (fromCamera: boolean) => {
    setShowAttachSheet(false);
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        'Permission needed',
        fromCamera
          ? 'Please allow camera access to take photos.'
          : 'Please allow photo library access to share images.'
      );
      return;
    }

    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({ quality: 0.78 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.78 });

    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    await uploadAndSendMedia({
      uri: asset.uri,
      name: asset.fileName || `photo_${Date.now()}.jpg`,
      mimeType: asset.mimeType || 'image/jpeg',
      type: 'image',
      width: asset.width,
      height: asset.height,
    });
  };

  const handlePickDocument = async () => {
    setShowAttachSheet(false);
    const result = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    await uploadAndSendMedia({
      uri: asset.uri,
      name: asset.name || `document_${Date.now()}`,
      mimeType: asset.mimeType || 'application/octet-stream',
      type: 'file',
    });
  };

  const startRecording = async () => {
    try {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Microphone needed', 'Allow microphone access to record voice messages.');
        return;
      }
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: true,
      });
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      recordStartRef.current = Date.now();
      setRecordingMs(0);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      if (recordIntervalRef.current) clearInterval(recordIntervalRef.current);
      recordIntervalRef.current = setInterval(() => {
        setRecordingMs(Date.now() - recordStartRef.current);
      }, 200);
    } catch (err: unknown) {
      Alert.alert(
        'Recording error',
        err instanceof Error ? err.message : 'Unable to start audio recording'
      );
    }
  };

  const stopRecording = async (shouldSend: boolean) => {
    if (recordIntervalRef.current) {
      clearInterval(recordIntervalRef.current);
      recordIntervalRef.current = null;
    }
    const durationMs = Date.now() - recordStartRef.current;
    try {
      await audioRecorder.stop();
      const uri = audioRecorder.uri;
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
      setRecordingMs(0);

      if (shouldSend && uri && durationMs >= 500) {
        await uploadAndSendMedia({
          uri,
          name: `voice_${Date.now()}.m4a`,
          mimeType: 'audio/mp4',
          type: 'audio',
          durationMs,
        });
      }
    } catch {
      setRecordingMs(0);
    }
  };

  const handleOpenFile = async (message: Message) => {
    if (!message.attachment?.url) return;
    const remoteUrl = resolveMediaUrl(serverUrl, message.attachment.url);
    const safeName = (message.attachment.originalName || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
    const destination = new FileSystem.File(FileSystem.Paths.cache, `${Date.now()}_${safeName}`);
    try {
      const downloaded = await FileSystem.File.downloadFileAsync(remoteUrl, destination, {
        idempotent: true,
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(downloaded.uri, {
          dialogTitle: message.attachment.originalName,
        });
      } else {
        Alert.alert('Downloaded', `Saved to ${downloaded.uri}`);
      }
    } catch (err: unknown) {
      Alert.alert('Download failed', err instanceof Error ? err.message : 'Could not open file');
    }
  };

  const handleLongPress = useCallback((msg: Message) => {
    Haptics.selectionAsync().catch(() => {});
    setActionTarget(msg);
  }, []);

  const handleLeaveGroup = () => {
    Alert.alert('Leave Group', `Leave "${liveConv.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.leaveGroup(liveConv.id);
            setShowGroupInfo(false);
            removeConversation(liveConv.id);
            onBack?.();
          } catch (err: unknown) {
            Alert.alert('Error', err instanceof Error ? err.message : 'Could not leave group');
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView
      edges={['top', 'left', 'right', 'bottom']}
      style={[styles.safe, { backgroundColor: theme.colors.surface }]}
    >
      {/* Header */}
      <View
        style={[
          styles.header,
          { backgroundColor: theme.colors.surface, borderBottomColor: theme.colors.border },
        ]}
      >
        {showBackButton && (
          <Pressable onPress={onBack} hitSlop={10} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={23} color={theme.colors.text} />
          </Pressable>
        )}

        <Pressable
          onPress={() => isGroup && setShowGroupInfo(true)}
          style={styles.headerProfile}
        >
          <Avatar
            name={headerTitle}
            color={isGroup ? liveConv.avatarColor : otherUser?.avatarColor || liveConv.avatarColor}
            imageUrl={isGroup ? liveConv.avatarUrl : otherUser?.avatarUrl}
            baseUrl={serverUrl}
            size={40}
            online={isOtherOnline}
            isGroup={isGroup}
          />
          <View style={styles.headerTextWrap}>
            <Text style={[styles.headerTitle, { color: theme.colors.text }]} numberOfLines={1}>
              {headerTitle}
            </Text>
            <Text
              style={[
                styles.headerSub,
                {
                  color:
                    typingUsers.length > 0 || isOtherOnline
                      ? theme.colors.primary
                      : theme.colors.textMuted,
                },
              ]}
              numberOfLines={1}
            >
              {headerSubtitle}
            </Text>
          </View>
        </Pressable>

        {isGroup ? (
          <Pressable
            onPress={() => setShowGroupInfo(true)}
            hitSlop={8}
            style={styles.headerIconBtn}
          >
            <Ionicons name="information-circle-outline" size={23} color={theme.colors.textSecondary} />
          </Pressable>
        ) : (
          <Pressable
            onPress={() => startAudioCall(liveConv)}
            hitSlop={8}
            style={[
              styles.callHeaderBtn,
              { backgroundColor: theme.colors.primarySoft },
            ]}
          >
            <Ionicons name="call" size={19} color={theme.colors.primary} />
          </Pressable>
        )}
      </View>

      {/* Body with Android keyboard handling */}
      <KeyboardAvoidingView
        style={[styles.flex, { backgroundColor: theme.colors.background }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
      >
        {loadingInit && messages.length === 0 ? (
          <View style={styles.center}>
            <ActivityIndicator color={theme.colors.primary} />
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={listItems}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.messagesList}
            ListHeaderComponent={
              hasMore ? (
                <Pressable
                  onPress={handleLoadOlder}
                  disabled={loadingMore}
                  style={[styles.loadMoreBtn, { backgroundColor: theme.colors.surfaceElevated }]}
                >
                  {loadingMore ? (
                    <ActivityIndicator size="small" color={theme.colors.primary} />
                  ) : (
                    <Text style={[styles.loadMoreText, { color: theme.colors.primary }]}>
                      Load earlier messages
                    </Text>
                  )}
                </Pressable>
              ) : undefined
            }
            renderItem={({ item }) => {
              if (item.kind === 'date') {
                return (
                  <View style={styles.dateRow}>
                    <View
                      style={[
                        styles.datePill,
                        { backgroundColor: theme.colors.systemChipBg },
                      ]}
                    >
                      <Text style={[styles.dateText, { color: theme.colors.systemChipText }]}>
                        {item.label}
                      </Text>
                    </View>
                  </View>
                );
              }
              return (
                <MessageBubble
                  message={item.message}
                  isMine={item.message.senderId === user?.id}
                  isGroup={isGroup}
                  showSenderHeader={item.showSenderHeader}
                  serverUrl={serverUrl}
                  currentUserId={user?.id || ''}
                  otherParticipantIds={otherParticipantIds}
                  maxBubbleWidth={maxBubbleWidth}
                  maxImageWidth={maxImageWidth}
                  onLongPress={handleLongPress}
                  onPressReaction={(m, emoji) => toggleReaction(liveConv.id, m.id, emoji)}
                  onOpenImage={(url, title) => setViewerImage({ url, title })}
                  onOpenFile={handleOpenFile}
                  onCallBack={!isGroup ? () => startAudioCall(liveConv) : undefined}
                />
              );
            }}
            ListFooterComponent={
              typingUsers.length > 0 ? (
                <View style={styles.typingRow}>
                  <View
                    style={[
                      styles.typingBubble,
                      {
                        backgroundColor: theme.colors.bubbleIn,
                        borderColor: theme.colors.border,
                      },
                    ]}
                  >
                    <TypingDots />
                  </View>
                </View>
              ) : undefined
            }
            ListEmptyComponent={
              <View style={styles.emptyWrap}>
                <Text style={[styles.emptyTitle, { color: theme.colors.text }]}>
                  Say hi 👋
                </Text>
                <Text style={[styles.emptySub, { color: theme.colors.textMuted }]}>
                  Messages, photos, files, and voice notes appear here in real time.
                </Text>
              </View>
            }
          />
        )}

        {/* Uploading progress banner */}
        {uploading && (
          <View
            style={[
              styles.uploadingBar,
              { backgroundColor: theme.colors.primarySoft, borderTopColor: theme.colors.border },
            ]}
          >
            <ActivityIndicator size="small" color={theme.colors.primary} />
            <Text style={[styles.uploadingText, { color: theme.colors.primary }]}>
              Uploading media...
            </Text>
          </View>
        )}

        {/* Reply preview banner */}
        {replyTo && (
          <View
            style={[
              styles.replyBanner,
              {
                backgroundColor: theme.colors.surface,
                borderTopColor: theme.colors.border,
              },
            ]}
          >
            <View
              style={[styles.replyStrip, { backgroundColor: theme.colors.primary }]}
            />
            <View style={styles.replyContent}>
              <Text style={[styles.replyBannerTitle, { color: theme.colors.primary }]}>
                Replying to {replyTo.senderId === user?.id ? 'yourself' : replyTo.senderName}
              </Text>
              <Text
                style={[styles.replyBannerText, { color: theme.colors.textSecondary }]}
                numberOfLines={1}
              >
                {replyTo.text ||
                  (replyTo.type === 'image'
                    ? '📷 Photo'
                    : replyTo.type === 'audio'
                      ? '🎤 Voice message'
                      : `📎 ${replyTo.attachment?.originalName || 'File'}`)}
              </Text>
            </View>
            <Pressable onPress={() => setReplyTo(null)} hitSlop={8}>
              <Ionicons name="close-circle" size={20} color={theme.colors.textMuted} />
            </Pressable>
          </View>
        )}

        {/* Composer */}
        <View
          style={[
            styles.composer,
            { backgroundColor: theme.colors.surface, borderTopColor: theme.colors.border },
          ]}
        >
          {recorderState.isRecording ? (
            <View
              style={[
                styles.recordingBar,
                { backgroundColor: theme.colors.dangerSoft },
              ]}
            >
              <Pressable onPress={() => stopRecording(false)} hitSlop={8} style={styles.recCancel}>
                <Ionicons name="trash-outline" size={20} color={theme.colors.danger} />
              </Pressable>
              <View style={styles.recCenter}>
                <View style={[styles.recDot, { backgroundColor: theme.colors.danger }]} />
                <Text style={[styles.recText, { color: theme.colors.danger }]}>
                  Recording {formatDuration(recordingMs)}
                </Text>
              </View>
              <Pressable
                onPress={() => stopRecording(true)}
                style={[styles.sendCircle, { backgroundColor: theme.colors.primary }]}
              >
                <Ionicons name="send" size={18} color="#FFFFFF" />
              </Pressable>
            </View>
          ) : (
            <>
              <View
                style={[
                  styles.inputShell,
                  { backgroundColor: theme.colors.inputBg, borderColor: theme.colors.border },
                ]}
              >
                <Pressable
                  onPress={() => setShowEmoji((v) => !v)}
                  hitSlop={8}
                  style={styles.inlineBtn}
                >
                  <Ionicons
                    name={showEmoji ? 'keypad-outline' : 'happy-outline'}
                    size={22}
                    color={showEmoji ? theme.colors.primary : theme.colors.textSecondary}
                  />
                </Pressable>

                <TextInput
                  value={draft}
                  onChangeText={handleDraftChange}
                  onFocus={() => setShowEmoji(false)}
                  placeholder="Message..."
                  placeholderTextColor={theme.colors.textMuted}
                  multiline
                  maxLength={4000}
                  style={[styles.input, { color: theme.colors.text }]}
                />

                <Pressable
                  onPress={() => {
                    setShowEmoji(false);
                    setShowAttachSheet(true);
                  }}
                  hitSlop={8}
                  style={styles.inlineBtn}
                >
                  <Ionicons name="attach" size={22} color={theme.colors.textSecondary} />
                </Pressable>

                {!draft.trim() && (
                  <Pressable
                    onPress={() => handlePickImage(true)}
                    hitSlop={8}
                    style={styles.inlineBtn}
                  >
                    <Ionicons name="camera-outline" size={22} color={theme.colors.textSecondary} />
                  </Pressable>
                )}
              </View>

              {draft.trim() ? (
                <Pressable
                  onPress={handleSendText}
                  style={[styles.sendCircle, { backgroundColor: theme.colors.primary }]}
                >
                  <Ionicons name="send" size={18} color="#FFFFFF" style={{ marginLeft: 2 }} />
                </Pressable>
              ) : (
                <Pressable
                  onPress={startRecording}
                  style={[styles.sendCircle, { backgroundColor: theme.colors.primary }]}
                >
                  <Ionicons name="mic" size={20} color="#FFFFFF" />
                </Pressable>
              )}
            </>
          )}
        </View>

        {showEmoji && (
          <EmojiPickerPanel
            onSelect={(emoji) => handleDraftChange(`${draft}${emoji}`)}
            onBackspace={() => handleDraftChange(Array.from(draft).slice(0, -1).join(''))}
            onClose={() => setShowEmoji(false)}
          />
        )}
      </KeyboardAvoidingView>

      {/* Attachment Sheet */}
      <Modal
        visible={showAttachSheet}
        transparent
        animationType="fade"
        onRequestClose={() => setShowAttachSheet(false)}
      >
        <Pressable
          style={[styles.sheetBackdrop, { backgroundColor: theme.colors.overlay }]}
          onPress={() => setShowAttachSheet(false)}
        >
          <View
            style={[
              styles.attachSheet,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <Text style={[styles.sheetTitle, { color: theme.colors.text }]}>Share Media</Text>
            <View style={styles.attachGrid}>
              <Pressable onPress={() => handlePickImage(false)} style={styles.attachItem}>
                <View style={[styles.attachIcon, { backgroundColor: '#DBEAFE' }]}>
                  <Ionicons name="image" size={24} color="#2563EB" />
                </View>
                <Text style={[styles.attachLabel, { color: theme.colors.text }]}>Gallery</Text>
              </Pressable>

              <Pressable onPress={() => handlePickImage(true)} style={styles.attachItem}>
                <View style={[styles.attachIcon, { backgroundColor: '#FCE7F3' }]}>
                  <Ionicons name="camera" size={24} color="#DB2777" />
                </View>
                <Text style={[styles.attachLabel, { color: theme.colors.text }]}>Camera</Text>
              </Pressable>

              <Pressable onPress={handlePickDocument} style={styles.attachItem}>
                <View style={[styles.attachIcon, { backgroundColor: '#CCFBF1' }]}>
                  <Ionicons name="document-text" size={24} color="#0D9488" />
                </View>
                <Text style={[styles.attachLabel, { color: theme.colors.text }]}>Document</Text>
              </Pressable>
            </View>
          </View>
        </Pressable>
      </Modal>

      {/* Group Info Modal */}
      <Modal
        visible={showGroupInfo}
        transparent
        animationType="slide"
        onRequestClose={() => setShowGroupInfo(false)}
      >
        <Pressable
          style={[styles.sheetBackdrop, { backgroundColor: theme.colors.overlay }]}
          onPress={() => setShowGroupInfo(false)}
        >
          <Pressable
            style={[
              styles.groupSheet,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <View style={styles.groupHeader}>
              <Avatar
                name={liveConv.name}
                color={liveConv.avatarColor}
                size={60}
                isGroup
              />
              <Text style={[styles.groupTitle, { color: theme.colors.text }]}>
                {liveConv.name}
              </Text>
              {liveConv.description ? (
                <Text style={[styles.groupDesc, { color: theme.colors.textSecondary }]}>
                  {liveConv.description}
                </Text>
              ) : null}
            </View>

            <Text style={[styles.membersHeading, { color: theme.colors.textSecondary }]}>
              Members ({liveConv.participants.length})
            </Text>
            <ScrollView style={{ maxHeight: 240 }}>
              {liveConv.participants.map((p) => {
                const online = onlineUserIds.has(p.id) || p.online;
                return (
                  <View key={p.id} style={styles.memberRow}>
                    <Avatar
                      name={p.name}
                      color={p.avatarColor}
                      imageUrl={p.avatarUrl}
                      baseUrl={serverUrl}
                      size={40}
                      online={online}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.memberName, { color: theme.colors.text }]}>
                        {p.name} {p.id === user?.id ? '(You)' : ''}
                      </Text>
                      <Text style={{ fontSize: 12, color: online ? theme.colors.online : theme.colors.textMuted }}>
                        {online ? 'Online' : formatLastSeen(p.lastSeen)}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </ScrollView>

            <Pressable
              onPress={handleLeaveGroup}
              style={[styles.leaveBtn, { backgroundColor: theme.colors.dangerSoft }]}
            >
              <Ionicons name="exit-outline" size={18} color={theme.colors.danger} />
              <Text style={[styles.leaveText, { color: theme.colors.danger }]}>Leave Group</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Long-press Actions */}
      <MessageActionsModal
        message={actionTarget}
        isMine={actionTarget?.senderId === user?.id}
        onClose={() => setActionTarget(null)}
        onReact={(emoji) => actionTarget && toggleReaction(liveConv.id, actionTarget.id, emoji)}
        onReply={() => actionTarget && setReplyTo(actionTarget)}
        onDelete={() => actionTarget && deleteMessage(liveConv.id, actionTarget.id)}
      />

      {/* Full-screen Photo Viewer */}
      <ImageViewerModal
        url={viewerImage?.url || null}
        title={viewerImage?.title}
        onClose={() => setViewerImage(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  backBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerProfile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerTextWrap: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 16.5,
    fontWeight: '700',
  },
  headerSub: {
    fontSize: 12.5,
    fontWeight: '500',
    marginTop: 1,
  },
  headerIconBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  callHeaderBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 2,
  },
  messagesList: {
    paddingVertical: 12,
    flexGrow: 1,
  },
  loadMoreBtn: {
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    marginBottom: 10,
  },
  loadMoreText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  dateRow: {
    alignItems: 'center',
    marginVertical: 10,
  },
  datePill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
  },
  dateText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  typingRow: {
    paddingHorizontal: 14,
    marginTop: 4,
    alignItems: 'flex-start',
  },
  typingBubble: {
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderWidth: StyleSheet.hairlineWidth,
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 36,
    paddingVertical: 60,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 6,
  },
  emptySub: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  uploadingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 7,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  uploadingText: {
    fontSize: 13,
    fontWeight: '600',
  },
  replyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  replyStrip: {
    width: 3,
    alignSelf: 'stretch',
    borderRadius: 2,
  },
  replyContent: {
    flex: 1,
  },
  replyBannerTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  replyBannerText: {
    fontSize: 13,
    marginTop: 1,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  inputShell: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 8,
    paddingVertical: 4,
    minHeight: 46,
    maxHeight: 130,
  },
  inlineBtn: {
    width: 34,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    fontSize: 15.5,
    paddingHorizontal: 6,
    paddingTop: 7,
    paddingBottom: 7,
    maxHeight: 112,
  },
  sendCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
  },
  recordingBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 24,
    paddingLeft: 10,
    paddingRight: 2,
    paddingVertical: 2,
    height: 48,
  },
  recCancel: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  recDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  recText: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  sheetBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: 16,
  },
  attachSheet: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 20,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 16,
  },
  attachGrid: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  attachItem: {
    alignItems: 'center',
    gap: 8,
  },
  attachIcon: {
    width: 58,
    height: 58,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  groupSheet: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 20,
    gap: 12,
  },
  groupHeader: {
    alignItems: 'center',
    gap: 6,
  },
  groupTitle: {
    fontSize: 19,
    fontWeight: '800',
    marginTop: 4,
  },
  groupDesc: {
    fontSize: 13.5,
    textAlign: 'center',
  },
  membersHeading: {
    fontSize: 12.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 7,
  },
  memberName: {
    fontSize: 15,
    fontWeight: '600',
  },
  leaveBtn: {
    height: 44,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 4,
  },
  leaveText: {
    fontSize: 14.5,
    fontWeight: '700',
  },
});
