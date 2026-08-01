import { Users } from 'lucide-react';

import { initialsForName } from '../lib/format';

interface AvatarProps {
  label: string | null | undefined;
  status?: string | null;
  group?: boolean;
  src?: string | null;
  size?: 'small' | 'normal' | 'large';
}

export function Avatar({ label, status, group = false, src, size = 'normal' }: AvatarProps) {
  const online = status === 'ONLINE';
  const sizeClass = size === 'normal' ? '' : size;
  const iconSize = size === 'large' ? 28 : size === 'small' ? 15 : 18;

  return (
    <span className={`avatar ${group ? 'group' : ''} ${sizeClass}`}>
      {src ? <img src={src} alt="" /> : group ? <Users size={iconSize} /> : initialsForName(label)}
      {!group && status && <i className={online ? 'online' : ''} />}
    </span>
  );
}
