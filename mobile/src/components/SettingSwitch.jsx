import React from 'react';
import { Switch, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { styles } from '../styles';

export function SettingSwitch({ darkMode = false, icon, title, detail, value, onValueChange }) {
  return (
    <View style={styles.settingSwitchRow}>
      <View style={styles.settingSwitchIcon}>
        <Feather name={icon} size={18} color={darkMode ? '#5eead4' : '#0f5d55'} />
      </View>
      <View style={styles.rowText}>
        <Text style={[styles.settingSwitchTitle, darkMode && styles.textDark]} numberOfLines={1}>{title}</Text>
        <Text style={[styles.rowSubtitle, darkMode && styles.mutedTextDark]} numberOfLines={2}>{detail}</Text>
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
