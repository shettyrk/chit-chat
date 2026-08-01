import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { ApiClient } from '@chitchat/api-client';
import type { Session, User } from '@chitchat/shared-types';

import { API_BASE_URL, SESSION_STORAGE_KEY } from '../config';
import { readJson, remove, writeJson } from '../lib/storage';

interface SessionContextValue {
  session: Session | null;
  api: ApiClient;
  signIn: (session: Session) => void;
  signOut: () => void;
  updateUser: (user: Partial<User>) => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() =>
    readJson<Session | null>(SESSION_STORAGE_KEY, null),
  );

  /**
   * The client reads the token through a ref rather than closing over state, so
   * a single ApiClient instance survives sign-in and sign-out. Recreating it
   * would tear down every in-flight request and retrigger effects that depend
   * on it.
   */
  const sessionRef = useRef(session);
  sessionRef.current = session;

  const signOut = useCallback(() => {
    remove(SESSION_STORAGE_KEY);
    setSession(null);
  }, []);

  const api = useMemo(
    () =>
      new ApiClient({
        baseUrl: API_BASE_URL,
        getToken: () => sessionRef.current?.token ?? null,
        onUnauthorized: () => {
          // The token expired or was revoked; drop straight to the login screen.
          remove(SESSION_STORAGE_KEY);
          setSession(null);
        },
      }),
    [],
  );

  const signIn = useCallback((next: Session) => {
    writeJson(SESSION_STORAGE_KEY, next);
    setSession(next);
  }, []);

  const updateUser = useCallback((user: Partial<User>) => {
    setSession((current) => {
      if (!current) return current;
      const next: Session = { ...current, user: { ...current.user, ...user } };
      writeJson(SESSION_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({ session, api, signIn, signOut, updateUser }),
    [session, api, signIn, signOut, updateUser],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) throw new Error('useSession must be used inside a SessionProvider');
  return context;
}

/** For the many components that only render once signed in. */
export function useAuthenticatedSession(): SessionContextValue & { session: Session } {
  const context = useSession();
  if (!context.session) throw new Error('This component requires an authenticated session');
  return context as SessionContextValue & { session: Session };
}
