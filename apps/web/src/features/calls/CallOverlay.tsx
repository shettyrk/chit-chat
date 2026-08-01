import { useEffect, useState } from 'react';
import {
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Video as VideoIcon,
  VideoOff,
} from 'lucide-react';
import type { User, UserId } from '@chitchat/shared-types';

import { formatDuration } from '../../lib/format';
import { useCall } from '../../providers/CallProvider';
import { VideoTile } from './VideoTile';

interface CallOverlayProps {
  usersById: Map<UserId, User>;
  currentUser: User;
}

/** Full-screen call surface, shown whenever a call is anything but idle. */
export function CallOverlay({ usersById, currentUser }: CallOverlayProps) {
  const {
    phase,
    call,
    localStream,
    remoteStreams,
    micMuted,
    cameraOff,
    screenSharing,
    hangUp,
    toggleMic,
    toggleCamera,
    toggleScreenShare,
  } = useCall();

  const elapsed = useElapsedSeconds(call?.answeredAt ?? null);

  if (phase === 'idle' || phase === 'ringing-in' || !call) return null;

  const isVideo = call.media === 'VIDEO';
  const remoteEntries = Object.entries(remoteStreams).map(([userId, stream]) => ({
    userId: Number(userId),
    stream,
  }));

  const statusLine = (() => {
    switch (phase) {
      case 'ringing-out':
        return 'Ringing…';
      case 'connecting':
        return 'Connecting…';
      case 'ended':
        return call.status === 'MISSED' ? 'No answer' : 'Call ended';
      default:
        return call.answeredAt ? formatDuration(elapsed) : 'Connected';
    }
  })();

  const peerNames = call.participants
    .filter((participant) => participant.userId !== currentUser.id)
    .map((participant) => usersById.get(participant.userId)?.name ?? `User #${participant.userId}`);

  return (
    <div className="call-overlay" role="dialog" aria-modal="true" aria-label="Call in progress">
      <header className="call-header">
        <strong>{peerNames.join(', ') || 'Call'}</strong>
        <span>{statusLine}</span>
      </header>

      <div className={`call-stage ${remoteEntries.length > 1 ? 'grid' : 'single'}`}>
        {remoteEntries.length === 0 && (
          <div className="call-waiting">
            <p>{phase === 'ringing-out' ? 'Waiting for an answer' : 'Connecting'}</p>
          </div>
        )}
        {remoteEntries.map(({ userId, stream }) => {
          const peer = usersById.get(userId);
          return (
            <VideoTile
              key={userId}
              stream={stream}
              label={peer?.name ?? `User #${userId}`}
              avatarUrl={peer?.avatarUrl ?? null}
              audioOnly={!isVideo}
            />
          );
        })}

        {isVideo && localStream && (
          <div className="call-self-view">
            <VideoTile
              stream={localStream}
              label="You"
              avatarUrl={currentUser.avatarUrl}
              isLocal
              muted={micMuted}
            />
          </div>
        )}
      </div>

      <footer className="call-controls">
        <button
          className={`call-button ${micMuted ? 'muted' : ''}`}
          type="button"
          onClick={toggleMic}
          title={micMuted ? 'Unmute' : 'Mute'}
          aria-pressed={micMuted}
        >
          {micMuted ? <MicOff size={20} /> : <Mic size={20} />}
        </button>

        {isVideo && (
          <button
            className={`call-button ${cameraOff ? 'muted' : ''}`}
            type="button"
            onClick={toggleCamera}
            title={cameraOff ? 'Turn camera on' : 'Turn camera off'}
            aria-pressed={cameraOff}
          >
            {cameraOff ? <VideoOff size={20} /> : <VideoIcon size={20} />}
          </button>
        )}

        {isVideo && (
          <button
            className={`call-button ${screenSharing ? 'active' : ''}`}
            type="button"
            onClick={() => void toggleScreenShare()}
            title={screenSharing ? 'Stop sharing' : 'Share screen'}
            aria-pressed={screenSharing}
          >
            <MonitorUp size={20} />
          </button>
        )}

        <button
          className="call-button decline"
          type="button"
          onClick={() => void hangUp()}
          title="Hang up"
        >
          <PhoneOff size={20} />
        </button>
      </footer>
    </div>
  );
}

/** Seconds since the call was answered, ticking once per second. */
function useElapsedSeconds(answeredAt: string | null): number {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!answeredAt) {
      setElapsed(0);
      return undefined;
    }
    const startedAt = new Date(answeredAt).getTime();
    const tick = () => setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [answeredAt]);

  return elapsed;
}
