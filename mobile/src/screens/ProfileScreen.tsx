import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { ThemeMode } from '../theme';
import { Avatar } from '../components/Avatar';
import { api } from '../services/api';

const AVATAR_COLORS = [
  '#2563EB',
  '#7C3AED',
  '#0D9488',
  '#DB2777',
  '#EA580C',
  '#059669',
  '#4F46E5',
  '#0284C7',
];

export function ProfileScreen({ onBack }: { onBack: () => void }) {
  const { user, serverUrl, setServerUrl, updateProfile, logout } = useAuth();
  const { theme, mode, setMode } = useTheme();

  const [name, setName] = useState(user?.name || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [avatarColor, setAvatarColor] = useState(user?.avatarColor || '#2563EB');
  const [serverDraft, setServerDraft] = useState(serverUrl);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const handlePickAvatar = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo library access to update your avatar.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.75,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    setUploadingPhoto(true);
    try {
      const uploaded = await api.uploadFile({
        uri: asset.uri,
        name: asset.fileName || `avatar_${Date.now()}.jpg`,
        mimeType: asset.mimeType || 'image/jpeg',
      });
      await updateProfile({ avatarUrl: uploaded.url });
      Alert.alert('Updated', 'Your profile photo has been updated.');
    } catch (err: unknown) {
      Alert.alert('Upload failed', err instanceof Error ? err.message : 'Could not upload photo');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSave = async () => {
    if (name.trim().length < 2) {
      Alert.alert('Invalid name', 'Display name must be at least 2 characters.');
      return;
    }
    setSaving(true);
    try {
      await updateProfile({
        name: name.trim(),
        bio: bio.trim(),
        avatarColor,
      });
      if (serverDraft.trim() && serverDraft.trim() !== serverUrl) {
        await setServerUrl(serverDraft.trim());
      }
      Alert.alert('Saved', 'Profile settings updated.');
    } catch (err: unknown) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Could not save profile');
    } finally {
      setSaving(false);
    }
  };

  const confirmLogout = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out of PulseChat?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: () => logout() },
    ]);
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
        <Text style={[styles.headerTitle, { color: theme.colors.text }]}>Profile & Settings</Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
          <View style={styles.avatarBlock}>
            <Pressable onPress={handlePickAvatar} disabled={uploadingPhoto}>
              <Avatar
                name={name || user?.name}
                color={avatarColor}
                imageUrl={user?.avatarUrl}
                baseUrl={serverUrl}
                size={90}
                online
              />
              <View style={[styles.cameraBadge, { backgroundColor: theme.colors.primary, borderColor: theme.colors.surface }]}>
                {uploadingPhoto ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="camera" size={16} color="#FFFFFF" />
                )}
              </View>
            </Pressable>
            <Text style={[styles.emailText, { color: theme.colors.textSecondary }]}>
              {user?.email}
            </Text>
          </View>

          <Text style={[styles.label, { color: theme.colors.textSecondary }]}>Display Name</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            style={[
              styles.input,
              {
                backgroundColor: theme.colors.inputBg,
                borderColor: theme.colors.border,
                color: theme.colors.text,
              },
            ]}
          />

          <Text style={[styles.label, { color: theme.colors.textSecondary, marginTop: 12 }]}>
            Bio / Status
          </Text>
          <TextInput
            value={bio}
            onChangeText={setBio}
            multiline
            maxLength={140}
            style={[
              styles.input,
              styles.bioInput,
              {
                backgroundColor: theme.colors.inputBg,
                borderColor: theme.colors.border,
                color: theme.colors.text,
              },
            ]}
          />

          <Text style={[styles.label, { color: theme.colors.textSecondary, marginTop: 14 }]}>
            Avatar Accent Color
          </Text>
          <View style={styles.colorRow}>
            {AVATAR_COLORS.map((hex) => (
              <Pressable
                key={hex}
                onPress={() => setAvatarColor(hex)}
                style={[
                  styles.colorDot,
                  { backgroundColor: hex },
                  avatarColor === hex && styles.colorSelected,
                ]}
              >
                {avatarColor === hex && <Ionicons name="checkmark" size={16} color="#FFFFFF" />}
              </Pressable>
            ))}
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
          <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>Appearance</Text>
          <View style={styles.themeRow}>
            {(
              [
                { key: 'system', label: 'System', icon: 'phone-portrait-outline' },
                { key: 'light', label: 'Light', icon: 'sunny-outline' },
                { key: 'dark', label: 'Dark', icon: 'moon-outline' },
              ] as { key: ThemeMode; label: string; icon: keyof typeof Ionicons.glyphMap }[]
            ).map((opt) => {
              const active = mode === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => setMode(opt.key)}
                  style={[
                    styles.themeOpt,
                    {
                      backgroundColor: active
                        ? theme.colors.primarySoft
                        : theme.colors.surfaceMuted,
                      borderColor: active ? theme.colors.primary : 'transparent',
                    },
                  ]}
                >
                  <Ionicons
                    name={opt.icon}
                    size={18}
                    color={active ? theme.colors.primary : theme.colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.themeLabel,
                      { color: active ? theme.colors.primary : theme.colors.textSecondary },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
          <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>Server Connection</Text>
          <TextInput
            value={serverDraft}
            onChangeText={setServerDraft}
            autoCapitalize="none"
            autoCorrect={false}
            style={[
              styles.input,
              {
                backgroundColor: theme.colors.inputBg,
                borderColor: theme.colors.border,
                color: theme.colors.text,
              },
            ]}
          />
          <Text style={[styles.hint, { color: theme.colors.textMuted }]}>
            Emulator: http://10.0.2.2:3001 • Real Android Phone: http://YOUR-PC-IP:3001
          </Text>
        </View>

        <Pressable
          onPress={handleSave}
          disabled={saving}
          style={[styles.saveBtn, { backgroundColor: theme.colors.primary }]}
        >
          {saving ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.saveBtnText}>Save Changes</Text>
          )}
        </Pressable>

        <Pressable
          onPress={confirmLogout}
          style={[styles.logoutBtn, { backgroundColor: theme.colors.dangerSoft }]}
        >
          <Ionicons name="log-out-outline" size={20} color={theme.colors.danger} />
          <Text style={[styles.logoutText, { color: theme.colors.danger }]}>Sign Out</Text>
        </Pressable>
      </ScrollView>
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
  content: {
    padding: 16,
    gap: 14,
    paddingBottom: 40,
  },
  card: {
    borderRadius: 20,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  avatarBlock: {
    alignItems: 'center',
    marginBottom: 16,
  },
  cameraBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emailText: {
    marginTop: 10,
    fontSize: 13.5,
    fontWeight: '500',
  },
  label: {
    fontSize: 12.5,
    fontWeight: '600',
    marginBottom: 6,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 12,
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 15,
  },
  bioInput: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  colorRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  colorDot: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorSelected: {
    transform: [{ scale: 1.1 }],
  },
  themeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  themeOpt: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  themeLabel: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  hint: {
    fontSize: 11.5,
    marginTop: 6,
  },
  saveBtn: {
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  logoutBtn: {
    height: 48,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  logoutText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
