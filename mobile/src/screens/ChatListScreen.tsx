import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Conversation } from '../types';
import { useAuth } from '../context/AuthContext';
import { useChat } from '../context/ChatContext';
import { useTheme } from '../context/ThemeContext';
import { Avatar } from '../components/Avatar';
import { formatChatListTime } from '../utils/format';
import { useResponsive } from '../utils/responsive';

type FilterTab = 'all' | 'unread' | 'groups';

interface ChatListScreenProps {
  selectedId?: string | null;
  onSelectConversation: (conversation: Conversation) => void;
  onOpenNewChat: () => void;
  onOpenProfile: () => void;
}

export function ChatListScreen({
  selectedId,
  onSelectConversation,
  onOpenNewChat,
  onOpenProfile,
}: ChatListScreenProps) {
  const { user, serverUrl } = useAuth();
  const {
    conversations,
    typingByConv,
    onlineUserIds,
    connected,
    loadingConversations,
    refreshConversations,
  } = useChat();
  const { theme, toggleTheme } = useTheme();
  const { horizontalPadding } = useResponsive();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterTab>('all');

  const getConversationMeta = (conv: Conversation) => {
    if (conv.type === 'group') {
      return {
        title: conv.name || 'Group Chat',
        color: conv.avatarColor || '#4F46E5',
        avatarUrl: conv.avatarUrl,
        online: false,
        isGroup: true,
      };
    }
    const other =
      conv.participants.find((p) => p.id !== user?.id) || conv.participants[0];
    return {
      title: other?.name || 'Direct Chat',
      color: other?.avatarColor || conv.avatarColor || '#2563EB',
      avatarUrl: other?.avatarUrl || null,
      online: other ? onlineUserIds.has(other.id) || other.online : false,
      isGroup: false,
    };
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (filter === 'unread' && conv.unreadCount <= 0) return false;
      if (filter === 'groups' && conv.type !== 'group') return false;
      if (!q) return true;
      const meta = getConversationMeta(conv);
      return (
        meta.title.toLowerCase().includes(q) ||
        (conv.lastMessage?.text || '').toLowerCase().includes(q)
      );
    });
  }, [conversations, search, filter, user?.id, onlineUserIds]);

  const totalUnread = useMemo(
    () => conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0),
    [conversations]
  );

  const renderPreview = (conv: Conversation) => {
    const typing = typingByConv[conv.id];
    if (typing && typing.length > 0) {
      const label =
        conv.type === 'group' ? `${typing[0].userName.split(' ')[0]} is typing...` : 'typing...';
      return (
        <Text style={[styles.previewTyping, { color: theme.colors.primary }]} numberOfLines={1}>
          {label}
        </Text>
      );
    }

    const lm = conv.lastMessage;
    if (!lm) {
      return (
        <Text style={[styles.preview, { color: theme.colors.textMuted }]} numberOfLines={1}>
          No messages yet — say hello!
        </Text>
      );
    }

    const isMine = lm.senderId === user?.id;
    const prefix =
      lm.type === 'system' || lm.type === 'call'
        ? ''
        : isMine
          ? 'You: '
          : conv.type === 'group'
            ? `${lm.senderName.split(' ')[0]}: `
            : '';

    let body = lm.text;
    if (lm.deleted) {
      body = 'This message was deleted';
    } else if (lm.type === 'call') {
      body = `📞 ${lm.text || 'Audio call'}`;
    } else if (!body) {
      if (lm.type === 'image') body = '📷 Photo';
      else if (lm.type === 'audio') body = '🎤 Voice message';
      else if (lm.type === 'file') body = `📎 ${lm.attachment?.originalName || 'File'}`;
    }

    return (
      <Text
        style={[
          styles.preview,
          {
            color: conv.unreadCount > 0 ? theme.colors.text : theme.colors.textSecondary,
            fontWeight: conv.unreadCount > 0 ? '600' : '400',
            fontStyle: lm.deleted ? 'italic' : 'normal',
          },
        ]}
        numberOfLines={1}
      >
        {prefix}
        {body}
      </Text>
    );
  };

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.colors.surface }]}
    >
      {/* Header */}
      <View
        style={[
          styles.header,
          { paddingHorizontal: horizontalPadding, borderBottomColor: theme.colors.border },
        ]}
      >
        <View style={styles.headerLeft}>
          <Text style={[styles.headerTitle, { color: theme.colors.text }]}>PulseChat</Text>
          <View
            style={[
              styles.connPill,
              {
                backgroundColor: connected
                  ? theme.isDark
                    ? 'rgba(34,197,94,0.16)'
                    : '#DCFCE7'
                  : theme.colors.surfaceMuted,
              },
            ]}
          >
            <View
              style={[
                styles.connDot,
                { backgroundColor: connected ? theme.colors.online : theme.colors.warning },
              ]}
            />
            <Text
              style={[
                styles.connText,
                { color: connected ? theme.colors.online : theme.colors.textMuted },
              ]}
            >
              {connected ? 'Live' : 'Syncing'}
            </Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          <Pressable
            onPress={toggleTheme}
            hitSlop={8}
            style={[styles.iconBtn, { backgroundColor: theme.colors.surfaceMuted }]}
          >
            <Ionicons
              name={theme.isDark ? 'sunny-outline' : 'moon-outline'}
              size={19}
              color={theme.colors.text}
            />
          </Pressable>

          <Pressable onPress={onOpenProfile} hitSlop={6}>
            <Avatar
              name={user?.name}
              color={user?.avatarColor}
              imageUrl={user?.avatarUrl}
              baseUrl={serverUrl}
              size={38}
              online={connected}
            />
          </Pressable>
        </View>
      </View>

      {/* Search + Filter Chips */}
      <View
        style={[
          styles.controls,
          { paddingHorizontal: horizontalPadding, backgroundColor: theme.colors.surface },
        ]}
      >
        <View
          style={[
            styles.searchBox,
            { backgroundColor: theme.colors.inputBg, borderColor: theme.colors.border },
          ]}
        >
          <Ionicons name="search" size={18} color={theme.colors.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search conversations or messages..."
            placeholderTextColor={theme.colors.textMuted}
            style={[styles.searchInput, { color: theme.colors.text }]}
          />
          {search ? (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={theme.colors.textMuted} />
            </Pressable>
          ) : null}
        </View>

        <View style={styles.filterRow}>
          {(
            [
              { key: 'all', label: 'All' },
              { key: 'unread', label: totalUnread > 0 ? `Unread (${totalUnread})` : 'Unread' },
              { key: 'groups', label: 'Groups' },
            ] as const
          ).map((item) => {
            const active = filter === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => setFilter(item.key)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active
                      ? theme.colors.primary
                      : theme.colors.surfaceMuted,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterLabel,
                    { color: active ? '#FFFFFF' : theme.colors.textSecondary },
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Conversations List */}
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        style={{ backgroundColor: theme.colors.background }}
        contentContainerStyle={filtered.length === 0 ? styles.emptyContainer : styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={loadingConversations}
            onRefresh={refreshConversations}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        }
        renderItem={({ item }) => {
          const meta = getConversationMeta(item);
          const isSelected = selectedId === item.id;
          return (
            <Pressable
              onPress={() => onSelectConversation(item)}
              android_ripple={{ color: theme.colors.primarySoft }}
              style={[
                styles.chatRow,
                {
                  paddingHorizontal: horizontalPadding,
                  backgroundColor: isSelected
                    ? theme.colors.primarySoft
                    : theme.colors.surface,
                  borderBottomColor: theme.colors.border,
                },
              ]}
            >
              <Avatar
                name={meta.title}
                color={meta.color}
                imageUrl={meta.avatarUrl}
                baseUrl={serverUrl}
                size={52}
                online={meta.online}
                isGroup={meta.isGroup}
              />

              <View style={styles.chatInfo}>
                <View style={styles.topLine}>
                  <Text
                    style={[styles.chatTitle, { color: theme.colors.text }]}
                    numberOfLines={1}
                  >
                    {meta.title}
                  </Text>
                  <Text
                    style={[
                      styles.timeText,
                      {
                        color:
                          item.unreadCount > 0
                            ? theme.colors.primary
                            : theme.colors.textMuted,
                        fontWeight: item.unreadCount > 0 ? '700' : '500',
                      },
                    ]}
                  >
                    {formatChatListTime(item.lastMessage?.createdAt || item.updatedAt)}
                  </Text>
                </View>

                <View style={styles.bottomLine}>
                  <View style={styles.previewWrap}>{renderPreview(item)}</View>
                  {item.unreadCount > 0 && (
                    <View
                      style={[
                        styles.unreadBadge,
                        { backgroundColor: theme.colors.unreadBadge },
                      ]}
                    >
                      <Text style={styles.unreadText}>
                        {item.unreadCount > 99 ? '99+' : item.unreadCount}
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <View style={[styles.emptyIcon, { backgroundColor: theme.colors.primarySoft }]}>
              <Ionicons name="chatbubble-ellipses-outline" size={30} color={theme.colors.primary} />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.colors.text }]}>
              {search ? 'No matching chats' : 'Start your first conversation'}
            </Text>
            <Text style={[styles.emptySub, { color: theme.colors.textSecondary }]}>
              Tap the button below to message someone or spin up a group chat.
            </Text>
          </View>
        }
      />

      {/* Floating Action Button */}
      <Pressable
        onPress={onOpenNewChat}
        style={({ pressed }) => [
          styles.fab,
          { backgroundColor: theme.colors.primary },
          pressed && { transform: [{ scale: 0.94 }] },
        ]}
      >
        <Ionicons name="create-outline" size={24} color="#FFFFFF" />
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerTitle: {
    fontSize: 25,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  connPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  connDot: {
    width: 6.5,
    height: 6.5,
    borderRadius: 3.5,
  },
  connText: {
    fontSize: 11,
    fontWeight: '700',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controls: {
    paddingBottom: 12,
    gap: 10,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    borderRadius: 14,
    paddingHorizontal: 13,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchInput: {
    flex: 1,
    fontSize: 14.5,
    paddingVertical: 0,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  filterLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  listContent: {
    paddingBottom: 92,
  },
  emptyContainer: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  chatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  chatInfo: {
    flex: 1,
    gap: 4,
  },
  topLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  chatTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
  },
  timeText: {
    fontSize: 12,
  },
  bottomLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  previewWrap: {
    flex: 1,
  },
  preview: {
    fontSize: 14,
  },
  previewTyping: {
    fontSize: 14,
    fontWeight: '700',
  },
  unreadBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  emptyState: {
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 6,
  },
  emptySub: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 24,
    width: 58,
    height: 58,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#2563EB',
    shadowOpacity: 0.4,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
  },
});
