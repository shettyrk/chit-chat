import { Users } from 'lucide-react';
import { initialsForName } from '../utils/chat';

export function Avatar({ label, status, group = false, src, size = 'normal' }) {
  const online = status === 'ONLINE';
  const sizeClass = size === 'large' ? 'large' : size === 'small' ? 'small' : '';
  return (
    <span className={`avatar ${group ? 'group' : ''} ${sizeClass}`}>
      {src ? <img src={src} alt="" /> : group ? <Users size={size === 'large' ? 28 : size === 'small' ? 15 : 18} /> : initialsForName(label)}
      {!group && status && <i className={online ? 'online' : ''} />}
    </span>
  );
}

