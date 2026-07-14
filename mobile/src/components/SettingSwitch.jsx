import React from 'react';
import { Switch, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { styles } from '../styles';

export function SettingSwitch({ icon, title, detail, value, onValueChange }) {
  return (
    <View style={styles.settingSwitchRow}>
      <View style={styles.settingSwitchIcon}>
        <Feather name={icon} size={18} color="#0f5d55" />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.settingSwitchTitle} numberOfLines={1}>{title}</Text>
        <Text style={styles.rowSubtitle} numberOfLines={2}>{detail}</Text>
      </View>
      <Switch
        value={Boolean(value)}
        onValueChange={onValueChange}
        disabled={!onValueChange}
        trackColor={{ false: '#cbd5e1', true: '#99f6e4' }}
        thumbColor={value ? '#0f5d55' : '#f8fafc'}
      />
    </View>
  );
}
