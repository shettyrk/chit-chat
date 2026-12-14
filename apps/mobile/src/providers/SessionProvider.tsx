import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ApiClient } from '@chitchat/api-client';
import type { Session, User } from '@chitchat/shared-types';

import { API_BASE_URL, STORAGE_KEYS } from '../config';
import { readJson, removeKey, writeJson } from '../lib/storage';

interface SessionContextValue {
  session: Session | null;
  api: ApiClient;
  booting: boolean;
  signIn: (session: Session) => void;
  signOut: () => void;
  updateUser: (user: Partial<User>) => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [booting, setBooting] = useState(true);

  // Read through a ref so one ApiClient survives sign-in and sign-out.
  const sessionRef = useRef<Session | null>(null);
  sessionRef.current = session;

  // Restore the persisted session before showing anything.
  useEffect(() => {
    let cancelled = false;
    void readJson<Session | null>(STORAGE_KEYS.session, null).then((stored) => {
      if (cancelled) return;
      if (stored) {
        // Ref as well as state: a request can fire before the next render.
        sessionRef.current = stored;
        setSession(stored);
      }
      setBooting(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Writes the ref as well as state and storage: `ApiClient` reads the token
   * back through `getToken` as soon as a refresh resolves, well before React
   * has re-rendered and reassigned the ref above.
   */
  const storeSession = useCallback((next: Session | null) => {
    sessionRef.current = next;
    if (next) {
      void writeJson(STORAGE_KEYS.session, next);
    } else {
      void removeKey(STORAGE_KEYS.session);
    }
    setSession(next);
  }, []);

  const api = useMemo(
    () =>
      new ApiClient({
        baseUrl: API_BASE_URL,
        getToken: () => sessionRef.current?.token ?? null,
        getRefreshToken: () => sessionRef.current?.refreshToken ?? null,
        // Access tokens are short-lived; without this the app would bounce to
        // the login screen every few minutes. Refresh tokens rotate, so the
        // replacement must be persisted.
        onSessionRefreshed: (next) => storeSession(next),
        onUnauthorized: () => {
          storeSession(null);
        },
        // Mobile networks are slower than a desktop connection.
        timeoutMs: 30_000,
      }),
    [storeSession],
  );

  const signIn = useCallback(
    (next: Session) => {
      storeSession(next);
    },
    [storeSession],
  );

  const signOut = useCallback(() => {
    const current = sessionRef.current;
    if (current) {
      // Best-effort: tell the server we are going offline before dropping the token.
      void api.setOffline(current.user.id).catch(() => {});
    }
    // Started before the session is cleared: `logout` reads the tokens it
    // revokes synchronously, so the order matters.
    const revoking = api.logout();
    storeSession(null);
    void revoking;
  }, [api, storeSession]);

  const updateUser = useCallback(
    (user: Partial<User>) => {
      const current = sessionRef.current;
      if (!current) return;
      storeSession({ ...current, user: { ...current.user, ...user } });
    },
    [storeSession],
  );

  const value = useMemo<SessionContextValue>(
    () => ({ session, api, booting, signIn, signOut, updateUser }),
    [session, api, booting, signIn, signOut, updateUser],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) throw new Error('useSession must be used inside a SessionProvider');
  return context;
}

export function useAuthenticatedSession(): SessionContextValue & { session: Session } {
  const context = useSession();
  if (!context.session) throw new Error('This component requires an authenticated session');
  return context as SessionContextValue & { session: Session };
}
