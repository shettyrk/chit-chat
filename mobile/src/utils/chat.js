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

export function upsertMessage(messages, message) {
  if (messages.some((item) => item.id === message.id)) return messages;
  return [...messages, message].sort((a, b) => new Date(a.timestamp || 0) - new Date(b.timestamp || 0));
}

export function fileNameFromUrl(mediaUrl) {
  if (!mediaUrl) return 'Attachment';
  const name = decodeURIComponent(mediaUrl.split('/').pop() || 'Attachment');
  return name.replace(/^[0-9a-f-]+-/i, '') || 'Attachment';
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
