'use client';

/**
 * Shift on/off toggle with a live duration timer — mirrors the field app's
 * dashboard shift control. Local-only (per browser, keyed by user id):
 * there's no backend "on duty" concept for staff yet, so this is a personal
 * timer, not something ops can see. Wiring it to a real duty-status
 * endpoint would be a separate, larger change.
 */

import { useEffect, useState } from 'react';
import { Play, Square } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

function storageKey(userId: number | string) {
  return `uniex_shift_started_at_${userId}`;
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

export default function ShiftToggle() {
  const { user } = useAuth();
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState<number>(Date.now());

  useEffect(() => {
    if (!user?.id) return;
    const raw = window.localStorage.getItem(storageKey(user.id));
    if (raw) {
      const ts = Number(raw);
      if (!Number.isNaN(ts)) setStartedAt(ts);
    }
  }, [user?.id]);

  useEffect(() => {
    if (!startedAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [startedAt]);

  if (!user?.id) return null;

  const toggle = () => {
    if (startedAt) {
      window.localStorage.removeItem(storageKey(user.id));
      setStartedAt(null);
    } else {
      const ts = Date.now();
      window.localStorage.setItem(storageKey(user.id), String(ts));
      setStartedAt(ts);
      setNow(ts);
    }
  };

  const onShift = Boolean(startedAt);

  return (
    <button
      type="button"
      onClick={toggle}
      className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
        onShift
          ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-500/15'
          : 'bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 text-gray-600 dark:text-slate-400 border-gray-200 dark:border-white/10 hover:bg-gray-200'
      }`}
      title={onShift ? 'End your shift' : 'Start your shift'}
    >
      {onShift ? <Square size={13} /> : <Play size={13} />}
      <span>{onShift ? 'On Shift' : 'Start Shift'}</span>
      {onShift && startedAt && (
        <span className="font-mono tabular-nums text-emerald-800">{formatDuration(now - startedAt)}</span>
      )}
    </button>
  );
}
