import { useEffect } from 'react';
import { Phone, PhoneOff, Video } from 'lucide-react';
import type { Call, User } from '@chitchat/shared-types';

import { Avatar } from '../../components/Avatar';
import { useRingtone } from './useRingtone';

interface IncomingCallCardProps {
  call: Call;
  caller: User | null;
  onAccept: () => void;
  onDecline: () => void;
  soundEnabled: boolean;
}

export function IncomingCallCard({
  call,
  caller,
  onAccept,
  onDecline,
  soundEnabled,
}: IncomingCallCardProps) {
  useRingtone(soundEnabled);

  // Escape declines, matching what people expect from a modal.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onDecline();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onDecline]);

  const name = caller?.name ?? `User #${call.initiatorId}`;
  const isVideo = call.media === 'VIDEO';

  return (
    <div className="incoming-call-backdrop" role="dialog" aria-modal="true" aria-label="Incoming call">
      <div className="incoming-call-card">
        <Avatar label={name} src={caller?.avatarUrl} size="large" />
        <strong>{name}</strong>
        <span>Incoming {isVideo ? 'video' : 'voice'} call</span>

        <div className="incoming-call-actions">
          <button className="call-button decline" type="button" onClick={onDecline} title="Decline">
            <PhoneOff size={22} />
          </button>
          <button className="call-button accept" type="button" onClick={onAccept} title="Accept">
            {isVideo ? <Video size={22} /> : <Phone size={22} />}
          </button>
        </div>
      </div>
    </div>
  );
}
