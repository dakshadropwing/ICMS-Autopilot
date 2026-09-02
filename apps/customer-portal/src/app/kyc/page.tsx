'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { FileCheck, ArrowLeft, RefreshCw, Upload, CheckCircle, Clock, AlertTriangle } from 'lucide-react';

const DOC_TYPES = ['aadhaar','pan','passport','gst_certificate','business_registration'];

export default function KYCPage() {
  const { isLoggedIn, loading, user } = useAuth();
  const router = useRouter();
  const [kycStatus, setKycStatus] = useState<any>(null);
  const [docType, setDocType] = useState('aadhaar');
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [dataLoading, setDataLoading] = useState(true);

  useEffect(() => {
    if (!loading && !isLoggedIn) { router.replace('/login'); return; }
    if (!loading && isLoggedIn) load();
  }, [loading, isLoggedIn]);

  const load = async () => {
    try {
      const { kycApi } = await import('@uniex/api-client');
      const data = await kycApi.getStatus();
      setKycStatus(data);
    } catch { } finally { setDataLoading(false); }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setSubmitting(true); setMessage('');
    try {
      const { kycApi } = await import('@uniex/api-client');
      const formData = new FormData();
      formData.append('doc_type', docType);
      formData.append('document', file);
      await kycApi.submit(formData);
      setMessage('Documents submitted successfully! We will review within 24 hours.');
      setFile(null);
      load();
    } catch (err) {
      setMessage('Submission failed. Please try again.');
    } finally { setSubmitting(false); }
  };

  const statusConfig = {
    approved:      { icon: CheckCircle, color: 'text-emerald-600', bg: 'bg-emerald-50 border-emerald-200', label: 'Verified' },
    pending:       { icon: Clock,       color: 'text-amber-600',   bg: 'bg-amber-50 border-amber-200',   label: 'Under Review' },
    rejected:      { icon: AlertTriangle, color: 'text-rose-600', bg: 'bg-rose-50 border-rose-200',     label: 'Rejected' },
    not_submitted: { icon: Upload,      color: 'text-muted-foreground', bg: 'bg-muted border-border',   label: 'Not Submitted' },
  };

  const s = kycStatus?.status || 'not_submitted';
  const cfg = statusConfig[s as keyof typeof statusConfig] || statusConfig.not_submitted;
  const StatusIcon = cfg.icon;

  if (loading) return <div className="flex items-center justify-center min-h-screen"><RefreshCw className="animate-spin text-accent" size={32} /></div>;

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-card border-b border-border px-6 py-4 flex items-center gap-4">
        <Link href="/" className="p-2 hover:bg-muted rounded-xl"><ArrowLeft className="w-5 h-5" /></Link>
        <h1 className="text-xl font-black text-foreground flex items-center gap-2"><FileCheck className="w-5 h-5 text-accent" />KYC Verification</h1>
      </header>

      <div className="max-w-xl mx-auto p-6 space-y-5">
        {dataLoading ? <div className="h-32 bg-muted/30 rounded-2xl animate-pulse" /> : (
          <div className={`p-6 rounded-2xl border ${cfg.bg} flex items-center gap-4`}>
            <StatusIcon className={`w-10 h-10 ${cfg.color} flex-shrink-0`} />
            <div>
              <p className="text-xs font-bold text-muted-foreground">KYC STATUS</p>
              <p className={`text-2xl font-black ${cfg.color}`}>{cfg.label}</p>
              {kycStatus?.remarks && <p className="text-sm text-muted-foreground mt-1">{kycStatus.remarks}</p>}
            </div>
          </div>
        )}

        {(s === 'not_submitted' || s === 'rejected') && (
          <form onSubmit={submit} className="bg-card border border-border rounded-2xl p-6 space-y-5">
            <h2 className="font-black text-foreground">Submit Documents</h2>
            {message && <p className={`text-sm font-medium p-3 rounded-xl ${message.includes('failed') ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>{message}</p>}

            <div>
              <label className="block text-sm font-bold text-foreground mb-2">Document Type</label>
              <select value={docType} onChange={e => setDocType(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-border bg-input text-foreground focus:ring-2 focus:ring-accent">
                {DOC_TYPES.map(d => <option key={d} value={d}>{d.replace(/_/g,' ').replace(/\b\w/g, c => c.toUpperCase())}</option>)}
              </select>
            </div>

            <div>
              <label className="block text-sm font-bold text-foreground mb-2">Upload Document</label>
              <label className={`flex flex-col items-center justify-center w-full h-32 border-2 border-dashed rounded-xl cursor-pointer transition-all ${file ? 'border-accent bg-accent/5' : 'border-border hover:border-accent/50'}`}>
                <Upload className={`w-8 h-8 mb-2 ${file ? 'text-accent' : 'text-muted-foreground'}`} />
                <p className="text-sm text-muted-foreground">{file ? file.name : 'Click to upload PDF, JPG, PNG'}</p>
                <input type="file" className="hidden" accept=".pdf,.jpg,.jpeg,.png" onChange={e => setFile(e.target.files?.[0] || null)} />
              </label>
            </div>

            <button type="submit" disabled={submitting || !file} className="w-full py-3 bg-accent hover:bg-accent-dark text-white font-bold rounded-xl disabled:opacity-50 flex items-center justify-center gap-2">
              <Upload className="w-4 h-4" />{submitting ? 'Submitting…' : 'Submit for Verification'}
            </button>
          </form>
        )}

        <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
          <h3 className="font-bold text-foreground">Accepted Documents</h3>
          {['Aadhaar Card (front & back)', 'PAN Card', 'Passport', 'GST Certificate', 'Business Registration'].map(d => (
            <div key={d} className="flex items-center gap-2 text-sm text-muted-foreground">
              <CheckCircle className="w-4 h-4 text-emerald-500 flex-shrink-0" />{d}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
