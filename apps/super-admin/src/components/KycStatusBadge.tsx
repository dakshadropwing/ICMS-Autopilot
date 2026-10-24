import React from 'react';
import { CheckCircle2, Clock, AlertCircle, CircleDashed, CircleDot } from 'lucide-react';

const MAP: Record<string, { cls: string; label: string; Icon: React.ElementType }> = {
  verified: { cls: 'badge-success', label: 'Verified', Icon: CheckCircle2 },
  in_review: { cls: 'badge-info', label: 'In review', Icon: Clock },
  action_needed: { cls: 'badge-error', label: 'Action needed', Icon: AlertCircle },
  incomplete: { cls: 'badge-warning', label: 'Incomplete', Icon: CircleDot },
  not_started: { cls: 'badge-neutral', label: 'Not started', Icon: CircleDashed },
};

export default function KycStatusBadge({ status }: { status?: string }) {
  const m = MAP[status || 'not_started'] || MAP.not_started;
  const Icon = m.Icon;
  return (
    <span className={`badge ${m.cls}`} style={{ whiteSpace: 'nowrap' }}>
      <Icon size={11} aria-hidden="true" /> {m.label}
    </span>
  );
}
