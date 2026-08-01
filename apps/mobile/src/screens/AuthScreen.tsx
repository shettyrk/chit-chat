import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ApiError } from '@chitchat/api-client';

import { useSession } from '../providers/SessionProvider';
import { palette, radius, spacing } from '../theme';

export function AuthScreen() {
  const { api, signIn } = useSession();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError('');
    setBusy(true);
    try {
      if (otpSent) {
        signIn(await api.verifyOtp({ phone, code, name: name || undefined }));
      } else {
        const result = await api.startOtp(phone);
        setPhone(result.phone);
        setDevCode(result.devCode);
        setOtpSent(true);
      }
    } catch (authError) {
      setError(
        authError instanceof ApiError
          ? authError.message
          : 'Authentication failed. Check the number and your connection.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.brand}>
        <Text style={styles.brandMark}>CC</Text>
      </View>
      <Text style={styles.title}>Chit Chat</Text>
      <Text style={styles.subtitle}>Messaging and calls</Text>

      <TextInput
        style={styles.input}
        placeholder="Phone, e.g. +919876543210"
        placeholderTextColor={palette.textMuted}
        value={phone}
        editable={!otpSent}
        keyboardType="phone-pad"
        autoComplete="tel"
        onChangeText={setPhone}
      />

      {otpSent && (
        <>
          <TextInput
            style={styles.input}
            placeholder="SMS code"
            placeholderTextColor={palette.textMuted}
            value={code}
            keyboardType="number-pad"
            autoComplete="sms-otp"
            onChangeText={setCode}
          />
          <TextInput
            style={styles.input}
            placeholder="Your name"
            placeholderTextColor={palette.textMuted}
            value={name}
            onChangeText={setName}
          />
        </>
      )}

      {devCode && <Text style={styles.devCode}>Development code: {devCode}</Text>}
      {error !== '' && <Text style={styles.error}>{error}</Text>}

      <Pressable style={styles.primary} onPress={() => void submit()} disabled={busy}>
        {busy ? (
          <ActivityIndicator color={palette.textInverse} />
        ) : (
          <Text style={styles.primaryLabel}>{otpSent ? 'Verify code' : 'Send code'}</Text>
        )}
      </Pressable>

      {otpSent && (
        <Pressable
          onPress={() => {
            setOtpSent(false);
            setCode('');
            setDevCode(null);
            setError('');
          }}
        >
          <Text style={styles.link}>Use a different number</Text>
        </Pressable>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    backgroundColor: palette.background,
    gap: spacing.md,
  },
  brand: {
    alignSelf: 'center',
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.brand,
  },
  brandMark: { color: palette.textInverse, fontSize: 26, fontWeight: '800' },
  title: { textAlign: 'center', fontSize: 26, fontWeight: '700', color: palette.text },
  subtitle: { textAlign: 'center', color: palette.textMuted, marginBottom: spacing.md },
  input: {
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontSize: 16,
    color: palette.text,
    backgroundColor: palette.surface,
  },
  primary: {
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    alignItems: 'center',
    backgroundColor: palette.brand,
  },
  primaryLabel: { color: palette.textInverse, fontSize: 16, fontWeight: '600' },
  link: { textAlign: 'center', color: palette.brandDark, marginTop: spacing.sm },
  devCode: { textAlign: 'center', color: palette.brandDark },
  error: { textAlign: 'center', color: palette.danger },
});
