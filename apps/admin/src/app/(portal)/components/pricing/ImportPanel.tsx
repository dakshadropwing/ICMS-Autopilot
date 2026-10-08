'use client';

import React, { useState } from 'react';
import {
  deliveryPartnersApi, DeliveryPartner, ImportResult,
  RateCardImportPreview, RateCardFieldMapping,
} from '@/lib/api';
import { Upload, AlertTriangle, CheckCircle2, Loader2, FileSpreadsheet, Sparkles, Wand2 } from 'lucide-react';

interface ImportPanelProps {
  partner: DeliveryPartner;
  onImportComplete: () => Promise<void>;
}

const TARGET_FIELDS: { key: string; label: string; required?: boolean }[] = [
  { key: 'zone', label: 'Zone', required: true },
  { key: 'country', label: 'Country' },
  { key: 'postcode', label: 'Postcode / pattern' },
  { key: 'match_type', label: 'Match type' },
  { key: 'service', label: 'Service' },
  { key: 'weight_from', label: 'Weight from (kg)' },
  { key: 'weight_to', label: 'Weight to (kg)' },
  { key: 'rate', label: 'Rate' },
  { key: 'rate_basis', label: 'Rate basis' },
  { key: 'category', label: 'Category' },
];

function ZonePreviewTable({ rows }: { rows: any[] }) {
  if (!rows || rows.length === 0) return null;
  const conflictCount = rows.filter((r) => r.status === 'DUPLICATE_CONFLICT').length;
  const crossCountryCount = rows.filter((r) => r.status === 'CROSS_COUNTRY_SAFE').length;

  return (
    <div className="mt-4 space-y-2 border-t border-slate-200 dark:border-white/10 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-slate-900 dark:text-white text-xs">
          Country &amp; Postcode Mappings Preview ({rows.length} rows)
        </span>
        <div className="flex items-center gap-2">
          {conflictCount > 0 && (
            <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 dark:text-rose-300 text-[10px] font-black flex items-center gap-1">
              <AlertTriangle size={11} /> {conflictCount} Conflict{conflictCount > 1 ? 's' : ''} Detected
            </span>
          )}
          {crossCountryCount > 0 && (
            <span className="px-2 py-0.5 rounded-md bg-sky-100 text-sky-800 dark:text-sky-300 text-[10px] font-bold">
              {crossCountryCount} Cross-Country Safe
            </span>
          )}
        </div>
      </div>
      <div className="max-h-60 overflow-y-auto rounded-xl bg-white dark:bg-[var(--bg-card)] shadow-inner">
        <table className="w-full border-collapse text-left text-xs border-2 border-slate-300 dark:border-white/15">
          <thead className="bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 font-semibold sticky top-0 z-10 text-[11px]">
            <tr>
              <th className="p-2.5 border-2 border-slate-300 dark:border-white/15">Status</th>
              <th className="p-2.5 border-2 border-slate-300 dark:border-white/15">Country</th>
              <th className="p-2.5 border-2 border-slate-300 dark:border-white/15">Type</th>
              <th className="p-2.5 border-2 border-slate-300 dark:border-white/15">Postcode / Pattern</th>
              <th className="p-2.5 border-2 border-slate-300 dark:border-white/15">Zone</th>
              <th className="p-2.5 border-2 border-slate-300 dark:border-white/15">Details</th>
            </tr>
          </thead>
          <tbody className="text-[11px]">
            {rows.map((row, idx) => (
              <tr
                key={idx}
                className={
                  row.status === 'DUPLICATE_CONFLICT'
                    ? 'bg-rose-50 dark:bg-rose-500/10 text-rose-950 dark:text-rose-200 font-medium'
                    : row.status === 'CROSS_COUNTRY_SAFE'
                    ? 'bg-sky-50 dark:bg-sky-500/10 text-sky-950 dark:text-sky-200'
                    : 'hover:bg-slate-50/5 dark:hover:bg-white text-slate-800 dark:text-white'
                }
              >
                <td className="p-2.5 border-2 border-slate-300 dark:border-white/15">
                  {row.status === 'VALID' && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:text-emerald-300 font-bold text-[10px]">
                      Valid
                    </span>
                  )}
                  {row.status === 'CROSS_COUNTRY_SAFE' && (
                    <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 dark:text-sky-300 font-bold text-[10px]">
                      Cross-Country Safe
                    </span>
                  )}
                  {row.status === 'DUPLICATE_CONFLICT' && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 dark:text-rose-300 font-bold text-[10px] flex items-center gap-1 w-fit">
                      <AlertTriangle size={10} /> Conflict
                    </span>
                  )}
                  {row.status === 'INVALID_MISSING_COUNTRY' && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:text-amber-300 font-bold text-[10px]">
                      Missing Country
                    </span>
                  )}
                </td>
                <td className="p-2.5 font-bold border-2 border-slate-300 dark:border-white/15">{row.country}</td>
                <td className="p-2.5 text-slate-500 dark:text-slate-400 border-2 border-slate-300 dark:border-white/15">{row.match_type}</td>
                <td className="p-2.5 font-mono font-bold text-slate-900 dark:text-white border-2 border-slate-300 dark:border-white/15">{row.match_value}</td>
                <td className="p-2.5 font-black text-[var(--brand-hover)] border-2 border-slate-300 dark:border-white/15">{row.zone}</td>
                <td className="p-2.5 text-slate-500 dark:text-slate-400 border-2 border-slate-300 dark:border-white/15">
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
  const [analyzing, setAnalyzing] = useState(false);
  const [preview, setPreview] = useState<RateCardImportPreview | null>(null);
  const [activeTableIndex, setActiveTableIndex] = useState(0);
  const [mappings, setMappings] = useState<Record<number, RateCardFieldMapping>>({});
  const [committing, setCommitting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [seedingDoc, setSeedingDoc] = useState(false);
  const [seedMsg, setSeedMsg] = useState<string | null>(null);

  const resetImport = () => {
    setFile(null);
    setPreview(null);
    setMappings({});
    setActiveTableIndex(0);
    setImportResult(null);
    setError(null);
  };

  const handleFileSelected = async (selected: File) => {
    resetImport();
    setFile(selected);
    setAnalyzing(true);
    try {
      const res = await deliveryPartnersApi.previewRateCardImport(partner.code, selected);
      setPreview(res);
      const initialMappings: Record<number, RateCardFieldMapping> = {};
      res.tables.forEach((t) => {
        initialMappings[t.table_index] = { ...t.suggested_mapping };
      });
      setMappings(initialMappings);
      setActiveTableIndex(0);
    } catch (err: any) {
      setError(err?.message || 'Could not analyze this file. Check the format and try again.');
    } finally {
      setAnalyzing(false);
    }
  };

  const updateMapping = (field: string, value: string) => {
    setMappings((prev) => ({
      ...prev,
      [activeTableIndex]: {
        ...prev[activeTableIndex],
        [field]: value === '' ? null : Number(value),
      },
    }));
  };

  const handleCommit = async (dryRun: boolean) => {
    if (!preview) return;
    const table = preview.tables[activeTableIndex];
    setCommitting(true);
    setError(null);
    setImportResult(null);
    try {
      const res = await deliveryPartnersApi.commitRateCardImport(partner.code, {
        import_token: preview.import_token,
        table_index: table.table_index,
        header_row_index: table.header_row_index,
        column_mapping: mappings[activeTableIndex] || {},
        dry_run: dryRun,
      });
      setImportResult(res);
      if (!dryRun) {
        await onImportComplete();
      }
    } catch (err: any) {
      setError(err?.message || 'Rate sheet processing failed. Please verify the mapping.');
    } finally {
      setCommitting(false);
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

  const activeTable = preview?.tables[activeTableIndex];
  const activeMapping = mappings[activeTableIndex] || {};
  const headerCells = activeTable ? (activeTable.sample_rows[activeTable.header_row_index] || []) : [];
  const dataRows = activeTable ? activeTable.sample_rows.slice(activeTable.header_row_index + 1, activeTable.header_row_index + 6) : [];

  return (
    <div className="flex flex-col gap-4">
      {/* Block Header */}
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">Bulk rate sheet import</h2>
        <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-emerald-50 dark:bg-emerald-500/10 text-[var(--brand-hover)] border border-[var(--brand-hover)]">
          {partner.name}
        </span>
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Upload {partner.name}&rsquo;s Excel, CSV, PDF, or scanned image tariff card in any layout. AWS Textract
        reads every table and suggests a column mapping — confirm or adjust it, then preview or commit.
      </p>

      {error && (
        <div className="bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 p-3 rounded-xl text-xs font-semibold flex items-center gap-2">
          <AlertTriangle size={14} />
          <span>{error}</span>
          <button onClick={() => setError(null)} className="ml-auto text-current opacity-60 hover:opacity-100">×</button>
        </div>
      )}

      {seedMsg && (
        <div className="bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 p-3 rounded-xl text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 size={14} />
          <span>{seedMsg}</span>
          <button onClick={() => setSeedMsg(null)} className="ml-auto text-current opacity-60 hover:opacity-100">×</button>
        </div>
      )}

      <div className="premium-bezel p-6 flex flex-col gap-4">
        {/* Dropzone area */}
        {!preview && (
          <div
            onClick={() => !analyzing && document.getElementById('rate-card-file-input')?.click()}
            className="border-2 border-dashed border-slate-300 dark:border-white/15 hover:border-[var(--brand-hover)] rounded-2xl p-8 text-center cursor-pointer transition-colors bg-slate-50 dark:bg-white/5 hover:bg-[var(--brand-light)]/20 group"
          >
            <input
              id="rate-card-file-input"
              type="file"
              accept=".xlsx,.xls,.csv,.tsv,.pdf,.png,.jpg,.jpeg,.tif,.tiff"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files[0]) handleFileSelected(e.target.files[0]);
              }}
            />

            <div className="premium-bezel w-12 h-12 group-hover:border-[var(--brand-hover)] flex items-center justify-center mx-auto mb-3 text-slate-500 dark:text-slate-400 group-hover:text-[var(--brand-hover)]">
              {analyzing ? <Loader2 size={20} className="animate-spin" /> : <Upload size={20} />}
            </div>

            {analyzing ? (
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white flex items-center justify-center gap-2">
                  <Wand2 size={16} className="text-[var(--brand-hover)]" />
                  <span>Analyzing with AWS Textract…</span>
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">{file?.name}</p>
              </div>
            ) : (
              <div>
                <p className="text-sm font-bold text-slate-800 dark:text-white">
                  Drop a .xlsx, .csv, .pdf, or image rate card here, or <span className="text-[var(--brand-hover)] underline">browse files</span>
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                  Any layout — AWS Textract extracts the tables and auto-suggests a column mapping.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Mapping confirmation wizard */}
        {preview && activeTable && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <p className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FileSpreadsheet size={16} className="text-emerald-700 dark:text-emerald-300" />
                <span>{preview.filename}</span>
                <span className="text-xs text-slate-400 dark:text-slate-500 font-normal">
                  ({preview.tables.length} table{preview.tables.length > 1 ? 's' : ''} detected)
                </span>
              </p>
              <button
                onClick={resetImport}
                className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white underline cursor-pointer"
              >
                Upload a different file
              </button>
            </div>

            {preview.tables.length > 1 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                {preview.tables.map((t) => (
                  <button
                    key={t.table_index}
                    onClick={() => setActiveTableIndex(t.table_index)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      t.table_index === activeTableIndex
                        ? 'bg-[var(--brand-primary)] text-white'
                        : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-slate-200/10 dark:hover:bg-white'
                    }`}
                  >
                    Table {t.table_index + 1} of {preview.tables.length}
                  </button>
                ))}
              </div>
            )}

            {/* Column mapping form */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {TARGET_FIELDS.map((f) => (
                <label key={f.key} className="flex flex-col gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <span>{f.label}{f.required && <span className="text-rose-500"> *</span>}</span>
                  <select
                    value={activeMapping[f.key] ?? ''}
                    onChange={(e) => updateMapping(f.key, e.target.value)}
                    className="bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 hover:border-slate-300/20 dark:hover:border-white text-slate-900 dark:text-white font-medium text-xs px-2 py-1.5 rounded-lg focus:bg-white dark:focus:bg-white/10 focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/20 cursor-pointer"
                  >
                    <option value="">— none —</option>
                    {headerCells.map((cell, colIdx) => (
                      <option key={colIdx} value={colIdx}>
                        Col {colIdx + 1}: {cell || '(blank)'}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>

            {/* Live preview of mapped columns */}
            {dataRows.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-white/10 overflow-x-auto">
                <table className="w-full text-[11px] text-left border-collapse">
                  <thead className="bg-slate-50 dark:bg-white/5 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wide">
                    <tr>
                      {headerCells.map((cell, colIdx) => {
                        const mappedField = TARGET_FIELDS.find((f) => activeMapping[f.key] === colIdx);
                        return (
                          <th key={colIdx} className="px-2.5 py-2 border-b border-slate-200 dark:border-white/10 whitespace-nowrap">
                            <div>{cell || `Col ${colIdx + 1}`}</div>
                            {mappedField && (
                              <div className="text-[9px] font-black text-[var(--brand-hover)] normal-case">
                                → {mappedField.label}
                              </div>
                            )}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {dataRows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50/5 dark:hover:bg-white">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="px-2.5 py-1.5 border-b border-slate-100 dark:border-white/10 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {cell || '—'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Buttons */}
            <div className="flex items-center gap-2 pt-2">
              <button
                onClick={() => handleCommit(true)}
                disabled={committing || activeMapping.zone == null}
                className="premium-bezel px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100/5 dark:hover:bg-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {committing ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                <span>Preview import</span>
              </button>

              <button
                onClick={() => handleCommit(false)}
                disabled={committing || activeMapping.zone == null}
                className="px-4 py-2 text-xs font-bold text-white bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] rounded-xl shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {committing ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                <span>Commit import</span>
              </button>
            </div>
          </div>
        )}

        {!preview && (
          <div className="flex items-center justify-end">
            <button
              onClick={handleSeedFromDoc}
              disabled={seedingDoc}
              className="px-3 py-2 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800:text-white hover:bg-slate-100/5 dark:hover:bg-white rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title="Auto-seed sample rate cards for demo/testing"
            >
              {seedingDoc ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} className="text-emerald-700 dark:text-emerald-300" />}
              <span>Seed from Sample Cards</span>
            </button>
          </div>
        )}

        {/* Result summary */}
        {importResult && (
          <div className="bg-slate-50 dark:bg-white/5 rounded-2xl p-4 border border-slate-200 dark:border-white/10 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                {importResult.dry_run ? 'Dry Run Validation Results' : 'Import Complete'}
              </span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                importResult.dry_run ? 'bg-amber-100 text-amber-900 dark:text-amber-300' : 'bg-emerald-100 text-emerald-900 dark:text-emerald-300'
              }`}>
                {importResult.dry_run ? 'Dry-Run (0 DB Writes)' : 'Committed to Database'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="premium-bezel p-2.5">
                <div className="text-[10px] text-slate-400 dark:text-slate-500">Total Rows Processed</div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">{(importResult as any).total_rows_processed ?? ((importResult.zones_found ?? 0) + (importResult.slabs_found ?? 0))}</div>
              </div>
              <div className="premium-bezel p-2.5">
                <div className="text-[10px] text-slate-400 dark:text-slate-500">Zones Parsed</div>
                <div className="text-sm font-bold text-emerald-800 dark:text-emerald-300">{importResult.zones_found ?? importResult.zones_imported ?? (importResult as any).zones_parsed ?? 0}</div>
              </div>
              <div className="premium-bezel p-2.5">
                <div className="text-[10px] text-slate-400 dark:text-slate-500">Slabs Parsed</div>
                <div className="text-sm font-bold text-emerald-800 dark:text-emerald-300">{importResult.slabs_found ?? importResult.slabs_imported ?? (importResult as any).slabs_parsed ?? 0}</div>
              </div>
              <div className="premium-bezel p-2.5">
                <div className="text-[10px] text-slate-400 dark:text-slate-500">Errors</div>
                <div className="text-sm font-bold text-rose-600 dark:text-rose-400">{((importResult as any).errors || importResult.warnings || []).length}</div>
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
