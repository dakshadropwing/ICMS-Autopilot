'use client';

import React, { useState } from 'react';
import { deliveryPartnersApi, DeliveryPartner, ImportResult } from '@/lib/api';
import { Upload, AlertTriangle, CheckCircle2, Loader2, FileSpreadsheet, Sparkles, RefreshCw } from 'lucide-react';

interface ImportPanelProps {
  partner: DeliveryPartner;
  onImportComplete: () => Promise<void>;
}

function ZonePreviewTable({ rows }: { rows: any[] }) {
  if (!rows || rows.length === 0) return null;
  const conflictCount = rows.filter((r) => r.status === 'DUPLICATE_CONFLICT').length;
  const crossCountryCount = rows.filter((r) => r.status === 'CROSS_COUNTRY_SAFE').length;

  return (
    <div className="mt-4 space-y-2 border-t border-slate-200 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-slate-900 text-xs">
          Country &amp; Postcode Mappings Preview ({rows.length} rows)
        </span>
        <div className="flex items-center gap-2">
          {conflictCount > 0 && (
            <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 text-[10px] font-black flex items-center gap-1">
              <AlertTriangle size={11} /> {conflictCount} Conflict{conflictCount > 1 ? 's' : ''} Detected
            </span>
          )}
          {crossCountryCount > 0 && (
            <span className="px-2 py-0.5 rounded-md bg-sky-100 text-sky-800 text-[10px] font-bold">
              {crossCountryCount} Cross-Country Safe
            </span>
          )}
        </div>
      </div>
      <div className="max-h-60 overflow-y-auto rounded-xl bg-white shadow-inner">
        <table className="w-full border-collapse text-left text-xs border-2 border-slate-300">
          <thead className="bg-slate-100/90 text-slate-700 font-semibold sticky top-0 z-10 text-[11px]">
            <tr>
              <th className="p-2.5 border-2 border-slate-300">Status</th>
              <th className="p-2.5 border-2 border-slate-300">Country</th>
              <th className="p-2.5 border-2 border-slate-300">Type</th>
              <th className="p-2.5 border-2 border-slate-300">Postcode / Pattern</th>
              <th className="p-2.5 border-2 border-slate-300">Zone</th>
              <th className="p-2.5 border-2 border-slate-300">Details</th>
            </tr>
          </thead>
          <tbody className="text-[11px]">
            {rows.map((row, idx) => (
              <tr
                key={idx}
                className={
                  row.status === 'DUPLICATE_CONFLICT'
                    ? 'bg-rose-50 text-rose-950 font-medium'
                    : row.status === 'CROSS_COUNTRY_SAFE'
                    ? 'bg-sky-50 text-sky-950'
                    : 'hover:bg-slate-50 text-slate-800'
                }
              >
                <td className="p-2.5 border-2 border-slate-300">
                  {row.status === 'VALID' && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                      Valid
                    </span>
                  )}
                  {row.status === 'CROSS_COUNTRY_SAFE' && (
                    <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 font-bold text-[10px]">
                      Cross-Country Safe
                    </span>
                  )}
                  {row.status === 'DUPLICATE_CONFLICT' && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold text-[10px] flex items-center gap-1 w-fit">
                      <AlertTriangle size={10} /> Conflict
                    </span>
                  )}
                  {row.status === 'INVALID_MISSING_COUNTRY' && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[10px]">
                      Missing Country
                    </span>
                  )}
                </td>
                <td className="p-2.5 font-bold border-2 border-slate-300">{row.country}</td>
                <td className="p-2.5 text-slate-500 border-2 border-slate-300">{row.match_type}</td>
                <td className="p-2.5 font-mono font-bold text-slate-900 border-2 border-slate-300">{row.match_value}</td>
                <td className="p-2.5 font-black text-[var(--brand-dark,#1A4A22)] border-2 border-slate-300">{row.zone}</td>
                <td className="p-2.5 text-slate-500 border-2 border-slate-300">
                  {row.conflict_detail || (row.status === 'CROSS_COUNTRY_SAFE' ? 'Resolves independently' : '—')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function ImportPanel({ partner, onImportComplete }: ImportPanelProps) {
  const [file, setFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [seedingDoc, setSeedingDoc] = useState(false);
  const [seedMsg, setSeedMsg] = useState<string | null>(null);

  const handleUpload = async (dryRun: boolean) => {
    if (!file) {
      setError('Please select an Excel (.xlsx, .xls), CSV, or PDF file first.');
      return;
    }

    setImporting(true);
    setError(null);
    setImportResult(null);

    try {
      const res = await deliveryPartnersApi.importRateCard(partner.code, file, dryRun);
      setImportResult(res);
      if (!dryRun) {
        setFile(null);
        await onImportComplete();
      }
    } catch (err: any) {
      setError(err?.message || 'Rate sheet processing failed. Please verify format.');
    } finally {
      setImporting(false);
    }
  };

  const handleSeedFromDoc = async () => {
    setSeedingDoc(true);
    setSeedMsg(null);
    try {
      const res = await deliveryPartnersApi.seedFromDoc();
      setSeedMsg(`Seeded rate cards for ${(res as any).seeded_partners?.join(', ') || 'partners'}.`);
      await onImportComplete();
    } catch (err: any) {
      setSeedMsg(`Seed failed: ${err?.message || 'Server error'}`);
    } finally {
      setSeedingDoc(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Block Header */}
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-extrabold text-slate-900">Bulk rate sheet import</h2>
        <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-emerald-50 text-[var(--brand-dark,#1A4A22)] border border-[var(--brand-tint-border,#C6E6C9)]">
          {partner.name}
        </span>
      </div>
      <p className="text-xs text-slate-500">
        Upload {partner.name}&rsquo;s Excel, CSV, or PDF tariff card. Run a dry-run preview first to validate zones and slabs — nothing writes to the database until you commit.
      </p>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 p-3 rounded-xl text-xs font-semibold flex items-center gap-2">
          <AlertTriangle size={14} />
          <span>{error}</span>
          <button onClick={() => setError(null)} className="ml-auto text-current opacity-60 hover:opacity-100">×</button>
        </div>
      )}

      {seedMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-3 rounded-xl text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 size={14} />
          <span>{seedMsg}</span>
          <button onClick={() => setSeedMsg(null)} className="ml-auto text-current opacity-60 hover:opacity-100">×</button>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        {/* Dropzone area */}
        <div
          onClick={() => document.getElementById('rate-card-file-input')?.click()}
          className="border-2 border-dashed border-slate-300 hover:border-[var(--brand-dark,#1A4A22)] rounded-2xl p-8 text-center cursor-pointer transition-colors bg-slate-50/50 hover:bg-[var(--brand-light,#EAF5EB)]/20 group"
        >
          <input
            id="rate-card-file-input"
            type="file"
            accept=".xlsx,.xls,.csv,.pdf"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files[0]) {
                setFile(e.target.files[0]);
                setError(null);
                setImportResult(null);
              }
            }}
          />

          <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 group-hover:border-[var(--brand-tint-border,#C6E6C9)] flex items-center justify-center mx-auto mb-3 shadow-sm text-slate-500 group-hover:text-[var(--brand-dark,#1A4A22)]">
            <Upload size={20} />
          </div>

          {file ? (
            <div>
              <p className="text-sm font-bold text-slate-900 flex items-center justify-center gap-2">
                <FileSpreadsheet size={16} className="text-emerald-700" />
                <span>{file.name}</span>
                <span className="text-xs text-slate-400 font-normal">({(file.size / 1024).toFixed(1)} KB)</span>
              </p>
              <p className="text-xs text-emerald-700 font-semibold mt-1">Ready to process. Choose dry-run or commit below.</p>
            </div>
          ) : (
            <div>
              <p className="text-sm font-bold text-slate-800">
                Drop a .xlsx, .csv, or .pdf rate card here, or <span className="text-[var(--brand-dark,#1A4A22)] underline">browse files</span>
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Standard format: columns for Zone, Weight From/To, Rate, Rate Basis, Category.
              </p>
            </div>
          )}
        </div>

        {/* Buttons */}
        <div className="flex items-center justify-between gap-3 pt-2 flex-wrap">
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleUpload(true)}
              disabled={importing || !file}
              className="px-4 py-2 text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {importing ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
              <span>Dry-run preview</span>
            </button>

            <button
              onClick={() => handleUpload(false)}
              disabled={importing || !file}
              className="px-4 py-2 text-xs font-bold text-white bg-[var(--brand-primary,#2C6E35)] hover:bg-[var(--brand-dark,#1A4A22)] rounded-xl shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {importing ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
              <span>Import &amp; commit to database</span>
            </button>
          </div>

          <button
            onClick={handleSeedFromDoc}
            disabled={seedingDoc}
            className="px-3 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Auto-seed sample rate cards for demo/testing"
          >
            {seedingDoc ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} className="text-emerald-700" />}
            <span>Seed from Sample Cards</span>
          </button>
        </div>

        {/* Result summary */}
        {importResult && (
          <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">
                {importResult.dry_run ? 'Dry Run Validation Results' : 'Import Complete'}
              </span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                importResult.dry_run ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-900'
              }`}>
                {importResult.dry_run ? 'Dry-Run (0 DB Writes)' : 'Committed to Database'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="bg-white p-2.5 rounded-xl border border-slate-100">
                <div className="text-[10px] text-slate-400">Total Rows Processed</div>
                <div className="text-sm font-bold text-slate-900">{(importResult as any).total_rows_processed ?? ((importResult.zones_found ?? 0) + (importResult.slabs_found ?? 0))}</div>
              </div>
              <div className="bg-white p-2.5 rounded-xl border border-slate-100">
                <div className="text-[10px] text-slate-400">Zones Parsed</div>
                <div className="text-sm font-bold text-emerald-800">{importResult.zones_found ?? importResult.zones_imported ?? (importResult as any).zones_parsed ?? 0}</div>
              </div>
              <div className="bg-white p-2.5 rounded-xl border border-slate-100">
                <div className="text-[10px] text-slate-400">Slabs Parsed</div>
                <div className="text-sm font-bold text-emerald-800">{importResult.slabs_found ?? importResult.slabs_imported ?? (importResult as any).slabs_parsed ?? 0}</div>
              </div>
              <div className="bg-white p-2.5 rounded-xl border border-slate-100">
                <div className="text-[10px] text-slate-400">Errors</div>
                <div className="text-sm font-bold text-rose-600">{((importResult as any).errors || importResult.warnings || []).length}</div>
              </div>
            </div>

            {/* Render Preview Table if available */}
            {importResult.preview_rows && importResult.preview_rows.length > 0 && (
              <ZonePreviewTable rows={importResult.preview_rows} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
