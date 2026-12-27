import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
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
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { api } from '../services/api';

const DEMO_USERS = [
  { label: 'Alex', email: 'alex@pulsechat.app', color: '#2563EB' },
  { label: 'Maya', email: 'maya@pulsechat.app', color: '#DB2777' },
  { label: 'Omar', email: 'omar@pulsechat.app', color: '#0D9488' },
];

export function AuthScreen() {
  const { login, register, serverUrl, setServerUrl } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [bio, setBio] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverDraft, setServerDraft] = useState(serverUrl);
  const [serverStatus, setServerStatus] = useState<'idle' | 'checking' | 'ok' | 'error'>('idle');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleTestServer = async () => {
    setServerStatus('checking');
    setError('');
    try {
      await setServerUrl(serverDraft);
      await api.checkHealth(serverDraft);
      setServerStatus('ok');
    } catch {
      setServerStatus('error');
      setError(
        'Cannot reach server. Ensure Node server is running and use http://10.0.2.2:3001 (emulator) or your PC LAN IP (real phone).'
      );
    }
  };

  const handleSubmit = async () => {
    setError('');
    if (mode === 'register' && name.trim().length < 2) {
      setError('Please enter your display name (at least 2 characters).');
      return;
    }
    if (!email.trim().includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      if (serverDraft.trim() !== serverUrl) {
        await setServerUrl(serverDraft);
      }
      if (mode === 'login') {
        await login(email.trim(), password);
      } else {
        await register(name.trim(), email.trim(), password, bio.trim());
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickDemo = async (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword('password123');
    setMode('login');
    setError('');
    setLoading(true);
    try {
      if (serverDraft.trim() !== serverUrl) {
        await setServerUrl(serverDraft);
      }
      await login(demoEmail, 'password123');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not sign in to demo account');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.colors.background }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.topBar}>
            <View />
            <Pressable
              onPress={toggleTheme}
              style={[
                styles.themeBtn,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <Ionicons
                name={theme.isDark ? 'sunny-outline' : 'moon-outline'}
                size={18}
                color={theme.colors.text}
              />
            </Pressable>
          </View>

          <View style={styles.hero}>
            <View style={[styles.logoBadge, { backgroundColor: theme.colors.primary }]}>
              <Ionicons name="chatbubbles" size={32} color="#FFFFFF" />
            </View>
            <Text style={[styles.brand, { color: theme.colors.text }]}>PulseChat</Text>
            <Text style={[styles.tagline, { color: theme.colors.textSecondary }]}>
              Fast, responsive real-time messaging for Android
            </Text>
          </View>

          <View
            style={[
              styles.card,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <View style={[styles.segment, { backgroundColor: theme.colors.surfaceMuted }]}>
              {(['login', 'register'] as const).map((tab) => {
                const active = mode === tab;
                return (
                  <Pressable
                    key={tab}
                    onPress={() => {
                      setMode(tab);
                      setError('');
                    }}
                    style={[
                      styles.segmentBtn,
                      active && {
                        backgroundColor: theme.colors.surfaceElevated,
                        elevation: 2,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        { color: active ? theme.colors.text : theme.colors.textMuted },
                      ]}
                    >
                      {tab === 'login' ? 'Sign In' : 'Create Account'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {mode === 'register' && (
              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: theme.colors.textSecondary }]}>
                  Display Name
                </Text>
                <View
                  style={[
                    styles.inputWrap,
                    { backgroundColor: theme.colors.inputBg, borderColor: theme.colors.border },
                  ]}
                >
                  <Ionicons name="person-outline" size={18} color={theme.colors.textMuted} />
                  <TextInput
                    value={name}
                    onChangeText={setName}
                    placeholder="e.g. Jordan Patel"
                    placeholderTextColor={theme.colors.textMuted}
                    style={[styles.input, { color: theme.colors.text }]}
                    autoCapitalize="words"
                  />
                </View>
              </View>
            )}

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: theme.colors.textSecondary }]}>
                Email Address
              </Text>
              <View
                style={[
                  styles.inputWrap,
                  { backgroundColor: theme.colors.inputBg, borderColor: theme.colors.border },
                ]}
              >
                <Ionicons name="mail-outline" size={18} color={theme.colors.textMuted} />
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  placeholderTextColor={theme.colors.textMuted}
                  style={[styles.input, { color: theme.colors.text }]}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: theme.colors.textSecondary }]}>Password</Text>
              <View
                style={[
                  styles.inputWrap,
                  { backgroundColor: theme.colors.inputBg, borderColor: theme.colors.border },
                ]}
              >
                <Ionicons name="lock-closed-outline" size={18} color={theme.colors.textMuted} />
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Minimum 6 characters"
                  placeholderTextColor={theme.colors.textMuted}
                  style={[styles.input, { color: theme.colors.text }]}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                />
                <Pressable onPress={() => setShowPassword((v) => !v)} hitSlop={8}>
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={18}
                    color={theme.colors.textMuted}
                  />
                </Pressable>
              </View>
            </View>

            {mode === 'register' && (
              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: theme.colors.textSecondary }]}>
                  Bio (optional)
                </Text>
                <View
                  style={[
                    styles.inputWrap,
                    { backgroundColor: theme.colors.inputBg, borderColor: theme.colors.border },
                  ]}
                >
                  <Ionicons name="sparkles-outline" size={18} color={theme.colors.textMuted} />
                  <TextInput
                    value={bio}
                    onChangeText={setBio}
                    placeholder="Hey there! I am using PulseChat."
                    placeholderTextColor={theme.colors.textMuted}
                    style={[styles.input, { color: theme.colors.text }]}
                  />
                </View>
              </View>
            )}

            {error ? (
              <View style={[styles.errorBox, { backgroundColor: theme.colors.dangerSoft }]}>
                <Ionicons name="alert-circle" size={16} color={theme.colors.danger} />
                <Text style={[styles.errorText, { color: theme.colors.danger }]}>{error}</Text>
              </View>
            ) : null}

            <Pressable
              onPress={handleSubmit}
              disabled={loading}
              style={({ pressed }) => [
                styles.submitBtn,
                { backgroundColor: theme.colors.primary },
                (loading || pressed) && { opacity: 0.88 },
              ]}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Text style={styles.submitText}>
                    {mode === 'login' ? 'Sign In' : 'Create Account'}
                  </Text>
                  <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                </>
              )}
            </Pressable>

            <View style={styles.demoWrap}>
              <Text style={[styles.demoHeading, { color: theme.colors.textMuted }]}>
                Quick Demo Sign-In (password123)
              </Text>
              <View style={styles.demoRow}>
                {DEMO_USERS.map((d) => (
                  <Pressable
                    key={d.email}
                    disabled={loading}
                    onPress={() => handleQuickDemo(d.email)}
                    style={[
                      styles.demoPill,
                      {
                        backgroundColor: theme.colors.surfaceMuted,
                        borderColor: theme.colors.border,
                      },
                    ]}
                  >
                    <View style={[styles.demoDot, { backgroundColor: d.color }]} />
                    <Text style={[styles.demoLabel, { color: theme.colors.text }]}>{d.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>

          <Pressable
            onPress={() => setShowServerConfig((v) => !v)}
            style={styles.serverToggle}
          >
            <Ionicons name="server-outline" size={15} color={theme.colors.textMuted} />
            <Text style={[styles.serverToggleText, { color: theme.colors.textMuted }]}>
              Server: {serverUrl}
            </Text>
            <Ionicons
              name={showServerConfig ? 'chevron-up' : 'chevron-down'}
              size={15}
              color={theme.colors.textMuted}
            />
          </Pressable>

          {showServerConfig && (
            <View
              style={[
                styles.serverCard,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <Text style={[styles.label, { color: theme.colors.textSecondary }]}>
                Backend Server URL
              </Text>
              <View style={styles.serverInputRow}>
                <TextInput
                  value={serverDraft}
                  onChangeText={(val) => {
                    setServerDraft(val);
                    setServerStatus('idle');
                  }}
                  placeholder="http://192.168.1.10:3001"
                  placeholderTextColor={theme.colors.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[
                    styles.serverInput,
                    {
                      backgroundColor: theme.colors.inputBg,
                      borderColor: theme.colors.border,
                      color: theme.colors.text,
                    },
                  ]}
                />
                <Pressable
                  onPress={handleTestServer}
                  style={[styles.testBtn, { backgroundColor: theme.colors.primarySoft }]}
                >
                  {serverStatus === 'checking' ? (
                    <ActivityIndicator size="small" color={theme.colors.primary} />
                  ) : (
                    <Text style={[styles.testBtnText, { color: theme.colors.primary }]}>Test</Text>
                  )}
                </Pressable>
              </View>
              {serverStatus === 'ok' && (
                <Text style={[styles.serverOk, { color: theme.colors.online }]}>
                  ✓ Connected to PulseChat server
                </Text>
              )}
              {serverStatus === 'error' && (
                <Text style={[styles.serverOk, { color: theme.colors.danger }]}>
                  ✗ Server unreachable
                </Text>
              )}
              <Text style={[styles.serverHint, { color: theme.colors.textMuted }]}>
                Android Emulator: http://10.0.2.2:3001 • Real Android Phone: use your PC&apos;s Wi-Fi IPv4 shown when starting the server.
              </Text>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingBottom: 32,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 8,
  },
  themeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  hero: {
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 22,
  },
  logoBadge: {
    width: 68,
    height: 68,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 5,
    shadowColor: '#2563EB',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    marginBottom: 14,
  },
  brand: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  tagline: {
    fontSize: 14.5,
    marginTop: 4,
    textAlign: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    borderRadius: 24,
    padding: 18,
    borderWidth: StyleSheet.hairlineWidth,
    elevation: 2,
    shadowColor: '#0F172A',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  segment: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 14,
    marginBottom: 16,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '700',
  },
  fieldGroup: {
    marginBottom: 12,
  },
  label: {
    fontSize: 12.5,
    fontWeight: '600',
    marginBottom: 6,
    marginLeft: 2,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 48,
  },
  input: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    padding: 10,
    marginTop: 2,
    marginBottom: 10,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
  },
  submitBtn: {
    height: 50,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 6,
  },
  submitText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  demoWrap: {
    marginTop: 18,
    alignItems: 'center',
  },
  demoHeading: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 10,
  },
  demoRow: {
    flexDirection: 'row',
    gap: 8,
  },
  demoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  demoDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  demoLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  serverToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 18,
    paddingVertical: 6,
  },
  serverToggleText: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  serverCard: {
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    borderRadius: 16,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 6,
  },
  serverInputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  serverInput: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontSize: 13.5,
  },
  testBtn: {
    paddingHorizontal: 16,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  testBtnText: {
    fontWeight: '700',
    fontSize: 13.5,
  },
  serverOk: {
    fontSize: 12.5,
    fontWeight: '600',
    marginTop: 8,
  },
  serverHint: {
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 6,
  },
});
