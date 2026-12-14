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

  /**
   * Writes the ref as well as state, because `ApiClient` reads the token back
   * through `getToken` the moment a refresh resolves — long before React has
   * re-rendered and assigned the ref above.
   */
  const storeSession = useCallback((next: Session | null) => {
    sessionRef.current = next;
    if (next) {
      writeJson(SESSION_STORAGE_KEY, next);
    } else {
      remove(SESSION_STORAGE_KEY);
    }
    setSession(next);
  }, []);

  const api = useMemo(
    () =>
      new ApiClient({
        baseUrl: API_BASE_URL,
        getToken: () => sessionRef.current?.token ?? null,
        getRefreshToken: () => sessionRef.current?.refreshToken ?? null,
        // Refresh tokens rotate, so the replacement has to be persisted or the
        // next renewal presents a token the server has already retired.
        onSessionRefreshed: (next) => storeSession(next),
        onUnauthorized: () => {
          // Refresh already failed by this point: the session is genuinely
          // over, so drop straight to the login screen.
          storeSession(null);
        },
      }),
    [storeSession],
  );

  const signOut = useCallback(() => {
    // Started before the local session is cleared: `logout` reads the tokens it
    // needs to revoke synchronously, so the order here matters. The result is
    // not awaited — the user leaves for the login screen either way, and a
    // failed revocation still expires on its own.
    const revoking = api.logout();
    storeSession(null);
    void revoking;
  }, [api, storeSession]);

  const signIn = useCallback(
    (next: Session) => {
      storeSession(next);
    },
    [storeSession],
  );

  const updateUser = useCallback(
    (user: Partial<User>) => {
      const current = sessionRef.current;
      if (!current) return;
      storeSession({ ...current, user: { ...current.user, ...user } });
    },
    [storeSession],
  );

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
