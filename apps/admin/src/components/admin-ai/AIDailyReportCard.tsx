'use client';

import type { AdminAIDailyReport } from '@uniex/api-client';
import { BarChart3, AlertTriangle, CheckCircle2 } from 'lucide-react';

export default function AIDailyReportCard({
  report,
  onAskCompareYesterday,
}: {
  report: AdminAIDailyReport;
  onAskCompareYesterday?: () => void;
}) {
  return (
    <div className="mt-3 space-y-3 rounded-xl border border-white/10 bg-[#121824] p-4 text-xs text-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-2.5">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-emerald-400" />
          <div>
            <p className="font-semibold text-white">{report.reporting_period}</p>
            <p className="text-[11px] text-slate-400">
              {report.source_departments.length} departments • {report.total_pending_work_count} pending item(s) • TZ {report.timezone}
            </p>
          </div>
        </div>
        {onAskCompareYesterday && (
          <button
            type="button"
            onClick={onAskCompareYesterday}
            className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            Compare vs Yesterday
          </button>
        )}
      </div>

      {report.department_with_most_pending_work && (
        <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
          <strong>Highest Backlog:</strong> {report.department_with_most_pending_work}
        </div>
      )}

      {report.missing_or_unavailable.length > 0 && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
          <p className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-3.5 w-3.5" />
            Unavailable Data Sources
          </p>
          <ul className="mt-1 list-disc pl-4">
            {report.missing_or_unavailable.map((err, idx) => (
              <li key={idx}>
                {err.department}: {err.error}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-2.5 sm:grid-cols-2">
        {report.departments.map((sec) => (
          <div key={sec.department} className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-100">{sec.label}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  sec.available
                    ? sec.pending_count > 0
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-rose-500/20 text-rose-300'
                }`}
              >
                {sec.available ? `${sec.pending_count} pending` : 'Unavailable'}
              </span>
            </div>

            {!sec.available ? (
              <p className="mt-1.5 text-[11px] text-rose-300">{sec.error}</p>
            ) : (
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                {sec.metrics.slice(0, 4).map((m) => (
                  <div key={m.key} className="rounded bg-white/[0.03] px-2 py-1.5">
                    <p className="truncate text-[10px] text-slate-400">{m.label}</p>
                    <p className="mt-0.5 font-semibold text-white">
                      {m.unit === 'INR' && typeof m.value === 'number'
                        ? `₹${m.value.toLocaleString('en-IN')}`
                        : String(m.value)}
                      {typeof m.delta_vs_previous === 'number' && m.delta_vs_previous !== 0 && (
                        <span
                          className={`ml-1 text-[10px] ${
                            m.delta_vs_previous > 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          ({m.delta_vs_previous > 0 ? `+${m.delta_vs_previous}` : m.delta_vs_previous})
                        </span>
                      )}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {report.observations.length > 0 && (
        <div className="space-y-1 border-t border-white/[0.07] pt-2.5 text-[11px] text-slate-300">
          {report.observations.slice(0, 4).map((obs, idx) => (
            <div key={idx} className="flex items-start gap-1.5">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>{obs}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
