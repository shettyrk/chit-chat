import { Image, StyleSheet, Text, View } from 'react-native';

import { initialsForName } from '../lib/format';
import { palette } from '../theme';

interface AvatarProps {
  name: string | null | undefined;
  uri?: string | null;
  size?: number;
  online?: boolean;
}

export function Avatar({ name, uri, size = 48, online }: AvatarProps) {
  const radius = size / 2;

  return (
    <View style={{ width: size, height: size }}>
      {uri ? (
        <Image source={{ uri }} style={[styles.image, { width: size, height: size, borderRadius: radius }]} />
      ) : (
        <View
          style={[
            styles.fallback,
            { width: size, height: size, borderRadius: radius },
          ]}
        >
          <Text style={[styles.initials, { fontSize: size * 0.36 }]}>{initialsForName(name)}</Text>
        </View>
      )}
      {online && <View style={[styles.presence, { borderRadius: 6 }]} />}
    </View>
  );
}

const styles = StyleSheet.create({
  image: { backgroundColor: palette.surfaceMuted },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.brandDark,
  },
  initials: { color: palette.textInverse, fontWeight: '700' },
  presence: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 12,
    height: 12,
    backgroundColor: palette.brand,
    borderWidth: 2,
    borderColor: palette.surface,
  },
});
