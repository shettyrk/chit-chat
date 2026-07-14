import { createContext, useContext, useMemo, useState } from 'react';
import axios from 'axios';
import { API_BASE_URL, joinUrl } from '../config';

const ApiContext = createContext(null);

export function ApiProvider({ children }) {
  const [session, setSession] = useState(() => {
    const raw = localStorage.getItem('session');
    return raw ? JSON.parse(raw) : null;
  });

  const api = useMemo(() => {
    const client = axios.create({ baseURL: API_BASE_URL });
    client.interceptors.request.use((config) => {
      if (session?.token) config.headers.Authorization = `Bearer ${session.token}`;
      return config;
    });
    return client;
  }, [session]);

  const startOtp = async (phone) => {
    const { data } = await axios.post(joinUrl(API_BASE_URL, '/api/users/otp/start'), { phone });
    return data;
  };

  const verifyOtp = async (phone, code, name) => {
    const { data } = await axios.post(joinUrl(API_BASE_URL, '/api/users/otp/verify'), { phone, code, name });
    localStorage.setItem('session', JSON.stringify(data));
    setSession(data);
  };

  const updateSessionUser = (user) => {
    setSession((current) => {
      if (!current) return current;
      const nextSession = { ...current, user: { ...current.user, ...user } };
      localStorage.setItem('session', JSON.stringify(nextSession));
      return nextSession;
    });
  };

  const logout = () => {
    localStorage.removeItem('session');
    setSession(null);
  };

  return <ApiContext.Provider value={{ api, session, startOtp, verifyOtp, updateSessionUser, logout }}>{children}</ApiContext.Provider>;
}

export function useApi() {
  return useContext(ApiContext);
}

