import { useEffect, useMemo, useRef, useState } from 'react';
import { Image as ImageIcon, Paperclip, Reply, Send, Smile, X } from 'lucide-react';
import type { ChatId, MessageType } from '@chitchat/shared-types';

import { messagePreview } from '../../lib/format';
import type { ChatMessage } from '../../lib/types';
import { useAuthenticatedSession } from '../../providers/SessionProvider';

interface ComposerProps {
  chatId: ChatId;
  blocked: boolean;
  enterToSend: boolean;
  replyTo: ChatMessage | null;
  onClearReply: () => void;
  onSent: (message: ChatMessage) => void;
}

/** Picks the message type the server should record for an uploaded file. */
function messageTypeForFile(file: File): MessageType {
  if (file.type.startsWith('image/')) return 'IMAGE';
  if (file.type.startsWith('video/')) return 'VIDEO';
  if (file.type.startsWith('audio/')) return 'AUDIO';
  return 'FILE';
}

export function Composer({
  chatId,
  blocked,
  enterToSend,
  replyTo,
  onClearReply,
  onSent,
}: ComposerProps) {
  const { api } = useAuthenticatedSession();
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const typingRef = useRef(false);

  const previews = useMemo(
    () =>
      files.map((file) => ({
        file,
        url: URL.createObjectURL(file),
        isImage: file.type.startsWith('image/'),
      })),
    [files],
  );

  // Object URLs leak until explicitly revoked.
  useEffect(
    () => () => {
      for (const preview of previews) URL.revokeObjectURL(preview.url);
    },
    [previews],
  );

  // Reset the draft when switching conversations.
  useEffect(() => {
    setText('');
    setFiles([]);
    setError(null);
  }, [chatId]);

  const signalTyping = (typing: boolean) => {
    if (typingRef.current === typing) return;
    typingRef.current = typing;
    void api.sendTyping(chatId, typing).catch(() => {});
  };

  const addFiles = (list: FileList | null) => {
    const next = Array.from(list ?? []);
    if (next.length === 0) return;
    setFiles((current) => [...current, ...next].slice(0, 10));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (blocked || sending) return;

    const trimmed = text.trim();
    if (!trimmed && files.length === 0) return;

    setSending(true);
    setError(null);
    try {
      if (files.length === 0) {
        const message = await api.sendMessage({
          chatId,
          content: trimmed,
          type: 'TEXT',
          replyToMessageId: replyTo?.id,
        });
        onSent({ ...message, deliveryStatus: 'SENT' });
      } else {
        // Upload then send, one message per attachment; the caption rides the first.
        for (const [index, file] of files.entries()) {
          const { url } = await api.uploadMedia(file);
          const message = await api.sendMessage({
            chatId,
            content: index === 0 ? trimmed : undefined,
            type: messageTypeForFile(file),
            mediaUrl: url,
            replyToMessageId: index === 0 ? replyTo?.id : undefined,
          });
          onSent({ ...message, deliveryStatus: 'SENT' });
        }
      }
      setText('');
      setFiles([]);
      onClearReply();
      signalTyping(false);
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : 'Message could not be sent');
    } finally {
      setSending(false);
    }
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (enterToSend && event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  };

  return (
    <form className={`composer ${blocked ? 'blocked' : ''}`} onSubmit={submit}>
      {blocked && (
        <p className="composer-notice">
          This contact is blocked. Unblock them from chat details to send messages.
        </p>
      )}
      {error && <p className="composer-notice error">{error}</p>}

      {replyTo && (
        <div className="reply-draft">
          <Reply size={15} />
          <span>{replyTo.content || messagePreview(replyTo)}</span>
          <button className="icon-button mini" type="button" onClick={onClearReply} title="Cancel reply">
            <X size={14} />
          </button>
        </div>
      )}

      {previews.length > 0 && (
        <div className="media-preview-strip">
          {previews.map((preview, index) => (
            <div key={`${preview.file.name}-${preview.file.lastModified}`} className="media-preview">
              {preview.isImage ? <img src={preview.url} alt="" /> : <Paperclip size={18} />}
              <span>{preview.file.name}</span>
              <button
                className="icon-button mini"
                type="button"
                title="Remove"
                onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      <button
        className="icon-button"
        type="button"
        title="Emoji"
        disabled={blocked}
        onClick={() => setText((current) => `${current}🙂`)}
      >
        <Smile size={18} />
      </button>

      <label className="icon-button" title="Attach file">
        <Paperclip size={18} />
        <input
          type="file"
          multiple
          disabled={blocked}
          onChange={(event) => {
            addFiles(event.target.files);
            event.target.value = '';
          }}
        />
      </label>

      <label className="icon-button" title="Attach image">
        <ImageIcon size={18} />
        <input
          type="file"
          accept="image/*"
          multiple
          disabled={blocked}
          onChange={(event) => {
            addFiles(event.target.files);
            event.target.value = '';
          }}
        />
      </label>

      <textarea
        value={text}
        rows={1}
        disabled={blocked}
        placeholder={
          blocked
            ? 'Unblock this contact to send messages'
            : files.length
              ? 'Add a caption'
              : 'Type a message'
        }
        onFocus={() => signalTyping(true)}
        onBlur={() => signalTyping(false)}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
      />

      <button className="send-button" type="submit" title="Send" disabled={blocked || sending}>
        <Send size={18} />
      </button>
    </form>
  );
}
