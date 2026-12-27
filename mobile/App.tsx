import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';

import { Conversation } from './src/types';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { ChatProvider } from './src/context/ChatContext';
import { CallProvider } from './src/context/CallContext';
import { AudioCallModal } from './src/components/AudioCallModal';
import { useResponsive } from './src/utils/responsive';

import { AuthScreen } from './src/screens/AuthScreen';
import { ChatListScreen } from './src/screens/ChatListScreen';
import { ChatScreen } from './src/screens/ChatScreen';
import { NewChatScreen } from './src/screens/NewChatScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';

type ModalRoute = 'none' | 'new_chat' | 'profile';

function MainApp() {
  const { user, initializing } = useAuth();
  const { theme } = useTheme();
  const { isTablet } = useResponsive();

  const [selectedConv, setSelectedConv] = useState<Conversation | null>(null);
  const [modalRoute, setModalRoute] = useState<ModalRoute>('none');

  if (initializing) {
    return (
      <View style={[styles.splash, { backgroundColor: theme.colors.background }]}>
        <View style={[styles.splashLogo, { backgroundColor: theme.colors.primary }]}>
          <Ionicons name="chatbubbles" size={34} color="#FFFFFF" />
        </View>
        <Text style={[styles.splashTitle, { color: theme.colors.text }]}>PulseChat</Text>
        <ActivityIndicator style={{ marginTop: 18 }} color={theme.colors.primary} />
      </View>
    );
  }

  if (!user) {
    return (
      <>
        <StatusBar style={theme.isDark ? 'light' : 'dark'} />
        <AuthScreen />
      </>
    );
  }

  // Adaptive dual-pane layout on Android tablets / unfolded foldables (>= 720px)
  if (isTablet) {
    return (
      <>
        <StatusBar style={theme.isDark ? 'light' : 'dark'} />
        <View style={[styles.splitRoot, { backgroundColor: theme.colors.background }]}>
          <View
            style={[
              styles.sidebar,
              {
                borderRightColor: theme.colors.border,
                backgroundColor: theme.colors.surface,
              },
            ]}
          >
            {modalRoute === 'new_chat' ? (
              <NewChatScreen
                onBack={() => setModalRoute('none')}
                onConversationReady={(conv) => {
                  setSelectedConv(conv);
                  setModalRoute('none');
                }}
              />
            ) : modalRoute === 'profile' ? (
              <ProfileScreen onBack={() => setModalRoute('none')} />
            ) : (
              <ChatListScreen
                selectedId={selectedConv?.id}
                onSelectConversation={(conv) => setSelectedConv(conv)}
                onOpenNewChat={() => setModalRoute('new_chat')}
                onOpenProfile={() => setModalRoute('profile')}
              />
            )}
          </View>

          <View style={styles.detailPane}>
            {selectedConv ? (
              <ChatScreen
                key={selectedConv.id}
                conversation={selectedConv}
                showBackButton={false}
                onBack={() => setSelectedConv(null)}
              />
            ) : (
              <View style={[styles.placeholder, { backgroundColor: theme.colors.background }]}>
                <View
                  style={[styles.placeholderIcon, { backgroundColor: theme.colors.primarySoft }]}
                >
                  <Ionicons name="chatbubbles-outline" size={38} color={theme.colors.primary} />
                </View>
                <Text style={[styles.placeholderTitle, { color: theme.colors.text }]}>
                  Select a conversation
                </Text>
                <Text style={[styles.placeholderSub, { color: theme.colors.textSecondary }]}>
                  Pick a chat from the sidebar or start a new direct or group conversation.
                </Text>
              </View>
            )}
          </View>
        </View>
      </>
    );
  }

  // Phone layout
  return (
    <>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      {modalRoute === 'new_chat' ? (
        <NewChatScreen
          onBack={() => setModalRoute('none')}
          onConversationReady={(conv) => {
            setSelectedConv(conv);
            setModalRoute('none');
          }}
        />
      ) : modalRoute === 'profile' ? (
        <ProfileScreen onBack={() => setModalRoute('none')} />
      ) : selectedConv ? (
        <ChatScreen
          key={selectedConv.id}
          conversation={selectedConv}
          onBack={() => setSelectedConv(null)}
        />
      ) : (
        <ChatListScreen
          onSelectConversation={(conv) => setSelectedConv(conv)}
          onOpenNewChat={() => setModalRoute('new_chat')}
          onOpenProfile={() => setModalRoute('profile')}
        />
      )}
    </>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <ChatProvider>
            <CallProvider>
              <MainApp />
              <AudioCallModal />
            </CallProvider>
          </ChatProvider>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splashLogo: {
    width: 74,
    height: 74,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  splashTitle: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  splitRoot: {
    flex: 1,
    flexDirection: 'row',
  },
  sidebar: {
    width: 340,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  detailPane: {
    flex: 1,
  },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 36,
  },
  placeholderIcon: {
    width: 76,
    height: 76,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  placeholderTitle: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 6,
  },
  placeholderSub: {
    fontSize: 14.5,
    textAlign: 'center',
    maxWidth: 320,
    lineHeight: 20,
  },
});
