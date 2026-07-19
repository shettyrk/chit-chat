import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, SafeAreaView } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { styles } from './src/styles';
import { DEFAULT_API_BASE_URL, DEFAULT_WEB_SOCKET_URL } from './src/config';
import { STORAGE_KEYS } from './src/constants';
import { readJson, writeJson } from './src/utils/storage';
import { AuthScreen } from './src/screens/AuthScreen';
import { ChatApp } from './src/screens/ChatApp';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false
  })
});

export default function App() {
  const apiBaseUrl = DEFAULT_API_BASE_URL;
  const webSocketUrl = DEFAULT_WEB_SOCKET_URL;
  const [session, setSession] = useState(null);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    readJson(STORAGE_KEYS.session, null).then((storedSession) => {
      if (storedSession) setSession(storedSession);
    }).finally(() => setBooting(false));
  }, []);

  const api = useMemo(() => {
    const client = axios.create({ baseURL: apiBaseUrl, timeout: 12000 });
    client.interceptors.request.use((config) => {
      if (session?.token) config.headers.Authorization = `Bearer ${session.token}`;
      return config;
    });
    return client;
  }, [apiBaseUrl, session]);

  const startOtp = async (phone) => {
    const { data } = await axios.post(`${apiBaseUrl}/api/users/otp/start`, { phone });
    return data;
  };

  const verifyOtp = async (phone, code, name) => {
    const { data } = await axios.post(`${apiBaseUrl}/api/users/otp/verify`, { phone, code, name });
    await writeJson(STORAGE_KEYS.session, data);
    setSession(data);
  };

  const logout = async () => {
    if (session?.user?.id) {
      api.post(`/api/presence/${session.user.id}/offline`).catch(() => {});
    }
    await AsyncStorage.removeItem(STORAGE_KEYS.session);
    setSession(null);
  };

  const updateSessionUser = async (user) => {
    setSession((current) => {
      if (!current) return current;
      const nextSession = { ...current, user: { ...current.user, ...user } };
      writeJson(STORAGE_KEYS.session, nextSession).catch(() => {});
      return nextSession;
    });
  };

  if (booting) {
    return (
      <SafeAreaView style={styles.centered}>
        <ActivityIndicator />
        <StatusBar style="dark" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      {session ? (
        <ChatApp
          api={api}
          apiBaseUrl={apiBaseUrl}
          webSocketUrl={webSocketUrl}
          session={session}
          onLogout={logout}
          onSessionUserUpdate={updateSessionUser}
        />
      ) : (
        <AuthScreen
          onStartOtp={startOtp}
          onVerifyOtp={verifyOtp}
        />
      )}
      <StatusBar style="dark" />
    </SafeAreaView>
  );
}
