import { Check, CheckCheck } from 'lucide-react';

export function StatusIcon({ status }) {
  if (status === 'READ') return <CheckCheck size={15} className="read" />;
  if (status === 'DELIVERED') return <CheckCheck size={15} />;
  return <Check size={15} />;
}

