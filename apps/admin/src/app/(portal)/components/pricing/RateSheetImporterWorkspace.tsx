'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  pricingConsoleApi,
  DeliveryPartner,
  RateSheetPreviewResponse,
  RateSheetCommitResult,
  RateSheetVersionItem,
} from '@/lib/api';
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Download,
  History,
  Check,
  X,
  Loader2,
} from 'lucide-react';
import { Button } from '@uniex/shared-ui';

const MAP_FIELDS: Array<{ key: string; label: string }> = [
  { key: 'carrier', label: 'Carrier' },
  { key: 'origin', label: 'Origin' },
  { key: 'destination', label: 'Destination' },
  { key: 'zone', label: 'Zone' },
  { key: 'service_type', label: 'Service Type' },
  { key: 'weight_slab', label: 'Weight Slab' },
  { key: 'weight_from', label: 'Weight From' },
  { key: 'weight_to', label: 'Weight To' },
  { key: 'base_rate', label: 'Base Rate' },
  { key: 'per_unit_rate', label: 'Per-Unit Rate' },
  { key: 'fuel_surcharge', label: 'Fuel Surcharge' },
  { key: 'additional_charges', label: 'Additional Charges' },
  { key: 'currency', label: 'Currency' },
  { key: 'effective_date', label: 'Effective Date' },
  { key: 'expiry_date', label: 'Expiry Date' },
];

