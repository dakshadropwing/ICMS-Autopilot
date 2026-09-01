'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenant } from '@/contexts/TenantContext';
import { useRouter } from 'next/navigation';
import { kycApi } from '@uniex/api-client';
import { ClipboardCheck, RefreshCw, AlertCircle, CheckCircle, Clock, AlertTriangle, Eye, ThumbsUp, ThumbsDown } from 'lucide-react';

export default function KYCPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const { tenant } = useTenant();
  const router = useRouter();
  const [records, setRecords] = useState<any[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all'|'pending'|'approved'|'rejected'>('all');

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn || user?.role === 'superadmin') { router.replace('/login'); return; }
    if (!tenant) return;
    loadKYC();
  }, [loading, isLoggedIn, user, tenant, router, statusFilter]);

  const loadKYC = async () => {
    setDataLoading(true);
    try {
      const data = await kycApi.adminAll({
        status: statusFilter !== 'all' ? statusFilter : undefined,
      });
      setRecords(data || []);
    } catch (err) {
      console.error('Failed to load KYC:', err);
    } finally {
      setDataLoading(false);
    }
  };

  const reviewKYC = async (id: string, decision: 'approved' | 'rejected', remarks?: string) => {
    setReviewingId(id);
    try {
      await kycApi.adminReview(id, { decision, remarks });
      loadKYC();
    } catch (err) {
      alert(`Error: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setReviewingId(null);
    }
  };

  const statusBg = (s: string) => {
    switch (s) {
      case 'approved': return 'bg-emerald-500/10 text-emerald-700';
      case 'pending':  return 'bg-amber-500/10 text-amber-700';
      case 'rejected': return 'bg-rose-500/10 text-rose-700';
      default:         return 'bg-gray-500/10 text-gray-700';
    }
  };

  const counts = {
    pending:  records.filter(r => r.status === 'pending').length,
    approved: records.filter(r => r.status === 'approved').length,
    rejected: records.filter(r => r.status === 'rejected').length,
  };

  if (loading || !isLoggedIn || user?.role === 'superadmin') {
    return <div className="flex items-center justify-center min-h-screen"><RefreshCw className="animate-spin text-accent" size={32} /></div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-foreground flex items-center gap-2">
            <ClipboardCheck className="w-7 h-7 text-accent" />
            KYC Review
          </h1>
          <p className="text-muted-foreground text-xs mt-1">Review and approve customer KYC submissions</p>
        </div>
        <button onClick={loadKYC} disabled={dataLoading} className="px-4 py-2 bg-accent/10 hover:bg-accent/20 text-accent border border-accent/30 rounded-lg text-sm font-bold transition-all disabled:opacity-50">
          <RefreshCw className="w-4 h-4 inline mr-2" />Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-lg border border-border bg-card">
          <p className="text-xs text-muted-foreground font-bold">Pending Review</p>
          <p className="text-2xl font-black text-amber-500 mt-2">{counts.pending}</p>
        </div>
        <div className="p-4 rounded-lg border border-border bg-card">
          <p className="text-xs text-muted-foreground font-bold">Approved</p>
          <p className="text-2xl font-black text-emerald-500 mt-2">{counts.approved}</p>
        </div>
        <div className="p-4 rounded-lg border border-border bg-card">
          <p className="text-xs text-muted-foreground font-bold">Rejected</p>
          <p className="text-2xl font-black text-rose-500 mt-2">{counts.rejected}</p>
        </div>
      </div>

      <div className="flex gap-2 flex-wrap">
        {(['all','pending','approved','rejected'] as const).map(s => (
          <button key={s} onClick={() => setStatusFilter(s)}
            className={`px-4 py-2.5 rounded-lg text-sm font-bold transition-all ${statusFilter === s ? 'bg-accent text-white' : 'bg-muted/30 text-muted-foreground hover:text-foreground border border-border'}`}>
            {s === 'all' ? 'All' : s.charAt(0).toUpperCase() + s.slice(1)}
          </button>
        ))}
      </div>

      {dataLoading ? (
        <div className="space-y-3">{[...Array(6)].map((_, i) => <div key={i} className="h-20 bg-muted/20 rounded-lg animate-pulse" />)}</div>
      ) : records.length === 0 ? (
        <div className="text-center py-12 p-6 rounded-lg border border-border bg-card">
          <ClipboardCheck className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">No KYC submissions found</p>
        </div>
      ) : (
        <div className="space-y-3">
          {records.map((rec) => (
            <div key={rec.id} className="p-5 rounded-lg border border-border bg-card hover:border-accent/30 transition-all">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <p className="font-bold text-foreground">{rec.customer_name || 'Customer'}</p>
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${statusBg(rec.status)}`}>
                      {rec.status === 'approved' && <CheckCircle className="w-3 h-3" />}
                      {rec.status === 'pending'  && <Clock className="w-3 h-3" />}
                      {rec.status === 'rejected' && <AlertTriangle className="w-3 h-3" />}
                      {rec.status}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{rec.customer_email}</p>
                  <div className="flex gap-4 mt-2 text-xs text-muted-foreground">
                    <span>Type: <strong className="text-foreground">{rec.doc_type || 'ID'}</strong></span>
                    <span>Submitted: <strong className="text-foreground">{rec.created_at ? new Date(rec.created_at).toLocaleDateString() : '—'}</strong></span>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button className="p-2 rounded-lg border border-border hover:bg-muted/30 text-muted-foreground hover:text-foreground transition-colors">
                    <Eye className="w-4 h-4" />
                  </button>
                  {rec.status === 'pending' && (
                    <>
                      <button onClick={() => reviewKYC(rec.id, 'approved')} disabled={reviewingId === rec.id}
                        className="px-4 py-2 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 border border-emerald-500/30 text-xs font-bold disabled:opacity-50 flex items-center gap-1">
                        <ThumbsUp className="w-3 h-3" />{reviewingId === rec.id ? '…' : 'Approve'}
                      </button>
                      <button onClick={() => reviewKYC(rec.id, 'rejected', 'Documents unclear')} disabled={reviewingId === rec.id}
                        className="px-4 py-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 border border-rose-500/30 text-xs font-bold disabled:opacity-50 flex items-center gap-1">
                        <ThumbsDown className="w-3 h-3" />Reject
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="p-4 bg-accent/5 border border-accent/20 rounded-lg flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-accent mt-0.5 flex-shrink-0" />
        <p className="text-sm text-muted-foreground">KYC approval unlocks premium features. Review submitted documents carefully before approving.</p>
      </div>
    </div>
  );
}
