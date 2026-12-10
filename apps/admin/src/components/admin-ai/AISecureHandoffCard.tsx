'use client';

import Link from 'next/link';
import { Lock, ExternalLink, RefreshCw } from 'lucide-react';

export default function AISecureHandoffCard({
  title,
  recordUrl,
  reason,
  onVerify,
  verifying = false,
}: {
  title: string;
  recordUrl: string;
  reason: string;
  onVerify?: () => void;
  verifying?: boolean;
}) {
  return (
    <div className="mt-3 rounded-xl border border-blue-500/30 bg-blue-500/10 p-3.5 text-xs text-slate-200">
      <div className="flex items-start gap-2.5">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-blue-200">Secure Page Handoff — {title}</p>
          <p className="mt-1 leading-relaxed text-slate-300">{reason}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Link
              href={recordUrl}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white transition-colors hover:bg-blue-500"
            >
              Open Protected Workspace
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
            {onVerify && (
              <button
                type="button"
                disabled={verifying}
                onClick={onVerify}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 font-medium text-slate-200 transition-colors hover:bg-white/10 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${verifying ? 'animate-spin' : ''}`} />
                Verify Completion
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
