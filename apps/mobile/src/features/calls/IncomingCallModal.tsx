import { useEffect } from 'react';
import { Modal, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { User, UserId } from '@chitchat/shared-types';

import { Avatar } from '../../components/Avatar';
import { useCall } from '../../providers/CallProvider';
import { palette, spacing } from '../../theme';

/** Ring pattern: wait, buzz, pause, buzz — repeated. */
const VIBRATION_PATTERN = [0, 800, 1200, 800];

export function IncomingCallModal({ usersById }: { usersById: Map<UserId, User> }) {
  const { phase, call, acceptCall, declineCall } = useCall();
  const ringing = phase === 'ringing-in' && call !== null;

  useEffect(() => {
    if (!ringing) return undefined;
    Vibration.vibrate(VIBRATION_PATTERN, true);
    return () => Vibration.cancel();
  }, [ringing]);

  if (!ringing || !call) return null;

  const caller: User | undefined = usersById.get(call.initiatorId);
  const name = caller?.name ?? `User #${call.initiatorId}`;
  const isVideo = call.media === 'VIDEO';

  return (
    <Modal visible animationType="fade" transparent={false} onRequestClose={() => void declineCall()}>
      <View style={styles.container}>
        <View style={styles.identity}>
          <Avatar name={name} uri={caller?.avatarUrl} size={96} />
          <Text style={styles.name}>{name}</Text>
          <Text style={styles.subtitle}>Incoming {isVideo ? 'video' : 'voice'} call</Text>
        </View>

        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Decline call"
            style={[styles.button, styles.decline]}
            onPress={() => void declineCall()}
          >
            <Ionicons
              name="call"
              size={28}
              color={palette.textInverse}
              style={{ transform: [{ rotate: '135deg' }] }}
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Accept call"
            style={[styles.button, styles.accept]}
            onPress={() => void acceptCall()}
          >
            <Ionicons name={isVideo ? 'videocam' : 'call'} size={28} color={palette.textInverse} />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: palette.callBackground,
    justifyContent: 'space-between',
    paddingVertical: 80,
  },
  identity: { alignItems: 'center', gap: spacing.md, marginTop: spacing.xxl },
  name: { color: palette.textInverse, fontSize: 26, fontWeight: '700' },
  subtitle: { color: 'rgba(255,255,255,0.7)', fontSize: 15 },
  actions: { flexDirection: 'row', justifyContent: 'space-evenly' },
  button: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  accept: { backgroundColor: palette.brand },
  decline: { backgroundColor: palette.danger },
});
