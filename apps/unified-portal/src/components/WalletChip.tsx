'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Wallet } from 'lucide-react';
import { useFeatureFlags } from '@/contexts/FeatureFlagsContext';
import { walletApi } from '@/lib/api';

/** Balance button linking to the wallet page; renders nothing when the wallet is off or unreachable. */
export default function WalletChip({ className = '' }: { className?: string }) {
  const { hasFeature } = useFeatureFlags();
  const enabled = hasFeature('wallet');
  const [balance, setBalance] = useState<number | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    walletApi.getBalance()
      .then((w) => { if (!cancelled) setBalance(w.balance); })
      .catch(() => { if (!cancelled) setBalance(null); });
    return () => { cancelled = true; };
  }, [enabled]);

  if (!enabled || balance === null) return null;

  return (
    <Link
      href="/dashboard/wallet"
      className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-900 font-medium text-xs sm:text-sm hover:bg-emerald-100 shadow-2xs transition-all ${className}`}
    >
      <Wallet size={15} className="text-emerald-700" />
      <span>Wallet</span>
      <span className="font-bold tabular-nums">₹{balance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
    </Link>
  );
}
