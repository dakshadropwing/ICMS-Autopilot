'use client';

import React, { useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import {
  kycApi, KYCDoc, KYCUpdateRequest,
} from '@/lib/api';
import {
  ShieldCheck, Upload, FileText, CheckCircle2, AlertCircle,
  Clock, ArrowLeft, Camera, Eye, X, RefreshCw, AlertTriangle,
  ExternalLink, Loader2, CheckCircle
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { errorMessage } from '@/lib/errorMessage';
import { validateKycFile } from '@/lib/kycUpload';

const KYC_DOC_TYPES = [
  { id: 'aadhaar', label: 'Aadhaar Card (Front & Back)' },
  { id: 'passport', label: 'Passport (First & Last Page)' },
  { id: 'pan', label: 'PAN Card' },
  { id: 'driving_license', label: 'Driving License' },
  { id: 'voter_id', label: 'Voter ID Card' },
  { id: 'gst_certificate', label: 'GST Certificate (B2B)' },
];

export default function KycPage() {
  const { isLoggedIn, loading: authLoading } = useAuth();
  const router = useRouter();

  const [docs, setDocs] = useState<KYCDoc[]>([]);
  const [updateRequests, setUpdateRequests] = useState<KYCUpdateRequest[]>([]);
  const [statusInfo, setStatusInfo] = useState<{ all_approved: boolean; documents: KYCDoc[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [selectedType, setSelectedType] = useState('aadhaar');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileData, setFileData] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [previewModal, setPreviewModal] = useState<{ url: string; name: string } | null>(null);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!authLoading && !isLoggedIn) {
      router.replace('/login?redirect=/dashboard/kyc');
    }
  }, [authLoading, isLoggedIn, router]);

  const loadData = useCallback(() => {
    if (!isLoggedIn) return;
    setLoading(true);
    Promise.all([
      kycApi.list(),
      kycApi.status(),
      kycApi.listUpdateRequests().catch(() => [] as KYCUpdateRequest[]),
    ])
      .then(([listData, statusData, updateReqs]) => {
        setDocs(listData);
        setStatusInfo(statusData);
        setUpdateRequests(updateReqs || []);
      })
      .catch((e: Error) => setMsg({ type: 'error', text: e.message }))
      .finally(() => setLoading(false));
  }, [isLoggedIn]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleFile = (file: File | null) => {
    if (!file) return;
    setSelectedFile(file);
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setFileData(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setMsg({ type: 'error', text: 'Please choose or capture a document to upload.' });
      return;
    }

    const fileError = validateKycFile(selectedFile);
    if (fileError) {
      setMsg({ type: 'error', text: fileError });
      return;
    }

    setUploading(true);
    setMsg(null);

    try {
      await kycApi.upload({ doc_type: selectedType, file: selectedFile });
      setMsg({ type: 'success', text: 'Document submitted successfully. Verification takes 1–2 hours.' });
      setShowUploadModal(false);
      setSelectedFile(null);
      setFileData('');
      setFileName('');
      loadData();
    } catch (err: unknown) {
      setMsg({ type: 'error', text: errorMessage(err) || 'Failed to upload document' });
    } finally {
      setUploading(false);
    }
  };

  if (authLoading || (loading && !docs.length)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-page)]">
        <div className="flex flex-col items-center gap-3">
          <Loader2 size={32} className="animate-spin text-brand" />
          <p className="text-sm text-ink-muted">Loading KYC records…</p>
        </div>
      </div>
    );
  }

  const isVerified = statusInfo?.all_approved === true;

  return (
    <div className="min-h-screen bg-[var(--bg-page)] py-8 sm:py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Navigation */}
        <div className="flex items-center justify-between">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-ink-soft hover:text-brand transition-colors"
          >
            <ArrowLeft size={16} /> Back to Dashboard
          </Link>
          <span className="text-xs text-ink-muted">Customs Compliance</span>
        </div>

        {/* Status Card */}
        <div className="bg-white rounded-2xl border border-[var(--border-default)] p-6 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                isVerified ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
              }`}>
                {isVerified ? <ShieldCheck size={26} /> : <Clock size={26} />}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-bold text-ink">KYC Document Verification</h1>
                  <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                    isVerified ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'
                  }`}>
                    {isVerified ? 'Approved & Ready' : 'Action Required'}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-ink-soft mt-1 leading-relaxed">
                  Indian Customs (CBIC) regulations mandate government photo ID verification for all outward international couriers.
                </p>
              </div>
            </div>

            <button
              onClick={() => setShowUploadModal(true)}
              className="btn-primary py-2.5 px-4 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shrink-0 min-h-11 shadow-xs"
            >
              <Upload size={15} /> Upload ID Document
            </button>
          </div>
        </div>

        {/* Message Banner */}
        {msg && (
          <div className={`p-4 rounded-xl text-xs sm:text-sm font-medium flex items-center justify-between gap-3 border ${
            msg.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
              : 'bg-red-50 text-red-900 border-red-300'
          }`}>
            <div className="flex items-center gap-2">
              {msg.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              <span>{msg.text}</span>
            </div>
            <button onClick={() => setMsg(null)} className="cursor-pointer text-gray-500 hover:text-ink">
              <X size={15} />
            </button>
          </div>
        )}

        {/* Uploaded Documents List */}
        <div className="bg-white rounded-2xl border border-[var(--border-default)] p-6 shadow-xs space-y-4">
          <h2 className="text-base font-bold text-ink flex items-center gap-2">
            <FileText size={18} className="text-brand" /> Uploaded Government Records ({docs.length})
          </h2>

          {docs.length === 0 ? (
            <div className="py-12 text-center border-2 border-dashed border-gray-200 rounded-xl space-y-3">
              <Upload size={32} className="mx-auto text-gray-400" />
              <p className="text-sm font-bold text-ink">No KYC documents uploaded yet</p>
              <p className="text-xs text-ink-muted max-w-sm mx-auto">
                Upload your Aadhaar, Passport, or PAN card using your phone camera or file gallery to clear international customs.
              </p>
              <button
                onClick={() => setShowUploadModal(true)}
                className="btn-primary py-2 px-4 text-xs font-bold inline-flex items-center gap-1.5 min-h-11 shadow-xs"
              >
                <Camera size={14} /> Scan or Upload Now
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {docs.map((doc) => {
                const typeLabel = KYC_DOC_TYPES.find(t => t.id === doc.doc_type)?.label || doc.doc_type.toUpperCase();
                const isApproved = doc.status === 'APPROVED';
                const isRejected = doc.status === 'REJECTED';

                return (
                  <div
                    key={doc.id}
                    className="p-4 rounded-xl border border-gray-100 bg-[#F9FBF9] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-white border border-gray-200 flex items-center justify-center text-brand shrink-0">
                        <FileText size={20} />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-bold text-ink">{typeLabel}</p>
                          <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                            isApproved
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              : isRejected
                              ? 'bg-red-100 text-red-800 border border-red-300'
                              : 'bg-amber-100 text-amber-900 border border-amber-300'
                          }`}>
                            {doc.status || 'PENDING VERIFICATION'}
                          </span>
                        </div>
                        <p className="text-xs text-ink-muted mt-0.5 font-medium">
                          Uploaded on {new Date(doc.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center">
                      {doc.file_url && (
                        <button
                          onClick={() => setPreviewModal({ url: doc.file_url, name: typeLabel })}
                          className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-ink flex items-center gap-1 shadow-2xs"
                        >
                          <Eye size={13} /> Review Image
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Upload Modal with Mobile Camera + File Selection */}
        <AnimatePresence>
          {showUploadModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
              <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                className="bg-white rounded-2xl w-full max-w-lg p-6 shadow-2xl border border-gray-100 space-y-4 max-h-[90vh] overflow-y-auto"
              >
                <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                  <div>
                    <h3 className="text-lg font-bold text-ink">Upload Document</h3>
                    <p className="text-xs text-ink-muted">Choose your document type and photo</p>
                  </div>
                  <button onClick={() => setShowUploadModal(false)} className="text-gray-400 hover:text-ink cursor-pointer">
                    <X size={18} />
                  </button>
                </div>

                <form onSubmit={handleUploadSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-ink uppercase tracking-wider mb-1.5">
                      Document Type *
                    </label>
                    <select
                      value={selectedType}
                      onChange={(e) => setSelectedType(e.target.value)}
                      className="w-full border-2 border-hairline rounded-xl px-3.5 py-2.5 text-sm font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-brand min-h-11"
                    >
                      {KYC_DOC_TYPES.map(t => (
                        <option key={t.id} value={t.id}>{t.label}</option>
                      ))}
                    </select>
                  </div>

                  {/* Mobile Camera or Gallery Selector */}
                  <div>
                    <label className="block text-xs font-bold text-ink uppercase tracking-wider mb-2">
                      Upload Mode
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => cameraInputRef.current?.click()}
                        className="p-3.5 rounded-xl border-2 border-dashed border-brand/40 bg-brand-light/30 hover:bg-brand-light/60 flex flex-col items-center justify-center gap-1.5 text-brand transition-colors cursor-pointer"
                      >
                        <Camera size={22} />
                        <span className="text-xs font-bold">Take Live Photo</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="p-3.5 rounded-xl border-2 border-dashed border-gray-300 bg-gray-50 hover:bg-gray-100 flex flex-col items-center justify-center gap-1.5 text-ink transition-colors cursor-pointer"
                      >
                        <Upload size={22} />
                        <span className="text-xs font-bold">Choose File</span>
                      </button>
                    </div>

                    {/* Hidden inputs */}
                    <input
                      ref={cameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => handleFile(e.target.files?.[0] || null)}
                    />
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*,.pdf"
                      className="hidden"
                      onChange={(e) => handleFile(e.target.files?.[0] || null)}
                    />
                  </div>

                  {/* Preview Selected File */}
                  {selectedFile && (
                    <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/60 space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold text-emerald-950">
                        <span className="truncate">{fileName}</span>
                        <span className="text-emerald-700">Ready</span>
                      </div>
                      {fileData && fileData.startsWith('data:image') && (
                        <div className="relative w-full h-44 rounded-lg overflow-hidden border border-emerald-200 bg-white">
                          <img src={fileData} alt="Preview" className="w-full h-full object-contain" />
                        </div>
                      )}
                    </div>
                  )}

                  <div className="pt-2 flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() => setShowUploadModal(false)}
                      className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-semibold hover:bg-gray-50 min-h-11"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={uploading || !selectedFile}
                      className="btn-primary py-2.5 px-6 text-xs sm:text-sm font-bold disabled:opacity-50 min-h-11 shadow-xs"
                    >
                      {uploading ? (
                        <>
                          <Loader2 size={16} className="animate-spin" /> Uploading…
                        </>
                      ) : (
                        'Submit for Verification'
                      )}
                    </button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Full Image Review Modal */}
        {previewModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
            <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
              <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
                <span className="font-bold text-sm text-ink">{previewModal.name}</span>
                <button onClick={() => setPreviewModal(null)} className="text-gray-400 hover:text-ink cursor-pointer">
                  <X size={18} />
                </button>
              </div>
              <div className="p-4 flex-1 overflow-auto bg-gray-100 flex items-center justify-center min-h-[300px]">
                <img src={previewModal.url} alt={previewModal.name} className="max-h-[60vh] max-w-full object-contain rounded-lg" />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
