import { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { absoluteMediaUrl } from '@chitchat/api-client';
import type { Chat, Message, MessageType, User, UserId } from '@chitchat/shared-types';

import { API_BASE_URL } from '../config';
import { Avatar } from '../components/Avatar';
import { formatTime } from '../lib/format';
import { useAuthenticatedSession } from '../providers/SessionProvider';
import { useCall } from '../providers/CallProvider';
import { palette, radius, spacing } from '../theme';

interface ChatScreenProps {
  chat: Chat;
  messages: Message[];
  usersById: Map<UserId, User>;
  onBack: () => void;
  onSent: (message: Message) => void;
}

export function ChatScreen({ chat, messages, usersById, onBack, onSent }: ChatScreenProps) {
  const { api, session } = useAuthenticatedSession();
  const { startCall, phase } = useCall();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const listRef = useRef<FlatList<Message>>(null);

  const peerId = chat.memberIds.find((id) => id !== session.user.id);
  const peer = peerId === undefined ? undefined : usersById.get(peerId);
  const title = chat.name ?? (chat.type === 'GROUP' ? 'Group chat' : (peer?.name ?? 'Chat'));

  // Keep the newest message in view as the conversation grows.
  useEffect(() => {
    if (messages.length > 0) {
      listRef.current?.scrollToEnd({ animated: true });
    }
  }, [messages.length]);

  const send = async () => {
    const content = text.trim();
    if (!content || sending) return;
    setSending(true);
    try {
      const message = await api.sendMessage({ chatId: chat.id, content, type: 'TEXT' });
      onSent(message);
      setText('');
    } finally {
      setSending(false);
    }
  };

  /** Uploads a local file URI and posts it as a media message. */
  const sendMedia = async (uri: string, name: string, mimeType: string, type: MessageType) => {
    setSending(true);
    try {
      // React Native's fetch accepts this shape for a local file part.
      const part = { uri, name, type: mimeType } as unknown as Blob;
      const { url } = await api.uploadMedia(part, name);
      const message = await api.sendMessage({ chatId: chat.id, type, mediaUrl: url });
      onSent(message);
    } finally {
      setSending(false);
    }
  };

  const pickImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return;
    const result = await ImagePicker.launchImageLibraryAsync({ quality: 0.8 });
    const asset = result.assets?.[0];
    if (!result.canceled && asset) {
      await sendMedia(
        asset.uri,
        asset.fileName ?? 'photo.jpg',
        asset.mimeType ?? 'image/jpeg',
        asset.type === 'video' ? 'VIDEO' : 'IMAGE',
      );
    }
  };

  const pickDocument = async () => {
    const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    const asset = result.assets?.[0];
    if (!result.canceled && asset) {
      await sendMedia(
        asset.uri,
        asset.name,
        asset.mimeType ?? 'application/octet-stream',
        'FILE',
      );
    }
  };

  const callDisabled = phase !== 'idle';

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 24}
    >
      <View style={styles.header}>
        <Pressable onPress={onBack} accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={24} color={palette.text} />
        </Pressable>
        <Avatar name={title} uri={peer?.avatarUrl} size={38} />
        <Text style={styles.headerTitle} numberOfLines={1}>
          {title}
        </Text>
        <Pressable
          onPress={() => void startCall(chat.id, 'AUDIO')}
          disabled={callDisabled}
          accessibilityLabel="Voice call"
        >
          <Ionicons name="call" size={22} color={callDisabled ? palette.textMuted : palette.text} />
        </Pressable>
        <Pressable
          onPress={() => void startCall(chat.id, 'VIDEO')}
          disabled={callDisabled}
          accessibilityLabel="Video call"
        >
          <Ionicons
            name="videocam"
            size={24}
            color={callDisabled ? palette.textMuted : palette.text}
          />
        </Pressable>
      </View>

      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(message) => message.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => <MessageRow message={item} own={item.senderId === session.user.id} />}
      />

      <View style={styles.composer}>
        <Pressable onPress={() => void pickDocument()} accessibilityLabel="Attach file">
          <Ionicons name="attach" size={24} color={palette.textMuted} />
        </Pressable>
        <Pressable onPress={() => void pickImage()} accessibilityLabel="Attach image">
          <Ionicons name="image" size={22} color={palette.textMuted} />
        </Pressable>
        <TextInput
          style={styles.input}
          placeholder="Type a message"
          placeholderTextColor={palette.textMuted}
          value={text}
          multiline
          onChangeText={setText}
        />
        <Pressable
          style={styles.send}
          onPress={() => void send()}
          disabled={sending}
          accessibilityLabel="Send"
        >
          <Ionicons name="send" size={20} color={palette.textInverse} />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

function MessageRow({ message, own }: { message: Message; own: boolean }) {
  // Call records render as a centred timeline entry, not a bubble.
  if (message.type === 'CALL') {
    return (
      <View style={styles.callEntry}>
        <Ionicons name="call" size={14} color={palette.textMuted} />
        <Text style={styles.callEntryText}>{message.content ?? 'Call'}</Text>
      </View>
    );
  }

  const mediaUri = absoluteMediaUrl(API_BASE_URL, message.mediaUrl);

  return (
    <View style={[styles.bubble, own ? styles.bubbleOwn : styles.bubbleOther]}>
      {message.deleted ? (
        <Text style={styles.deleted}>This message was deleted</Text>
      ) : (
        <>
          {mediaUri && message.type === 'IMAGE' && (
            <Image source={{ uri: mediaUri }} style={styles.media} resizeMode="cover" />
          )}
          {mediaUri && message.type !== 'IMAGE' && (
            <Text style={styles.attachment}>Attachment</Text>
          )}
          {message.content ? <Text style={styles.bubbleText}>{message.content}</Text> : null}
        </>
      )}
      <Text style={styles.time}>{formatTime(message.createdAt)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: palette.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: palette.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.border,
  },
  headerTitle: { flex: 1, fontSize: 17, fontWeight: '600', color: palette.text },
  list: { padding: spacing.md, gap: spacing.sm },
  bubble: {
    maxWidth: '82%',
    padding: spacing.md,
    borderRadius: radius.md,
  },
  bubbleOwn: { alignSelf: 'flex-end', backgroundColor: palette.bubbleOwn },
  bubbleOther: { alignSelf: 'flex-start', backgroundColor: palette.bubbleOther },
  bubbleText: { fontSize: 15, color: palette.text },
  deleted: { fontSize: 15, fontStyle: 'italic', color: palette.textMuted },
  media: { width: 220, height: 220, borderRadius: radius.sm, marginBottom: spacing.xs },
  attachment: { fontSize: 15, color: palette.brandDark },
  time: { alignSelf: 'flex-end', fontSize: 10, color: palette.textMuted, marginTop: 2 },
  callEntry: {
    flexDirection: 'row',
    alignSelf: 'center',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(0,0,0,0.05)',
  },
  callEntryText: { fontSize: 12, color: palette.textMuted },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    padding: spacing.sm,
    backgroundColor: palette.surface,
  },
  input: {
    flex: 1,
    maxHeight: 120,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    backgroundColor: palette.surfaceMuted,
    color: palette.text,
  },
  send: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.brand,
  },
});
