export function parseJson(value) {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export function chatsKey(userId) {
  return `cache:${userId}:chats`;
}

export function usersKey(userId) {
  return `cache:${userId}:users`;
}

export function messagesKey(chatId) {
  return `cache:chat:${chatId}:messages`;
}

function chatIdentity(chat) {
  if (chat.type === 'PRIVATE') return `PRIVATE:${[...chat.memberIds].sort((a, b) => a - b).join(':')}`;
  return `GROUP:${chat.id}`;
}

export function dedupeChats(chats) {
  const byIdentity = new Map();
  chats.forEach((chat) => {
    const key = chatIdentity(chat);
    const existing = byIdentity.get(key);
    if (!existing || chat.id < existing.id) byIdentity.set(key, chat);
  });
  return [...byIdentity.values()].sort((a, b) => b.id - a.id);
}

export function sortChatsByActivity(chats, lastMessageByChat = {}) {
  return dedupeChats(chats).sort((a, b) => {
    const aTime = new Date(lastMessageByChat[a.id]?.timestamp || a.createdAt || 0).getTime();
    const bTime = new Date(lastMessageByChat[b.id]?.timestamp || b.createdAt || 0).getTime();
    if (aTime !== bTime) return bTime - aTime;
    return b.id - a.id;
  });
}

export function upsertMessage(messages, message) {
  if (messages.some((item) => item.id === message.id)) return messages;
  return [...messages, message].sort((a, b) => new Date(a.timestamp || 0) - new Date(b.timestamp || 0));
}

export function fileNameFromUrl(mediaUrl) {
  if (!mediaUrl) return 'Attachment';
  const name = decodeURIComponent(mediaUrl.split('/').pop() || 'Attachment');
  return name.replace(/^[0-9a-f-]+-/i, '') || 'Attachment';
}

export function formatTime(timestamp) {
  const date = timestamp ? new Date(timestamp) : new Date();
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function messagePreview(message) {
  if (!message) return '';
  if (message.type === 'IMAGE') return 'Photo';
  if (message.type === 'FILE') return 'Attachment';
  return message.content || 'Message';
}

export function dayLabel(timestamp) {
  const date = timestamp ? new Date(timestamp) : new Date();
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

export function contactPhonesFromDeviceContacts(contacts) {
  const phones = new Set();
  contacts.forEach((contact) => {
    (contact.phoneNumbers || []).forEach((entry) => {
      if (entry?.number) phones.add(entry.number);
    });
  });
  return [...phones];
}

export function initialsForName(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const initials = parts.length > 1 ? `${parts[0][0]}${parts[1][0]}` : parts[0]?.slice(0, 2);
  return (initials || 'CC').toUpperCase();
}

export function uploadErrorMessage(error) {
  if (error?.response?.status === 413) return 'The selected file is too large for the server.';
  return error?.response?.data?.message || error?.message || 'Message was not sent. Check your connection.';
}
