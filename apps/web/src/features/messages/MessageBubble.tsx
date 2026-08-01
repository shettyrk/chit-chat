import { memo } from 'react';
import { PhoneMissed, Phone, Reply } from 'lucide-react';

import { API_BASE_URL } from '../../config';
import { formatTime, messagePreview } from '../../lib/format';
import type { ChatMessage } from '../../lib/types';
import { StatusIcon } from '../../components/StatusIcon';

interface MessageBubbleProps {
  message: ChatMessage;
  own: boolean;
  showReceipts: boolean;
  onReply: (message: ChatMessage) => void;
}

/**
 * Memoized: a long conversation re-renders on every incoming frame, and
 * bubbles are by far the most numerous nodes in the tree.
 */
export const MessageBubble = memo(function MessageBubble({
  message,
  own,
  showReceipts,
  onReply,
}: MessageBubbleProps) {
  // Call entries are timeline records, not chat bubbles.
  if (message.type === 'CALL') {
    const missed = message.content?.includes('Missed') ?? false;
    return (
      <div className={`call-entry ${missed ? 'missed' : ''}`}>
        {missed ? <PhoneMissed size={15} /> : <Phone size={15} />}
        <span>{message.content ?? 'Call'}</span>
        <time>{formatTime(message.createdAt)}</time>
      </div>
    );
  }

  if (message.deleted) {
    return (
      <article className={`bubble deleted ${own ? 'own' : ''}`}>
        <p>
          <em>This message was deleted</em>
        </p>
        <footer>
          <time>{formatTime(message.createdAt)}</time>
        </footer>
      </article>
    );
  }

  const mediaUrl = message.mediaUrl ? `${API_BASE_URL}${message.mediaUrl}` : null;

  return (
    <article className={`bubble ${own ? 'own' : ''}`}>
      {message.replyPreview && (
        <button className="quoted-message" type="button" onClick={() => onReply(message)}>
          <Reply size={13} />
          <span>{message.replyPreview}</span>
        </button>
      )}

      {mediaUrl && message.type === 'IMAGE' && <img src={mediaUrl} alt="" loading="lazy" />}
      {mediaUrl && message.type === 'VIDEO' && <video src={mediaUrl} controls preload="metadata" />}
      {mediaUrl && message.type === 'AUDIO' && <audio src={mediaUrl} controls preload="metadata" />}
      {mediaUrl && message.type === 'FILE' && (
        <a href={mediaUrl} download>
          Attachment
        </a>
      )}

      {message.content && <p>{message.content}</p>}

      <footer>
        <button className="reply-button" type="button" onClick={() => onReply(message)} title="Reply">
          <Reply size={14} />
        </button>
        <time>{formatTime(message.createdAt)}</time>
        {own && showReceipts && <StatusIcon status={message.deliveryStatus ?? 'SENT'} />}
      </footer>
    </article>
  );
});

/** Exported for the reply draft, which shows the same summary text. */
export { messagePreview };
