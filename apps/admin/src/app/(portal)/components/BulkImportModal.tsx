'use client';

import React, { useState, useRef } from 'react';

const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
import {
  Upload, X, Download, FileText, CheckCircle2, AlertCircle,
  Loader2, ArrowRight, RefreshCw, AlertTriangle
} from 'lucide-react';
import { Button } from '@uniex/shared-ui';
import { shipmentsApi, type BulkImportSummary } from '@uniex/api-client';

interface BulkImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (summary: BulkImportSummary) => void;
}

export default function BulkImportModal({
  isOpen,
  onClose,
  onSuccess,
}: BulkImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<BulkImportSummary | null>(null);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (!file.name.toLowerCase().endsWith('.csv')) {
        setErrorMessage('Please select a valid .csv file.');
        return;
      }
      if (file.size > MAX_IMPORT_BYTES) {
        setErrorMessage('File is larger than 10 MB. Split it into smaller files.');
        return;
      }
      setSelectedFile(file);
      setErrorMessage(null);
      setResult(null);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      if (!file.name.toLowerCase().endsWith('.csv')) {
        setErrorMessage('Please drop a valid .csv file.');
        return;
      }
      if (file.size > MAX_IMPORT_BYTES) {
        setErrorMessage('File is larger than 10 MB. Split it into smaller files.');
        return;
      }
      setSelectedFile(file);
      setErrorMessage(null);
      setResult(null);
    }
  };

  const handleDownloadTemplate = async () => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    try {
      const res = await fetch(shipmentsApi.getBulkTemplateUrl(), {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error('Could not download the template. Please try again.');
      const objectUrl = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = 'uniex_bulk_shipments_template.csv';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(objectUrl);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not download the template.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setErrorMessage('Please select a CSV file to upload.');
      return;
    }
    setIsUploading(true);
    setErrorMessage(null);
    try {
      const data = await shipmentsApi.bulkImport(selectedFile);
      setResult(data);
      if (data.success_count > 0) {
        onSuccess(data);
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to import shipments.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleReset = () => {
    setSelectedFile(null);
    setResult(null);
    setErrorMessage(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
      <div className="w-full max-w-2xl bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-soft)]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[var(--brand-primary)]/10 text-[var(--brand-primary)] flex items-center justify-center">
              <Upload size={18} />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">Bulk Shipment Ingestion</h2>
              <p className="text-xs text-[var(--text-muted)]">Upload CSV manifests to create and price batches of consignments</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {/* Error Banner */}
          {errorMessage && (
            <div className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 text-xs font-medium flex items-start gap-2.5">
              <AlertCircle size={16} className="shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Download Template Banner */}
          <div className="p-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                <FileText size={14} className="text-[var(--brand-primary)]" />
                Standard Column Layout Template
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                Download the official template pre-formatted with sender, consignee, and parcel specs.
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={handleDownloadTemplate}
              className="btn-compact h-8 px-3 text-xs font-semibold gap-1.5 shrink-0"
            >
              <Download size={13} />
              <span>Download CSV Template</span>
            </Button>
          </div>

          {!result ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Dropzone */}
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all ${
                  isDragging
                    ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)]/5'
                    : selectedFile
                    ? 'border-emerald-500/50 bg-emerald-500/5'
                    : 'border-[var(--border-strong)] hover:border-[var(--brand-primary)] bg-[var(--bg-card)]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv"
                  onChange={handleFileChange}
                  className="hidden"
                />

                <div className="flex flex-col items-center justify-center space-y-2">
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                    selectedFile
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      : 'bg-[var(--bg-surface)] text-[var(--text-muted)]'
                  }`}>
                    {selectedFile ? <CheckCircle2 size={24} /> : <Upload size={24} />}
                  </div>

                  {selectedFile ? (
                    <div>
                      <div className="text-xs font-bold text-[var(--text-primary)]">{selectedFile.name}</div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                        {(selectedFile.size / 1024).toFixed(1)} KB — Ready to ingest
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div className="text-xs font-bold text-[var(--text-primary)]">
                        Click to browse or drop your CSV file here
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Supports batches up to 500 shipments per file
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
                <AlertTriangle size={13} className="text-amber-500 shrink-0" />
                <span>
                  All shipments created in this batch will be priced automatically based on your active rate cards and deduct from your monthly quota.
                </span>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--border-soft)]">
                <Button
                  type="button"
                  variant="outline"
                  onClick={onClose}
                  disabled={isUploading}
                  className="btn-compact h-9 px-4 text-xs font-semibold"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={!selectedFile || isUploading}
                  className="btn-compact h-9 px-4 text-xs font-bold gap-1.5"
                >
                  {isUploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                  <span>{isUploading ? 'Validating & Booking…' : 'Start Batch Import'}</span>
                </Button>
              </div>
            </form>
          ) : (
            /* Results Screen */
            <div className="space-y-4">
              {/* Stat Cards */}
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] text-center">
                  <div className="text-[11px] font-semibold text-[var(--text-muted)]">Total Rows</div>
                  <div className="text-lg font-bold text-[var(--text-primary)] mt-0.5">{result.total_rows}</div>
                </div>
                <div className="p-3.5 rounded-xl border border-emerald-500/20 bg-emerald-500/5 text-center">
                  <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">Booked</div>
                  <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">{result.success_count}</div>
                </div>
                <div className="p-3.5 rounded-xl border border-rose-500/20 bg-rose-500/5 text-center">
                  <div className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">Errors</div>
                  <div className="text-lg font-bold text-rose-600 dark:text-rose-400 mt-0.5">{result.error_count}</div>
                </div>
              </div>

              {/* Created Shipments Preview */}
              {result.created_shipments.length > 0 && (
                <div className="border border-[var(--border-soft)] rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-[var(--bg-surface)] border-b border-[var(--border-soft)] text-xs font-bold text-[var(--text-primary)] flex items-center justify-between">
                    <span>Successfully Booked Consignments</span>
                    <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">{result.created_shipments.length} Created</span>
                  </div>
                  <div className="max-h-48 overflow-y-auto divide-y divide-[var(--border-soft)] text-xs">
                    {result.created_shipments.map((s) => (
                      <div key={s.booking_number || s.row} className="px-4 py-2.5 flex items-center justify-between gap-4">
                        <div>
                          <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                            <span className="font-mono text-[11px] bg-[var(--bg-surface)] px-1.5 py-0.5 rounded border border-[var(--border-soft)]">
                              {s.booking_number}
                            </span>
                            <span>{s.receiver_name}</span>
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                            {s.receiver_country} • {s.actual_weight} kg • {s.courier_name || 'Pending Carrier'}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-bold text-[var(--text-primary)]">
                            ₹{Number(s.total_price || 0).toLocaleString()}
                          </div>
                          <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium capitalize">
                            {s.status}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Errors List */}
              {result.errors.length > 0 && (
                <div className="border border-rose-200 dark:border-rose-900/50 rounded-xl overflow-hidden bg-rose-50/50 dark:bg-rose-950/20">
                  <div className="px-4 py-2.5 border-b border-rose-200 dark:border-rose-900/50 text-xs font-bold text-rose-800 dark:text-rose-300">
                    Failed Rows ({result.errors.length})
                  </div>
                  <div className="max-h-40 overflow-y-auto divide-y divide-rose-200/50 dark:divide-rose-900/30 text-xs">
                    {result.errors.map((err, i) => (
                      <div key={i} className="px-4 py-2 flex items-start gap-2 text-rose-700 dark:text-rose-300">
                        <span className="font-bold shrink-0">Row {err.row}:</span>
                        <span className="flex-1">{err.error}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex items-center justify-between gap-3 pt-3 border-t border-[var(--border-soft)]">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleReset}
                  className="btn-compact h-9 px-4 text-xs font-semibold gap-1.5"
                >
                  <RefreshCw size={13} />
                  <span>Upload Another File</span>
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  onClick={onClose}
                  className="btn-compact h-9 px-4 text-xs font-bold gap-1.5"
                >
                  <CheckCircle2 size={14} />
                  <span>Done & View Consignments</span>
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
