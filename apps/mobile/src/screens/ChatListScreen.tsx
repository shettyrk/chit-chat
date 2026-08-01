import { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Contacts from 'expo-contacts';
import type { Chat, Message, PresenceStatus, User, UserId } from '@chitchat/shared-types';

import { Avatar } from '../components/Avatar';
import { formatTime, messagePreview, phoneNumbersFromContacts } from '../lib/format';
import { useAuthenticatedSession } from '../providers/SessionProvider';
import { palette, radius, spacing } from '../theme';

interface ChatListScreenProps {
  chats: Chat[];
  users: User[];
  usersById: Map<UserId, User>;
  lastMessageByChat: Record<number, Message>;
  presenceByUser: Record<UserId, PresenceStatus>;
  refreshing: boolean;
  onRefresh: () => Promise<void>;
  onOpenChat: (chat: Chat) => void;
  onStartPrivateChat: (userId: UserId) => Promise<void>;
  onSignOut: () => void;
}

export function ChatListScreen({
  chats,
  users,
  usersById,
  lastMessageByChat,
  presenceByUser,
  refreshing,
  onRefresh,
  onOpenChat,
  onStartPrivateChat,
  onSignOut,
}: ChatListScreenProps) {
  const { api, session } = useAuthenticatedSession();
  const [query, setQuery] = useState('');
  const [syncing, setSyncing] = useState(false);

  const titleFor = useCallback(
    (chat: Chat) => {
      if (chat.name) return chat.name;
      if (chat.type === 'GROUP') return 'Group chat';
      const peerId = chat.memberIds.find((id) => id !== session.user.id);
      return peerId === undefined ? `Chat #${chat.id}` : (usersById.get(peerId)?.name ?? `Chat #${chat.id}`);
    },
    [session.user.id, usersById],
  );

  const search = query.trim().toLowerCase();
  const visibleChats = useMemo(
    () =>
      chats.filter((chat) =>
        search
          ? `${titleFor(chat)} ${messagePreview(lastMessageByChat[chat.id])}`
              .toLowerCase()
              .includes(search)
          : true,
      ),
    [chats, lastMessageByChat, search, titleFor],
  );

  /**
   * Reads the device address book and asks the server which numbers are
   * registered. Only phone numbers leave the device, and the server discards
   * them after matching.
   */
  const syncContacts = async () => {
    const { status } = await Contacts.requestPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Contacts access is required to find people you know.');
      return;
    }
    setSyncing(true);
    try {
      const { data } = await Contacts.getContactsAsync({
        fields: [Contacts.Fields.PhoneNumbers],
      });
      const phones = phoneNumbersFromContacts(data);
      if (phones.length === 0) {
        Alert.alert('No numbers found', 'Your address book has no phone numbers to match.');
        return;
      }
      const matches = await api.lookupContacts(phones);
      // Saving makes each match visible; discovery alone does not.
      await Promise.all(matches.map((match) => api.saveContact(match.phone).catch(() => null)));
      await onRefresh();
      Alert.alert('Contacts synced', `${matches.length} of your contacts use Chit Chat.`);
    } catch {
      Alert.alert('Sync failed', 'Contacts could not be synced. Check your connection.');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Chit Chat</Text>
        <View style={styles.headerActions}>
          <Pressable onPress={() => void syncContacts()} disabled={syncing} accessibilityLabel="Sync contacts">
            <Ionicons name="people" size={22} color={palette.text} />
          </Pressable>
          <Pressable onPress={onSignOut} accessibilityLabel="Sign out">
            <Ionicons name="log-out-outline" size={22} color={palette.text} />
          </Pressable>
        </View>
      </View>

      <TextInput
        style={styles.search}
        placeholder="Search chats"
        placeholderTextColor={palette.textMuted}
        value={query}
        onChangeText={setQuery}
      />

      <FlatList
        data={visibleChats}
        keyExtractor={(chat) => String(chat.id)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No conversations yet.</Text>
            <Text style={styles.emptyHint}>Sync your contacts to find people you know.</Text>
          </View>
        }
        ListFooterComponent={
          users.length > 0 ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Contacts</Text>
              {users.map((user) => (
                <Pressable
                  key={user.id}
                  style={styles.row}
                  onPress={() => void onStartPrivateChat(user.id)}
                >
                  <Avatar
                    name={user.name}
                    uri={user.avatarUrl}
                    online={presenceByUser[user.id] === 'ONLINE'}
                  />
                  <View style={styles.rowBody}>
                    <Text style={styles.rowTitle}>{user.name}</Text>
                    <Text style={styles.rowSubtitle}>{presenceByUser[user.id] ?? 'OFFLINE'}</Text>
                  </View>
                  <Ionicons name="chatbubble-outline" size={20} color={palette.textMuted} />
                </Pressable>
              ))}
            </View>
          ) : null
        }
        renderItem={({ item }) => {
          const latest = lastMessageByChat[item.id];
          const peerId = item.memberIds.find((id) => id !== session.user.id);
          const peer = peerId === undefined ? undefined : usersById.get(peerId);
          return (
            <Pressable style={styles.row} onPress={() => onOpenChat(item)}>
              <Avatar
                name={titleFor(item)}
                uri={peer?.avatarUrl}
                online={peerId !== undefined && presenceByUser[peerId] === 'ONLINE'}
              />
              <View style={styles.rowBody}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {titleFor(item)}
                </Text>
                <Text style={styles.rowSubtitle} numberOfLines={1}>
                  {latest?.senderId === session.user.id ? 'You: ' : ''}
                  {messagePreview(latest)}
                </Text>
              </View>
              {latest && <Text style={styles.rowTime}>{formatTime(latest.createdAt)}</Text>}
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: palette.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: palette.surface,
  },
  headerTitle: { fontSize: 20, fontWeight: '700', color: palette.text },
  headerActions: { flexDirection: 'row', gap: spacing.lg },
  search: {
    margin: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: palette.surface,
    color: palette.text,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: palette.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.border,
  },
  rowBody: { flex: 1 },
  rowTitle: { fontSize: 16, fontWeight: '600', color: palette.text },
  rowSubtitle: { fontSize: 13, color: palette.textMuted, marginTop: 2 },
  rowTime: { fontSize: 11, color: palette.textMuted },
  section: { marginTop: spacing.lg },
  sectionTitle: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    fontSize: 13,
    fontWeight: '600',
    color: palette.textMuted,
  },
  empty: { alignItems: 'center', padding: spacing.xxl, gap: spacing.sm },
  emptyText: { fontSize: 16, color: palette.text },
  emptyHint: { fontSize: 13, color: palette.textMuted },
});
