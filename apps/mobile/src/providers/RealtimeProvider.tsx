import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import { RealtimeClient } from '@chitchat/api-client';
import type { ConnectionStatus } from '@chitchat/shared-types';

import { WS_URL } from '../config';
import { useAuthenticatedSession } from './SessionProvider';

interface RealtimeContextValue {
  client: RealtimeClient;
  status: ConnectionStatus;
}

const RealtimeContext = createContext<RealtimeContextValue | null>(null);

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { session } = useAuthenticatedSession();
  const [status, setStatus] = useState<ConnectionStatus>('connecting');

  // The token now rotates every few minutes. Reading it through a ref keeps the
  // socket alive across a refresh; keying the client on it would tear down and
  // rebuild the connection on every renewal.
  const tokenRef = useRef(session.token);
  tokenRef.current = session.token;

  const client = useMemo(
    () =>
      new RealtimeClient({
        url: WS_URL,
        // Re-read at CONNECT, so a reconnect always uses the current token.
        getToken: () => tokenRef.current,
        onStatusChange: setStatus,
      }),
    // Keyed on identity, not credentials: a different user must get a new
    // connection, a renewed token must not.
    [session.user.id],
  );

  useEffect(() => {
    client.activate();
    return () => {
      void client.deactivate();
    };
  }, [client]);

  /**
   * iOS and Android suspend sockets in the background. Reactivating on
   * foreground gets messages flowing again immediately rather than waiting for
   * the reconnect timer to notice.
   */
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') client.activate();
    });
    return () => subscription.remove();
  }, [client]);

  const value = useMemo<RealtimeContextValue>(() => ({ client, status }), [client, status]);
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtime(): RealtimeContextValue {
  const context = useContext(RealtimeContext);
  if (!context) throw new Error('useRealtime must be used inside a RealtimeProvider');
  return context;
}
