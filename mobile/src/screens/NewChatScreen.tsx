import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Conversation, User } from '../types';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useChat } from '../context/ChatContext';
import { useTheme } from '../context/ThemeContext';
import { Avatar } from '../components/Avatar';

interface NewChatScreenProps {
  onBack: () => void;
  onConversationReady: (conversation: Conversation) => void;
}

export function NewChatScreen({ onBack, onConversationReady }: NewChatScreenProps) {
  const { serverUrl } = useAuth();
  const { onlineUserIds, upsertConversation } = useChat();
  const { theme } = useTheme();

  const [mode, setMode] = useState<'direct' | 'group'>('direct');
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.listUsers(query);
        if (active) setUsers(res.users);
      } catch {
        // ignore transient error
      } finally {
        if (active) setLoading(false);
      }
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const toggleMember = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleStartDirect = async (target: User) => {
    setSubmitting(true);
    try {
      const { conversation } = await api.createDirectConversation(target.id);
      upsertConversation(conversation);
      onConversationReady(conversation);
    } catch (err: unknown) {
      Alert.alert('Could not start chat', err instanceof Error ? err.message : 'Try again');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateGroup = async () => {
    if (groupName.trim().length < 2) {
      Alert.alert('Group name required', 'Please enter a group name of at least 2 characters.');
      return;
    }
    if (selectedIds.length === 0) {
      Alert.alert('Add members', 'Select at least 1 person for the group chat.');
      return;
    }
    setSubmitting(true);
    try {
      const { conversation } = await api.createGroupConversation({
        name: groupName.trim(),
        description: groupDesc.trim(),
        memberIds: selectedIds,
      });
      upsertConversation(conversation);
      onConversationReady(conversation);
    } catch (err: unknown) {
      Alert.alert('Could not create group', err instanceof Error ? err.message : 'Try again');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]}>
      <View
        style={[
          styles.header,
          { backgroundColor: theme.colors.surface, borderBottomColor: theme.colors.border },
        ]}
      >
        <Pressable onPress={onBack} hitSlop={10} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={23} color={theme.colors.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.colors.text }]}>
          {mode === 'direct' ? 'New Chat' : 'New Group'}
        </Text>
        {mode === 'group' ? (
          <Pressable
            onPress={handleCreateGroup}
            disabled={submitting}
            style={[styles.createBtn, { backgroundColor: theme.colors.primary }]}
          >
            {submitting ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.createBtnText}>Create</Text>
            )}
          </Pressable>
        ) : (
          <View style={{ width: 64 }} />
        )}
      </View>

      <View
        style={[
          styles.topControls,
          { backgroundColor: theme.colors.surface, borderBottomColor: theme.colors.border },
        ]}
      >
        <View style={[styles.segment, { backgroundColor: theme.colors.surfaceMuted }]}>
          {(['direct', 'group'] as const).map((tab) => {
            const active = mode === tab;
            return (
              <Pressable
                key={tab}
                onPress={() => setMode(tab)}
                style={[
                  styles.segmentBtn,
                  active && { backgroundColor: theme.colors.surfaceElevated, elevation: 1 },
                ]}
              >
                <Ionicons
                  name={tab === 'direct' ? 'person-outline' : 'people-outline'}
                  size={16}
                  color={active ? theme.colors.primary : theme.colors.textMuted}
                />
                <Text
                  style={[
                    styles.segmentLabel,
                    { color: active ? theme.colors.text : theme.colors.textMuted },
                  ]}
                >
                  {tab === 'direct' ? 'Direct Message' : 'Group Chat'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {mode === 'group' && (
          <View style={styles.groupFields}>
            <TextInput
              value={groupName}
              onChangeText={setGroupName}
              placeholder="Group name (e.g. Weekend Squad)"
              placeholderTextColor={theme.colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: theme.colors.inputBg,
                  borderColor: theme.colors.border,
                  color: theme.colors.text,
                },
              ]}
            />
            <TextInput
              value={groupDesc}
              onChangeText={setGroupDesc}
              placeholder="Description (optional)"
              placeholderTextColor={theme.colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: theme.colors.inputBg,
                  borderColor: theme.colors.border,
                  color: theme.colors.text,
                },
              ]}
            />
            {selectedIds.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipsRow}
              >
                {selectedIds.map((id) => {
                  const u = users.find((x) => x.id === id);
                  if (!u) return null;
                  return (
                    <Pressable
                      key={id}
                      onPress={() => toggleMember(id)}
                      style={[
                        styles.memberChip,
                        { backgroundColor: theme.colors.primarySoft },
                      ]}
                    >
                      <Text style={[styles.memberChipText, { color: theme.colors.primary }]}>
                        {u.name}
                      </Text>
                      <Ionicons name="close-circle" size={16} color={theme.colors.primary} />
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </View>
        )}

        <View
          style={[
            styles.searchBox,
            { backgroundColor: theme.colors.inputBg, borderColor: theme.colors.border },
          ]}
        >
          <Ionicons name="search" size={18} color={theme.colors.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search people by name or email..."
            placeholderTextColor={theme.colors.textMuted}
            style={[styles.searchInput, { color: theme.colors.text }]}
          />
        </View>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.colors.primary} />
        </View>
      ) : (
        <FlatList
          data={users}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => {
            const isOnline = onlineUserIds.has(item.id) || item.online;
            const selected = selectedIds.includes(item.id);
            return (
              <Pressable
                onPress={() =>
                  mode === 'direct' ? handleStartDirect(item) : toggleMember(item.id)
                }
                disabled={submitting}
                style={[
                  styles.userRow,
                  {
                    backgroundColor: theme.colors.surface,
                    borderBottomColor: theme.colors.border,
                  },
                ]}
              >
                <Avatar
                  name={item.name}
                  color={item.avatarColor}
                  imageUrl={item.avatarUrl}
                  baseUrl={serverUrl}
                  size={48}
                  online={isOnline}
                />
                <View style={styles.userInfo}>
                  <Text style={[styles.userName, { color: theme.colors.text }]}>
                    {item.name}
                  </Text>
                  <Text
                    style={[styles.userBio, { color: theme.colors.textSecondary }]}
                    numberOfLines={1}
                  >
                    {isOnline ? 'Online now' : item.bio || `@${item.username}`}
                  </Text>
                </View>

                {mode === 'group' ? (
                  <View
                    style={[
                      styles.checkbox,
                      {
                        borderColor: selected
                          ? theme.colors.primary
                          : theme.colors.border,
                        backgroundColor: selected ? theme.colors.primary : 'transparent',
                      },
                    ]}
                  >
                    {selected && <Ionicons name="checkmark" size={16} color="#FFFFFF" />}
                  </View>
                ) : (
                  <Ionicons name="chatbubble-outline" size={20} color={theme.colors.primary} />
                )}
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={{ color: theme.colors.textMuted }}>No users found.</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  createBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    minWidth: 68,
    alignItems: 'center',
  },
  createBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  topControls: {
    padding: 14,
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  segment: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 12,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 9,
  },
  segmentLabel: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  groupFields: {
    gap: 8,
  },
  input: {
    height: 44,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 13,
    fontSize: 14.5,
  },
  chipsRow: {
    gap: 8,
    paddingVertical: 2,
  },
  memberChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  memberChipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 42,
    borderRadius: 12,
    paddingHorizontal: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchInput: {
    flex: 1,
    fontSize: 14.5,
    paddingVertical: 0,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  userInfo: {
    flex: 1,
  },
  userName: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  userBio: {
    fontSize: 13,
    marginTop: 2,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
