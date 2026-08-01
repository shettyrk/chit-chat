import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { RealtimeClient } from '@chitchat/api-client';
import type { ConnectionStatus } from '@chitchat/shared-types';

import { WS_URL } from '../config';
import { useAuthenticatedSession } from './SessionProvider';

interface RealtimeContextValue {
  client: RealtimeClient;
  status: ConnectionStatus;
}

const RealtimeContext = createContext<RealtimeContextValue | null>(null);

/**
 * Owns the single STOMP connection.
 *
 * Chat, presence and call signaling all ride this one socket, so it is created
 * once per session rather than per feature.
 */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { session } = useAuthenticatedSession();
  const [status, setStatus] = useState<ConnectionStatus>('connecting');

  const client = useMemo(
    () =>
      new RealtimeClient({
        url: WS_URL,
        getToken: () => session.token,
        onStatusChange: setStatus,
      }),
    // Keyed on the token: a new sign-in must reconnect with the new credentials.
    [session.token],
  );

  useEffect(() => {
    client.activate();
    return () => {
      void client.deactivate();
    };
  }, [client]);

  const value = useMemo<RealtimeContextValue>(() => ({ client, status }), [client, status]);
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtime(): RealtimeContextValue {
  const context = useContext(RealtimeContext);
  if (!context) throw new Error('useRealtime must be used inside a RealtimeProvider');
  return context;
}
