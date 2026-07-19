import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { styles } from '../styles';

export function AuthScreen({ onStartOtp, onVerifyOtp }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [devCode, setDevCode] = useState(null);
  const [busy, setBusy] = useState(false);

  const requestCode = async () => {
    setBusy(true);
    try {
      const result = await onStartOtp(phone);
      setPhone(result.phone || phone);
      setDevCode(result.devCode || null);
      setOtpSent(true);
    } catch (error) {
      Alert.alert('Code request failed', error?.response?.data?.message || 'Check the phone number and try again.');
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async () => {
    setBusy(true);
    try {
      await onVerifyOtp(phone, code, name);
    } catch (error) {
      Alert.alert('Verification failed', error?.response?.data?.message || 'Check the code and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.authScreen}>
      <View style={styles.panel}>
        <View style={styles.brandMark}>
          <Text style={styles.brandMarkText}>CC</Text>
        </View>
        <Text style={styles.title}>Chit Chat</Text>
        <TextInput style={styles.input} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="Phone, e.g. +919876543210" editable={!otpSent} />
        {otpSent && <TextInput style={styles.input} value={code} onChangeText={setCode} keyboardType="number-pad" placeholder="SMS code" />}
        {otpSent && <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Name" />}
        {devCode && <Text style={styles.devCode}>Development code: {devCode}</Text>}
        <Pressable style={[styles.primaryButton, busy && styles.buttonDisabled]} onPress={otpSent ? verifyCode : requestCode} disabled={busy}>
          <Text style={styles.primaryButtonText}>{busy ? 'Please wait' : otpSent ? 'Verify code' : 'Send code'}</Text>
        </Pressable>
        {otpSent && (
          <Pressable style={styles.secondaryButton} onPress={() => {
            setOtpSent(false);
            setCode('');
            setDevCode(null);
          }} disabled={busy}>
            <Text style={styles.secondaryButtonText}>Change number</Text>
          </Pressable>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}
