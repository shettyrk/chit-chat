import { useCallback, useState } from 'react';
import { ActivityIndicator, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import type { Chat, Message, UserId } from '@chitchat/shared-types';

import { CallScreen } from './src/features/calls/CallScreen';
import { IncomingCallModal } from './src/features/calls/IncomingCallModal';
import { useChatData } from './src/features/chats/useChatData';
import { CallProvider } from './src/providers/CallProvider';
import { RealtimeProvider } from './src/providers/RealtimeProvider';
import {
  SessionProvider,
  useAuthenticatedSession,
  useSession,
} from './src/providers/SessionProvider';
import { AuthScreen } from './src/screens/AuthScreen';
import { ChatListScreen } from './src/screens/ChatListScreen';
import { ChatScreen } from './src/screens/ChatScreen';
import { palette } from './src/theme';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

function Workspace() {
  const { api, session, signOut } = useAuthenticatedSession();
  const [activeChat, setActiveChat] = useState<Chat | null>(null);

  const {
    users,
    usersById,
    chats,
    messagesByChat,
    lastMessageByChat,
    presenceByUser,
    refreshing,
    refresh,
    openChat,
    appendMessage,
    setChats,
  } = useChatData();

  const handleOpenChat = useCallback(
    (chat: Chat) => {
      setActiveChat(chat);
      void openChat(chat.id);
    },
    [openChat],
  );

  const startPrivateChat = useCallback(
    async (userId: UserId) => {
      const existing = chats.find(
        (chat) => chat.type === 'PRIVATE' && chat.memberIds.includes(userId),
      );
      if (existing) {
        handleOpenChat(existing);
        return;
      }
      const chat = await api.createChat({
        type: 'PRIVATE',
        memberIds: [session.user.id, userId],
      });
      setChats((current) => [chat, ...current.filter((item) => item.id !== chat.id)]);
      handleOpenChat(chat);
    },
    [api, chats, handleOpenChat, session.user.id, setChats],
  );

  const handleSent = useCallback((message: Message) => appendMessage(message), [appendMessage]);

  return (
    <View style={styles.flex}>
      {activeChat ? (
        <ChatScreen
          chat={activeChat}
          messages={messagesByChat[activeChat.id] ?? []}
          usersById={usersById}
          onBack={() => setActiveChat(null)}
          onSent={handleSent}
        />
      ) : (
        <ChatListScreen
          chats={chats}
          users={users}
          usersById={usersById}
          lastMessageByChat={lastMessageByChat}
          presenceByUser={presenceByUser}
          refreshing={refreshing}
          onRefresh={refresh}
          onOpenChat={handleOpenChat}
          onStartPrivateChat={startPrivateChat}
          onSignOut={signOut}
        />
      )}

      {/* Rendered above every screen: a call can arrive at any time. */}
      <IncomingCallModal usersById={usersById} />
      <CallScreen usersById={usersById} currentUserId={session.user.id} />
    </View>
  );
}

function Root() {
  const { session, booting } = useSession();

  if (booting) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={palette.brand} />
        <Text style={styles.bootingText}>Loading…</Text>
      </View>
    );
  }

  if (!session) return <AuthScreen />;

  return (
    <RealtimeProvider>
      <CallProvider>
        <Workspace />
      </CallProvider>
    </RealtimeProvider>
  );
}

export default function App() {
  return (
    <SessionProvider>
      <SafeAreaView style={styles.safe}>
        <Root />
        <StatusBar style="dark" />
      </SafeAreaView>
    </SessionProvider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: palette.background },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  bootingText: { color: palette.textMuted },
});
