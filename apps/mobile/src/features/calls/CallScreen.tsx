import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RTCView } from 'react-native-webrtc';
import type { User, UserId } from '@chitchat/shared-types';

import { formatDuration } from '../../lib/format';
import { useCall } from '../../providers/CallProvider';
import { palette, radius, spacing } from '../../theme';

/**
 * Full-screen call UI.
 *
 * `RTCView` takes a stream URL rather than a stream object, which is why the
 * streams are converted with `toURL()`.
 */
interface CallScreenProps {
  usersById: Map<UserId, User>;
  currentUserId: UserId;
}

export function CallScreen({ usersById, currentUserId }: CallScreenProps) {
  const {
    phase,
    call,
    localStream,
    remoteStreams,
    micMuted,
    cameraOff,
    hangUp,
    toggleMic,
    toggleCamera,
    flipCamera,
  } = useCall();

  const elapsed = useElapsedSeconds(call?.answeredAt ?? null);

  const visible = phase !== 'idle' && phase !== 'ringing-in';
  if (!visible || !call) return null;

  const isVideo = call.media === 'VIDEO';
  const remoteEntries = Object.entries(remoteStreams).map(([userId, stream]) => ({
    userId: Number(userId),
    stream,
  }));

  const peerNames = call.participants
    .filter((participant) => participant.userId !== currentUserId)
    .map((participant) => usersById.get(participant.userId)?.name ?? `User #${participant.userId}`);

  const statusLine = (() => {
    switch (phase) {
      case 'ringing-out':
        return 'Ringing…';
      case 'connecting':
        return 'Connecting…';
      case 'ended':
        return call.status === 'MISSED' ? 'No answer' : 'Call ended';
      default:
        return call.answeredAt ? formatDuration(elapsed) : 'Connected';
    }
  })();

  return (
    <Modal visible animationType="slide" onRequestClose={() => void hangUp()}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>{peerNames.join(', ') || 'Call'}</Text>
          <Text style={styles.subtitle}>{statusLine}</Text>
        </View>

        <View style={styles.stage}>
          {remoteEntries.length === 0 ? (
            <View style={styles.waiting}>
              <Ionicons name="person" size={64} color="rgba(255,255,255,0.4)" />
              <Text style={styles.waitingText}>
                {phase === 'ringing-out' ? 'Waiting for an answer' : 'Connecting'}
              </Text>
            </View>
          ) : (
            remoteEntries.map(({ userId, stream }) => (
              <RTCView
                key={userId}
                // @ts-expect-error react-native-webrtc streams expose toURL().
                streamURL={stream.toURL()}
                style={styles.remoteVideo}
                objectFit="cover"
              />
            ))
          )}

          {isVideo && localStream && (
            <View style={styles.selfView}>
              <RTCView
                // @ts-expect-error react-native-webrtc streams expose toURL().
                streamURL={localStream.toURL()}
                style={styles.selfVideo}
                objectFit="cover"
                mirror
                zOrder={1}
              />
            </View>
          )}
        </View>

        <View style={styles.controls}>
          <ControlButton
            icon={micMuted ? 'mic-off' : 'mic'}
            active={micMuted}
            onPress={toggleMic}
            label={micMuted ? 'Unmute' : 'Mute'}
          />
          {isVideo && (
            <ControlButton
              icon={cameraOff ? 'videocam-off' : 'videocam'}
              active={cameraOff}
              onPress={toggleCamera}
              label="Camera"
            />
          )}
          {isVideo && (
            <ControlButton icon="camera-reverse" onPress={flipCamera} label="Flip" />
          )}
          <ControlButton icon="call" danger rotate onPress={() => void hangUp()} label="End" />
        </View>
      </View>
    </Modal>
  );
}

interface ControlButtonProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  active?: boolean;
  danger?: boolean;
  rotate?: boolean;
}

function ControlButton({ icon, label, onPress, active, danger, rotate }: ControlButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.controlButton, active && styles.controlActive, danger && styles.controlDanger]}
    >
      <Ionicons
        name={icon}
        size={24}
        color={active ? palette.callBackground : palette.textInverse}
        // The "hang up" affordance is a handset rotated 135°.
        style={rotate ? { transform: [{ rotate: '135deg' }] } : undefined}
      />
    </Pressable>
  );
}

function useElapsedSeconds(answeredAt: string | null): number {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!answeredAt) {
      setElapsed(0);
      return undefined;
    }
    const startedAt = new Date(answeredAt).getTime();
    const tick = () => setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [answeredAt]);
  return elapsed;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: palette.callBackground },
  header: { alignItems: 'center', paddingTop: spacing.xxl, paddingBottom: spacing.lg },
  title: { color: palette.textInverse, fontSize: 20, fontWeight: '700' },
  subtitle: { color: 'rgba(255,255,255,0.65)', fontSize: 14, marginTop: 2 },
  stage: { flex: 1, paddingHorizontal: spacing.md },
  remoteVideo: { flex: 1, borderRadius: radius.md, backgroundColor: '#1f2c33' },
  waiting: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  waitingText: { color: 'rgba(255,255,255,0.6)' },
  selfView: {
    position: 'absolute',
    right: spacing.lg,
    bottom: spacing.lg,
    width: 110,
    height: 160,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: '#1f2c33',
  },
  selfVideo: { flex: 1 },
  controls: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.lg,
    paddingVertical: spacing.xl,
  },
  controlButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  controlActive: { backgroundColor: palette.textInverse },
  controlDanger: { backgroundColor: palette.danger },
});
