import React from 'react';
import { Image as NativeImage, Text, View } from 'react-native';
import { styles } from '../styles';
import { initialsForName } from '../utils/chat';

export function UserAvatar({ label, status, group = false, size = 44, src }) {
  const online = status === 'ONLINE';
  return (
    <View style={[styles.avatar, group && styles.avatarGroup, { width: size, height: size, borderRadius: Math.max(8, size / 2.8) }]}>
      {src ? (
        <NativeImage style={styles.avatarImage} source={{ uri: src }} />
      ) : (
        <Text style={[styles.avatarText, size < 40 && styles.avatarTextSmall]}>{group ? '#' : initialsForName(label)}</Text>
      )}
      {!group && status && <View style={[styles.avatarStatus, online && styles.avatarStatusOnline]} />}
    </View>
  );
}
