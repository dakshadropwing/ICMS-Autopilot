'use client';

import React, { useState } from 'react';
import {
  deliveryPartnersApi, DeliveryPartner, ImportResult,
  RateCardImportPreview, RateCardFieldMapping,
} from '@/lib/api';
import { Upload, AlertTriangle, CheckCircle2, Loader2, FileSpreadsheet, Wand2 } from 'lucide-react';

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
    <div className="crm-smooth mt-4 space-y-2 border-t border-[var(--border-soft)] pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-[var(--text-primary)] text-xs">
          Country &amp; Postcode Mappings Preview ({rows.length} rows)
        </span>
        <div className="flex items-center gap-2">
          {conflictCount > 0 && (
            <span className="px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-500/15 text-rose-800 text-[10px] font-black flex items-center gap-1">
              <AlertTriangle size={11} /> {conflictCount} Conflict{conflictCount > 1 ? 's' : ''} Detected
            </span>
          )}
          {crossCountryCount > 0 && (
            <span className="px-2 py-0.5 rounded-md bg-sky-100 dark:bg-sky-500/15 text-sky-800 text-[10px] font-bold">
              {crossCountryCount} Cross-Country Safe
            </span>
          )}
        </div>
      </div>
      <div className="max-h-60 overflow-y-auto rounded-xl bg-[var(--bg-card)] shadow-inner">
        <table className="w-full border-collapse text-left text-xs border-2 border-[var(--border-strong)]">
          <thead className="bg-[var(--bg-surface-hover)]/90 text-[var(--text-secondary)] font-semibold sticky top-0 z-10 text-[11px]">
            <tr>
              <th className="p-2.5 border-2 border-[var(--border-strong)]">Status</th>
              <th className="p-2.5 border-2 border-[var(--border-strong)]">Country</th>
              <th className="p-2.5 border-2 border-[var(--border-strong)]">Type</th>
              <th className="p-2.5 border-2 border-[var(--border-strong)]">Postcode / Pattern</th>
              <th className="p-2.5 border-2 border-[var(--border-strong)]">Zone</th>
              <th className="p-2.5 border-2 border-[var(--border-strong)]">Details</th>
            </tr>
          </thead>
          <tbody className="text-[11px]">
            {rows.map((row, idx) => (
              <tr
                key={idx}
                className={
                  row.status === 'DUPLICATE_CONFLICT'
                    ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-950 font-medium'
                    : row.status === 'CROSS_COUNTRY_SAFE'
                    ? 'bg-sky-50 dark:bg-sky-500/15 text-sky-950'
                    : 'hover:bg-[var(--bg-surface)] text-[var(--text-primary)]'
                }
              >
                <td className="p-2.5 border-2 border-[var(--border-strong)]">
                  {row.status === 'VALID' && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 font-bold text-[10px]">
                      Valid
                    </span>
                  )}
                  {row.status === 'CROSS_COUNTRY_SAFE' && (
                    <span className="px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-500/15 text-sky-800 font-bold text-[10px]">
                      Cross-Country Safe
                    </span>
                  )}
                  {row.status === 'DUPLICATE_CONFLICT' && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-500/15 text-rose-800 font-bold text-[10px] flex items-center gap-1 w-fit">
                      <AlertTriangle size={10} /> Conflict
                    </span>
                  )}
                  {row.status === 'INVALID_MISSING_COUNTRY' && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/15 text-amber-800 font-bold text-[10px]">
                      Missing Country
                    </span>
                  )}
                </td>
                <td className="p-2.5 font-bold border-2 border-[var(--border-strong)]">{row.country}</td>
                <td className="p-2.5 text-[var(--text-muted)] border-2 border-[var(--border-strong)]">{row.match_type}</td>
                <td className="p-2.5 font-mono font-bold text-[var(--text-primary)] border-2 border-[var(--border-strong)]">{row.match_value}</td>
                <td className="p-2.5 font-black text-[var(--brand-hover)] border-2 border-[var(--border-strong)]">{row.zone}</td>
                <td className="p-2.5 text-[var(--text-muted)] border-2 border-[var(--border-strong)]">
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-emerald-50 text-[var(--brand-primary)] dark:bg-emerald-500/15 dark:text-emerald-300">
              <FileSpreadsheet size={16} />
            </span>
            <h2 className="text-base font-bold text-[var(--text-primary)]">AI Universal Rate Sheet Importer</h2>
            <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-emerald-50 dark:bg-emerald-500/15 text-[var(--brand-hover)] border border-[var(--brand-hover)]/30">
              {partner.name}
            </span>
          </div>
          <p className="text-xs text-[var(--text-subtle)] mt-1">
            Upload {partner.name}&rsquo;s Excel, CSV, PDF, or scanned rate card. AWS Textract recognizes tables and maps columns automatically.
          </p>
        </div>

        {/* Format Badges */}
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-muted)] flex-wrap">
          <span className="px-2 py-0.5 rounded-md bg-[var(--bg-surface-hover)] dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10">.xlsx / .csv</span>
          <span className="px-2 py-0.5 rounded-md bg-[var(--bg-surface-hover)] dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10">PDF Tables</span>
          <span className="px-2 py-0.5 rounded-md bg-[var(--bg-surface-hover)] dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10">Scanned JPG/PNG</span>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 dark:bg-rose-500/15 border border-rose-200 text-rose-800 p-3 rounded-xl text-xs font-semibold flex items-center gap-2">
          <AlertTriangle size={14} />
          <span>{error}</span>
          <button onClick={() => setError(null)} className="ml-auto text-current opacity-60 hover:opacity-100">×</button>
        </div>
      )}

      {seedMsg && (
        <div className="bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 text-emerald-800 p-3 rounded-xl text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 size={14} />
          <span>{seedMsg}</span>
          <button onClick={() => setSeedMsg(null)} className="ml-auto text-current opacity-60 hover:opacity-100">×</button>
        </div>
      )}

      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-6 flex flex-col gap-4 shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
        {/* Dropzone area */}
        {!preview && (
          <div
            onClick={() => !analyzing && document.getElementById('rate-card-file-input')?.click()}
            className="border-2 border-dashed border-[var(--border-strong)] dark:border-white/20 hover:border-[var(--brand-primary)] rounded-2xl p-8 sm:p-10 text-center cursor-pointer transition-all bg-[var(--bg-surface)]/50 dark:bg-[var(--bg-card)]/5 hover:bg-emerald-50/20 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/5 group"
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

            <div className="size-12 rounded-2xl bg-[var(--bg-card)] dark:bg-slate-800 border border-[var(--border-soft)] dark:border-white/10 group-hover:border-[var(--brand-primary)] flex items-center justify-center mx-auto mb-3 text-[var(--text-muted)] group-hover:text-[var(--brand-primary)] shadow-2xs transition-all">
              {analyzing ? <Loader2 size={22} className="animate-spin text-[var(--brand-primary)]" /> : <Upload size={22} />}
            </div>

            {analyzing ? (
              <div>
                <p className="text-sm font-bold text-[var(--text-primary)] dark:text-white flex items-center justify-center gap-2">
                  <Wand2 size={16} className="text-[var(--brand-primary)] animate-pulse" />
                  <span>Analyzing Rate Card with AWS Textract OCR…</span>
                </p>
                <p className="text-xs text-[var(--text-muted)] mt-1">{file?.name}</p>
              </div>
            ) : (
              <div>
                <p className="text-sm font-bold text-[var(--text-primary)] dark:text-slate-200">
                  Drop a tariff spreadsheet, PDF or rate sheet image here, or <span className="text-[var(--brand-hover)] dark:text-emerald-300 underline font-extrabold">browse files</span>
                </p>
                <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-muted)] mt-1 max-w-md mx-auto">
                  Automatic header detection, zone recognition, and weight slab mapping powered by machine learning.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Mapping confirmation wizard */}
        {preview && activeTable && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <p className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <FileSpreadsheet size={16} className="text-emerald-700" />
                <span>{preview.filename}</span>
                <span className="text-xs text-[var(--text-muted)] font-normal">
                  ({preview.tables.length} table{preview.tables.length > 1 ? 's' : ''} detected)
                </span>
              </p>
              <button
                onClick={resetImport}
                className="text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] underline cursor-pointer"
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
                        : 'bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] hover:bg-slate-200 dark:bg-white/10'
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
                <label key={f.key} className="flex flex-col gap-1 text-xs font-semibold text-[var(--text-secondary)]">
                  <span>{f.label}{f.required && <span className="text-rose-500"> *</span>}</span>
                  <select
                    value={activeMapping[f.key] ?? ''}
                    onChange={(e) => updateMapping(f.key, e.target.value)}
                    className="bg-[var(--bg-surface)] border border-[var(--border-soft)] hover:border-[var(--border-strong)] text-[var(--text-primary)] font-medium text-xs px-2 py-1.5 rounded-lg focus:bg-[var(--bg-card)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/20 cursor-pointer"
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
              <div className="rounded-xl border border-[var(--border-soft)] overflow-x-auto">
                <table className="w-full text-[11px] text-left border-collapse">
                  <thead className="bg-[var(--bg-surface)] text-[var(--text-muted)] font-bold uppercase tracking-wide">
                    <tr>
                      {headerCells.map((cell, colIdx) => {
                        const mappedField = TARGET_FIELDS.find((f) => activeMapping[f.key] === colIdx);
                        return (
                          <th key={colIdx} className="px-2.5 py-2 border-b border-[var(--border-soft)] whitespace-nowrap">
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
                      <tr key={rIdx} className="hover:bg-[var(--bg-surface)]">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="px-2.5 py-1.5 border-b border-slate-100 dark:border-white/10 text-[var(--text-secondary)] whitespace-nowrap">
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
                disabled={committing || (activeMapping.zone == null && activeMapping.country == null)}
                className="premium-bezel px-4 py-2 text-xs font-bold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {committing ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                <span>Preview import</span>
              </button>

              <button
                onClick={() => handleCommit(false)}
                disabled={committing || (activeMapping.zone == null && activeMapping.country == null)}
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
              className="px-3 py-2 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title="Auto-seed sample rate cards for demo/testing"
            >
              {seedingDoc ? <Loader2 size={12} className="animate-spin" /> : <FileSpreadsheet size={12} className="text-emerald-700" />}
              <span>Seed from Sample Cards</span>
            </button>
          </div>
        )}

        {/* Result summary */}
        {importResult && (
          <div className="bg-[var(--bg-surface)] rounded-2xl p-4 border border-[var(--border-soft)] flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[var(--text-primary)]">
                {importResult.dry_run ? 'Dry Run Validation Results' : 'Import Complete'}
              </span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                importResult.dry_run ? 'bg-amber-100 dark:bg-amber-500/15 text-amber-900' : 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-900'
              }`}>
                {importResult.dry_run ? 'Dry-Run (0 DB Writes)' : 'Committed to Database'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="premium-bezel p-2.5">
                <div className="text-[10px] text-[var(--text-muted)]">Total Rows Processed</div>
                <div className="text-sm font-bold text-[var(--text-primary)]">{(importResult as any).total_rows_processed ?? ((importResult.zones_found ?? 0) + (importResult.slabs_found ?? 0))}</div>
              </div>
              <div className="premium-bezel p-2.5">
                <div className="text-[10px] text-[var(--text-muted)]">Zones Parsed</div>
                <div className="text-sm font-bold text-emerald-800">{importResult.zones_found ?? importResult.zones_imported ?? (importResult as any).zones_parsed ?? 0}</div>
              </div>
              <div className="premium-bezel p-2.5">
                <div className="text-[10px] text-[var(--text-muted)]">Slabs Parsed</div>
                <div className="text-sm font-bold text-emerald-800">{importResult.slabs_found ?? importResult.slabs_imported ?? (importResult as any).slabs_parsed ?? 0}</div>
              </div>
              <div className="premium-bezel p-2.5">
                <div className="text-[10px] text-[var(--text-muted)]">Errors</div>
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
