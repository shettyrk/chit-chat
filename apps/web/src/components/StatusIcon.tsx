import { Check, CheckCheck } from 'lucide-react';
import type { DeliveryStatus } from '@chitchat/shared-types';

export function StatusIcon({ status }: { status: DeliveryStatus }) {
  if (status === 'READ') return <CheckCheck size={15} className="read" />;
  if (status === 'DELIVERED') return <CheckCheck size={15} />;
  return <Check size={15} />;
}
