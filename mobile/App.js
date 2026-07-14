import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, SafeAreaView } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { styles } from './src/styles';
import { DEFAULT_API_BASE_URL, DEFAULT_WEB_SOCKET_URL, normalizeUrl, normalizeWebSocketUrl, webSocketUrlFromApiBase } from './src/config';
import { STORAGE_KEYS } from './src/constants';
import { readJson, writeJson } from './src/utils/storage';
import { AuthScreen } from './src/screens/AuthScreen';
import { ChatApp } from './src/screens/ChatApp';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false
  })
});

export default function App() {
  const [apiBaseUrl, setApiBaseUrl] = useState(DEFAULT_API_BASE_URL);
  const [webSocketUrl, setWebSocketUrl] = useState(DEFAULT_WEB_SOCKET_URL);
  const [session, setSession] = useState(null);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem(STORAGE_KEYS.apiBaseUrl),
      AsyncStorage.getItem(STORAGE_KEYS.webSocketUrl),
      readJson(STORAGE_KEYS.session, null)
    ]).then(([storedApiBaseUrl, storedWebSocketUrl, storedSession]) => {
      if (storedApiBaseUrl) setApiBaseUrl(storedApiBaseUrl);
      if (storedWebSocketUrl) setWebSocketUrl(storedWebSocketUrl);
      else if (storedApiBaseUrl) setWebSocketUrl(webSocketUrlFromApiBase(storedApiBaseUrl));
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

  const saveServerUrls = async (nextApiBaseUrl, nextWebSocketUrl) => {
    const normalizedApiBaseUrl = normalizeUrl(nextApiBaseUrl);
    const normalizedWebSocketUrl = normalizeWebSocketUrl(nextWebSocketUrl, normalizedApiBaseUrl);
    setApiBaseUrl(normalizedApiBaseUrl);
    setWebSocketUrl(normalizedWebSocketUrl);
    await Promise.all([
      AsyncStorage.setItem(STORAGE_KEYS.apiBaseUrl, normalizedApiBaseUrl),
      AsyncStorage.setItem(STORAGE_KEYS.webSocketUrl, normalizedWebSocketUrl)
    ]);
    return { apiBaseUrl: normalizedApiBaseUrl, webSocketUrl: normalizedWebSocketUrl };
  };

  const login = async (phone, password, nextApiBaseUrl = apiBaseUrl) => {
    const normalizedApiBaseUrl = normalizeUrl(nextApiBaseUrl);
    const { data } = await axios.post(`${normalizedApiBaseUrl}/api/users/login`, { phone, password });
    await writeJson(STORAGE_KEYS.session, data);
    setSession(data);
  };

  const register = async (name, phone, password, nextApiBaseUrl = apiBaseUrl) => {
    const normalizedApiBaseUrl = normalizeUrl(nextApiBaseUrl);
    await axios.post(`${normalizedApiBaseUrl}/api/users/register`, { name, phone, password });
    await login(phone, password, normalizedApiBaseUrl);
  };

  const startOtp = async (phone, nextApiBaseUrl = apiBaseUrl) => {
    const normalizedApiBaseUrl = normalizeUrl(nextApiBaseUrl);
    const { data } = await axios.post(`${normalizedApiBaseUrl}/api/users/otp/start`, { phone });
    return data;
  };

  const verifyOtp = async (phone, code, name, nextApiBaseUrl = apiBaseUrl) => {
    const normalizedApiBaseUrl = normalizeUrl(nextApiBaseUrl);
    const { data } = await axios.post(`${normalizedApiBaseUrl}/api/users/otp/verify`, { phone, code, name });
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
          apiBaseUrl={apiBaseUrl}
          webSocketUrl={webSocketUrl}
          onServerUrlsChange={saveServerUrls}
          onStartOtp={startOtp}
          onVerifyOtp={verifyOtp}
        />
      )}
      <StatusBar style="dark" />
    </SafeAreaView>
  );
}
