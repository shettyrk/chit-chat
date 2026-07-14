import React, { useEffect, useMemo, useState } from 'react';
import { Image, Info, MessageCircle, Paperclip, Phone, Reply, Send, Smile, Video, X } from 'lucide-react';
import { API_BASE_URL } from '../config';
import { useApi } from '../context/ApiContext';
import { dayLabel, formatTime, messagePreview } from '../utils/chat';
import { Avatar } from './Avatar';
import { StatusIcon } from './StatusIcon';

export function ChatWindow({ chat, messages, typing, users, presenceByUser, settings, blockedUserIds, onOpenDetails, onSent }) {
  const { api, session } = useApi();
  const [text, setText] = useState('');
  const [files, setFiles] = useState([]);
  const [replyTo, setReplyTo] = useState(null);
  const mediaPreviews = useMemo(() => files.map((file) => ({
    file,
    url: URL.createObjectURL(file),
    image: file.type.startsWith('image/')
  })), [files]);

  useEffect(() => () => {
    mediaPreviews.forEach((preview) => URL.revokeObjectURL(preview.url));
  }, [mediaPreviews]);

  useEffect(() => {
    setText('');
    setFiles([]);
    setReplyTo(null);
  }, [chat?.id]);

  if (!chat) {
    return (
      <section className="empty-state">
        <div className="empty-illustration"><MessageCircle size={48} /></div>
        <h2>Chit Chat Web</h2>
        <p>Select a conversation to start messaging.</p>
      </section>
    );
  }

  const recipients = [...new Set(chat.memberIds.filter((id) => id !== session.user.id))];
  const otherUserId = chat.type === 'PRIVATE' ? recipients[0] : null;
  const otherUser = users.find((user) => user.id === otherUserId);
  const blocked = chat.type === 'PRIVATE' && blockedUserIds.includes(otherUserId);
  const groupMemberNames = chat.type === 'GROUP'
    ? chat.memberIds
      .map((id) => id === session.user.id ? 'You' : users.find((user) => user.id === id)?.name || `Member #${id}`)
      .filter(Boolean)
    : [];
  const groupPreview = groupMemberNames.length
    ? `${chat.memberIds.length} members - ${groupMemberNames.slice(0, 4).join(', ')}${groupMemberNames.length > 4 ? '...' : ''}`
    : `${chat.memberIds.length} members`;
  const title = chat.name || (chat.type === 'GROUP' ? 'Group chat' : otherUser?.name || 'Private chat');
  const subtitle = typing
    ? `${users.find((user) => user.id === typing)?.name || 'Someone'} is typing`
    : chat.type === 'PRIVATE'
      ? presenceByUser[otherUserId] || 'OFFLINE'
      : groupPreview;
  const sendTyping = (typingState) => {
    api.post('/api/presence/typing', { chatId: chat.id, userId: session.user.id, typing: typingState }).catch(() => {});
  };

  const addFiles = (fileList) => {
    const nextFiles = Array.from(fileList || []);
    if (!nextFiles.length) return;
    setFiles((current) => [...current, ...nextFiles].slice(0, 10));
  };

  const removeFile = (index) => {
    setFiles((current) => current.filter((_, currentIndex) => currentIndex !== index));
  };

  const send = async (event) => {
    event.preventDefault();
    if (blocked) return;
    const trimmedText = text.trim();
    if (!trimmedText && files.length === 0) return;

    const sendMessage = async ({ content, type, mediaUrl }) => {
      const { data } = await api.post('/api/messages', {
        chatId: chat.id,
        senderId: session.user.id,
        recipientIds: recipients,
        content,
        type,
        mediaUrl,
        replyToMessageId: replyTo?.id || null
      });
      onSent({ ...data, status: 'SENT' });
    };

    if (files.length === 0) {
      await sendMessage({ content: text, type: 'TEXT', mediaUrl: null });
    } else {
      for (const [index, selectedFile] of files.entries()) {
        const form = new FormData();
        form.append('file', selectedFile);
        const { data } = await api.post('/api/messages/media', form);
        await sendMessage({
          content: index === 0 ? text : '',
          type: selectedFile.type.startsWith('image/') ? 'IMAGE' : 'FILE',
          mediaUrl: data.url
        });
      }
    }

    setText('');
    setFiles([]);
    setReplyTo(null);
    sendTyping(false);
  };

  const handleKeyDown = (event) => {
    if (settings.enterToSend && event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  };

  let previousDay = '';

  return (
    <section className="chat-window">
      <header className="chat-header">
        <Avatar label={title} status={chat.type === 'PRIVATE' ? subtitle : null} group={chat.type === 'GROUP'} src={otherUser?.avatarUrl} />
        <div>
          <strong>{title}</strong>
          <span>{subtitle}</span>
        </div>
        <div className="chat-actions">
          <button className="icon-button" type="button" title="Voice call"><Phone size={18} /></button>
          <button className="icon-button" type="button" title="Video call"><Video size={18} /></button>
          <button className="icon-button" type="button" title="Chat details" onClick={onOpenDetails}><Info size={18} /></button>
        </div>
      </header>
      <div className="message-list">
        {messages.map((message) => {
          const own = message.senderId === session.user.id;
          const currentDay = dayLabel(message.timestamp);
          const showDay = currentDay !== previousDay;
          previousDay = currentDay;
          return (
            <React.Fragment key={message.id}>
              {showDay && <div className="date-chip">{currentDay}</div>}
              <article className={`bubble ${own ? 'own' : ''}`}>
                {message.replyPreview && (
                  <button className="quoted-message" type="button" onClick={() => setReplyTo(message)} title="Reply to quoted message">
                    <Reply size={13} />
                    <span>{message.replyPreview}</span>
                  </button>
                )}
                {message.type === 'IMAGE' && <img src={`${API_BASE_URL}${message.mediaUrl}`} alt="" />}
                {message.type === 'FILE' && <a href={`${API_BASE_URL}${message.mediaUrl}`}>Attachment</a>}
                {message.content && <p>{message.content}</p>}
                <footer>
                  <button className="reply-button" type="button" onClick={() => setReplyTo(message)} title="Reply">
                    <Reply size={14} />
                  </button>
                  <time>{formatTime(message.timestamp)}</time>
                  {own && settings.readReceipts && <StatusIcon status={message.status || 'SENT'} />}
                </footer>
              </article>
            </React.Fragment>
          );
        })}
      </div>
      <form className={`composer ${blocked ? 'blocked' : ''}`} onSubmit={send}>
        {blocked && <p className="composer-notice">This contact is blocked. Unblock them from chat details to send messages.</p>}
        {replyTo && (
          <div className="reply-draft">
            <Reply size={15} />
            <span>{replyTo.content || messagePreview(replyTo)}</span>
            <button className="icon-button mini" type="button" onClick={() => setReplyTo(null)} title="Cancel reply">
              <X size={14} />
            </button>
          </div>
        )}
        {mediaPreviews.length > 0 && (
          <div className="media-preview-strip">
            {mediaPreviews.map((preview, index) => (
              <div key={`${preview.file.name}-${preview.file.lastModified}-${index}`} className="media-preview">
                {preview.image ? <img src={preview.url} alt="" /> : <Paperclip size={18} />}
                <span>{preview.file.name}</span>
                <button className="icon-button mini" type="button" onClick={() => removeFile(index)} title="Remove media">
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
        <button className="icon-button" type="button" title="Emoji" disabled={blocked} onClick={() => setText((current) => `${current}:)`)}>
          <Smile size={18} />
        </button>
        <label className="icon-button" title="Attach file">
          <Paperclip size={18} />
          <input type="file" multiple disabled={blocked} onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
        </label>
        <label className="icon-button" title="Attach image">
          <Image size={18} />
          <input type="file" accept="image/*" multiple disabled={blocked} onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
        </label>
        <textarea
          value={text}
          placeholder={blocked ? 'Unblock this contact to send messages' : files.length ? 'Add a caption' : 'Type a message'}
          rows={1}
          disabled={blocked}
          onFocus={() => sendTyping(true)}
          onBlur={() => sendTyping(false)}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button className="send-button" type="submit" title="Send" disabled={blocked}><Send size={18} /></button>
      </form>
    </section>
  );
}

