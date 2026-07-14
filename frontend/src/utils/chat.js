export function readStoredJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

export function parseFrameBody(body) {
  try {
    const parsed = JSON.parse(body);
    return typeof parsed === 'string' ? JSON.parse(parsed) : parsed;
  } catch {
    return null;
  }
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

export function initialsForName(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const initials = parts.length > 1 ? `${parts[0][0]}${parts[1][0]}` : parts[0]?.slice(0, 2);
  return (initials || 'CC').toUpperCase();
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

