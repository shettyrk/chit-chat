import type { Message } from '@chitchat/shared-types';

export function initialsForName(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  const second = parts[1];
  const initials = second ? `${first?.[0] ?? ''}${second[0]}` : first?.slice(0, 2);
  return (initials || 'CC').toUpperCase();
}

export function formatTime(timestamp: string | null | undefined): string {
  const date = timestamp ? new Date(timestamp) : new Date();
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function dayLabel(timestamp: string | null | undefined): string {
  const date = timestamp ? new Date(timestamp) : new Date();
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

export function messagePreview(message: Message | null | undefined): string {
  if (!message) return '';
  if (message.deleted) return 'This message was deleted';
  switch (message.type) {
    case 'IMAGE':
      return 'Photo';
    case 'VIDEO':
      return 'Video';
    case 'AUDIO':
      return 'Voice message';
    case 'FILE':
      return 'Attachment';
    case 'CALL':
      return message.content || 'Call';
    default:
      return message.content || 'Message';
  }
}

export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(Math.floor(totalSeconds), 0);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(remainder)}` : `${minutes}:${pad(remainder)}`;
}

/** Flattens device contacts into a de-duplicated list of phone numbers. */
export function phoneNumbersFromContacts(
  contacts: Array<{ phoneNumbers?: Array<{ number?: string | null }> | undefined }>,
): string[] {
  const phones = new Set<string>();
  for (const contact of contacts) {
    for (const entry of contact.phoneNumbers ?? []) {
      if (entry?.number) phones.add(entry.number);
    }
  }
  return [...phones];
}
