import { useEffect, useRef } from 'react';
import { MicOff, User } from 'lucide-react';

import { Avatar } from '../../components/Avatar';

interface VideoTileProps {
  stream: MediaStream | null;
  label: string;
  avatarUrl?: string | null;
  /** Local preview: muted to avoid feedback, and mirrored like a mirror would be. */
  isLocal?: boolean;
  muted?: boolean;
  audioOnly?: boolean;
}

/**
 * One participant's video.
 *
 * The stream is attached imperatively because `srcObject` takes a MediaStream
 * object, which cannot be expressed as a React attribute.
 */
export function VideoTile({
  stream,
  label,
  avatarUrl,
  isLocal = false,
  muted = false,
  audioOnly = false,
}: VideoTileProps) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const element = videoRef.current;
    if (!element) return;
    if (element.srcObject !== stream) {
      element.srcObject = stream;
    }
  }, [stream]);

  const hasVideo = !audioOnly && (stream?.getVideoTracks().some((track) => track.enabled) ?? false);

  return (
    <div className={`video-tile ${isLocal ? 'local' : ''} ${hasVideo ? '' : 'no-video'}`}>
      <video
        ref={videoRef}
        autoPlay
        playsInline
        // Never play local audio back, or the user hears themselves.
        muted={isLocal}
        className={isLocal ? 'mirrored' : ''}
      />
      {!hasVideo && (
        <div className="video-placeholder">
          {avatarUrl !== undefined ? (
            <Avatar label={label} src={avatarUrl} size="large" />
          ) : (
            <User size={40} />
          )}
        </div>
      )}
      <footer className="video-label">
        <span>{label}</span>
        {muted && <MicOff size={14} />}
      </footer>
    </div>
  );
}