export default function RateSheetImporterWorkspace({
  partners,
  defaultCarrierCode,
  onImported,
}: {
  partners: DeliveryPartner[];
  defaultCarrierCode: string;
  onImported?: () => void;
}) {
  const [carrierCode, setCarrierCode] = useState(defaultCarrierCode || partners[0]?.code || 'DHL');
  const [currency, setCurrency] = useState('INR');
  const [effectiveFrom, setEffectiveFrom] = useState('');
  const [effectiveTo, setEffectiveTo] = useState('');
  const [preview, setPreview] = useState<RateSheetPreviewResponse | null>(null);
  const [mapping, setMapping] = useState<Record<string, number | null>>({});
  const [commitResult, setCommitResult] = useState<RateSheetCommitResult | null>(null);
  const [versions, setVersions] = useState<RateSheetVersionItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadVersions = useCallback(async () => {
    try {
      const list = await pricingConsoleApi.listRateSheets();
      setVersions(list || []);
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    loadVersions();
  }, [loadVersions]);

  const handleUpload = async (file: File) => {
    setBusy(true);
    setError(null);
    setCommitResult(null);
    try {
      const res = await pricingConsoleApi.previewRateSheet(carrierCode, file);
      setPreview(res);
      setMapping(res.suggested_mapping || {});
    } catch (err: any) {
      setError(err?.message || 'Failed to parse spreadsheet.');
    } finally {
      setBusy(false);
    }
  };

  const handleCommit = async (dryRun: boolean) => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const res = await pricingConsoleApi.commitRateSheet({
        import_token: preview.import_token,
        carrier_code: carrierCode,
        column_mapping: mapping,
        currency,
        effective_from: effectiveFrom ? new Date(effectiveFrom).toISOString() : undefined,
        effective_to: effectiveTo ? new Date(effectiveTo).toISOString() : undefined,
        dry_run: dryRun,
        skip_duplicates: true,
      });
      setCommitResult(res);
      if (!dryRun) {
        await loadVersions();
        onImported?.();
      }
    } catch (err: any) {
      setError(err?.message || 'Rate sheet import validation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleVersionDecision = async (versionId: number, action: 'approve' | 'reject') => {
    try {
      await pricingConsoleApi.decideRateSheet(versionId, action);
      await loadVersions();
      onImported?.();
    } catch (err: any) {
      setError(err?.message || `Failed to ${action} rate sheet version.`);
    }
  };

  const handleDownloadErrorCsv = async (versionId: number) => {
    try {
      const csvText = await pricingConsoleApi.downloadErrorReport(versionId);
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rate-sheet-errors-${versionId}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err?.message || 'Could not download error report.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <FileSpreadsheet size={18} className="text-emerald-600" />
              <span>Spreadsheet Rate Sheet Importer & Versioning</span>
            </h2>
            <p className="text-xs text-[var(--text-subtle)]">
              Upload CSV, XLSX, or XLS rate cards, map columns, validate & block duplicates, download failed row error reports, and manage version approvals.
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
            <span className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-soft)]">.CSV</span>
            <span className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-soft)]">.XLSX</span>
            <span className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-soft)]">.XLS</span>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-200 text-xs font-semibold flex items-center gap-2">
            <AlertTriangle size={14} />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
          <label className="flex flex-col gap-1 font-semibold">
            <span>Carrier / Vendor</span>
            <select
              value={carrierCode}
              onChange={(e) => setCarrierCode(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]"
            >
              {partners.map((p) => (
                <option key={p.code} value={p.code}>{p.name} ({p.code})</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            <span>Default Currency</span>
            <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]">
              {['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD'].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            <span>Effective From</span>
            <input type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} className="px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            <span>Expiry Date</span>
            <input type="date" value={effectiveTo} onChange={(e) => setEffectiveTo(e.target.value)} className="px-3 py-2 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
          </label>
        </div>

        <label className="block border-2 border-dashed border-[var(--border-strong)] hover:border-emerald-600 rounded-xl p-6 text-center cursor-pointer bg-[var(--bg-surface)]/50">
          <input
            type="file"
            accept=".csv,.tsv,.xlsx,.xls"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && handleUpload(e.target.files[0])}
          />
          {busy ? (
            <Loader2 size={22} className="mx-auto animate-spin text-emerald-600 mb-2" />
          ) : (
            <Upload size={22} className="mx-auto text-emerald-600 mb-2" />
          )}
          <div className="text-xs font-bold text-[var(--text-primary)]">
            Click to upload CSV / XLSX / XLS rate sheet for {carrierCode}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
            Automatically detects columns, checks active overwrite protection, and stages validation.
          </div>
        </label>

        {preview && (
          <div className="space-y-4 pt-3 border-t border-[var(--border-soft)]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[var(--text-primary)]">
                Detected {preview.total_data_rows} data rows in {preview.filename}
              </span>
              {preview.has_existing_active_sheet && (
                <span className="px-2.5 py-1 rounded-md bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 font-bold">
                  Active sheet {preview.existing_active_version} exists — commit will require approval before overwrite
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-xs">
              {MAP_FIELDS.map((f) => (
                <label key={f.key} className="flex flex-col gap-1 font-semibold">
                  <span>{f.label}</span>
                  <select
                    value={mapping[f.key] ?? ''}
                    onChange={(e) =>
                      setMapping((prev) => ({
                        ...prev,
                        [f.key]: e.target.value === '' ? null : Number(e.target.value),
                      }))
                    }
                    className="px-2 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[11px]"
                  >
                    <option value="">— unmapped —</option>
                    {preview.headers.map((h, i) => (
                      <option key={i} value={i}>
                        Col {i + 1}: {h}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" className="btn-compact" disabled={busy} onClick={() => handleCommit(true)}>
                Preview & Validate
              </Button>
              <Button type="button" variant="primary" className="btn-compact" disabled={busy} onClick={() => handleCommit(false)}>
                Confirm & Save Rate Sheet
              </Button>
            </div>
          </div>
        )}

        {commitResult && (
          <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[var(--text-primary)]">
                {commitResult.dry_run
                  ? 'Dry-Run Validation Preview'
                  : `Saved Version ${commitResult.version?.version_number || ''} (${commitResult.import_status})`}
              </span>
              {commitResult.version?.has_error_report && commitResult.version?.id && (
                <Button
                  type="button"
                  variant="outline"
                  className="btn-compact"
                  onClick={() => handleDownloadErrorCsv(commitResult.version!.id)}
                >
                  <Download size={13} className="mr-1.5" />
                  Download Error CSV
                </Button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <div className="p-2.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-soft)]">
                <div className="text-[10px] text-[var(--text-muted)]">Total Rows</div>
                <div className="text-sm font-black">{commitResult.total_rows}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-soft)]">
                <div className="text-[10px] text-[var(--text-muted)]">Valid</div>
                <div className="text-sm font-black text-emerald-700">{commitResult.valid_rows}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-soft)]">
                <div className="text-[10px] text-[var(--text-muted)]">Duplicates</div>
                <div className="text-sm font-black text-amber-700">{commitResult.duplicate_rows}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-soft)]">
                <div className="text-[10px] text-[var(--text-muted)]">Invalid Rows</div>
                <div className="text-sm font-black text-rose-700">{commitResult.invalid_rows}</div>
              </div>
              <div className="p-2.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-soft)]">
                <div className="text-[10px] text-[var(--text-muted)]">Unusual Deltas</div>
                <div className="text-sm font-black text-indigo-700">{commitResult.unusual_change_rows}</div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Version History */}
      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-5 space-y-3">
        <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
          <History size={16} className="text-emerald-600" />
          <span>Rate Sheet Version History ({versions.length})</span>
        </h3>

        <div className="overflow-x-auto border border-[var(--border-soft)] rounded-xl">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-[var(--bg-surface)] text-[var(--text-muted)] uppercase text-[10px]">
              <tr>
                <th className="p-2.5">Version</th>
                <th className="p-2.5">Carrier</th>
                <th className="p-2.5">File</th>
                <th className="p-2.5">Rows (Valid / Dup / Invalid)</th>
                <th className="p-2.5">Status</th>
                <th className="p-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {versions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-5 text-center text-[var(--text-muted)]">No versioned spreadsheets imported yet.</td>
                </tr>
              ) : (
                versions.map((v) => (
                  <tr key={v.id} className="border-t border-[var(--border-soft)] hover:bg-[var(--bg-surface)]">
                    <td className="p-2.5 font-mono font-bold">{v.version_number}</td>
                    <td className="p-2.5 font-bold">{v.carrier_code}</td>
                    <td className="p-2.5">
                      <div>{v.original_filename}</div>
                      {v.approval_reason && <div className="text-[10px] text-amber-700 dark:text-amber-300">{v.approval_reason}</div>}
                    </td>
                    <td className="p-2.5">{v.valid_rows} / {v.duplicate_rows} / {v.invalid_rows}</td>
                    <td className="p-2.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        v.import_status === 'active'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                          : v.import_status === 'pending_approval'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                          : 'bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300'
                      }`}>
                        {v.import_status}
                      </span>
                    </td>
                    <td className="p-2.5 text-right space-x-1">
                      {v.has_error_report && (
                        <button
                          type="button"
                          onClick={() => handleDownloadErrorCsv(v.id)}
                          className="p-1 text-indigo-600 hover:bg-indigo-50 rounded cursor-pointer"
                          title="Download Error CSV"
                        >
                          <Download size={13} />
                        </button>
                      )}
                      {v.import_status === 'pending_approval' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleVersionDecision(v.id, 'approve')}
                            className="p-1 text-emerald-600 hover:bg-emerald-50 rounded cursor-pointer"
                            title="Approve & Activate Version"
                          >
                            <Check size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleVersionDecision(v.id, 'reject')}
                            className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                            title="Reject Version"
                          >
                            <X size={14} />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
