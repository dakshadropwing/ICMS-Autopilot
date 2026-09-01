'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenant } from '@/contexts/TenantContext';
import { useRouter } from 'next/navigation';
import { paymentsApi } from '@uniex/api-client';
import { CreditCard, RefreshCw, AlertCircle, Download, Eye, CheckCircle } from 'lucide-react';

export default function FinancePage() {
  const { user, loading, isLoggedIn } = useAuth();
  const { tenant } = useTenant();
  const router = useRouter();
  const [invoices, setInvoices] = useState<any[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [stats, setStats] = useState<any>(null);

  useEffect(() => {
    if (loading || !isLoggedIn || user?.role === 'superadmin') return;
    if (!tenant) return;
    loadInvoices();
  }, [loading, isLoggedIn, user, tenant, router]);

  const loadInvoices = async () => {
    setDataLoading(true);
    try {
      const data = await paymentsApi.listInvoices();
      setInvoices(data || []);
      const statsData = await paymentsApi.getStats();
      setStats(statsData);
    } catch (err) {
      console.error('Failed to load invoices:', err);
    } finally {
      setDataLoading(false);
    }
  };

  const statusBg = (status: string) => {
    switch (status) {
      case 'paid': return 'bg-emerald-500/10 text-emerald-700';
      case 'pending': return 'bg-amber-500/10 text-amber-700';
      case 'overdue': return 'bg-rose-500/10 text-rose-700';
      default: return 'bg-gray-500/10 text-gray-700';
    }
  };

  if (loading || !isLoggedIn || user?.role === 'superadmin') {
    return <div className="flex items-center justify-center min-h-screen"><RefreshCw className="animate-spin text-accent" size={32} /></div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-foreground flex items-center gap-2">
            <CreditCard className="w-7 h-7 text-accent" />
            Finance & Invoicing
          </h1>
          <p className="text-muted-foreground text-xs mt-1">Manage invoices and payment collection</p>
        </div>
        <button onClick={loadInvoices} disabled={dataLoading} className="px-4 py-2 bg-accent/10 hover:bg-accent/20 text-accent border border-accent/30 rounded-lg text-sm font-bold transition-all disabled:opacity-50">
          <RefreshCw className="w-4 h-4 inline mr-2" />
          Refresh
        </button>
      </div>

      {stats && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="p-4 rounded-lg border border-border bg-card">
            <p className="text-xs text-muted-foreground font-bold">Total Revenue</p>
            <p className="text-2xl font-black text-foreground mt-2">₹{stats.total_revenue || 0}</p>
          </div>
          <div className="p-4 rounded-lg border border-border bg-card">
            <p className="text-xs text-muted-foreground font-bold">Paid</p>
            <p className="text-2xl font-black text-emerald-500 mt-2">₹{stats.paid_amount || 0}</p>
          </div>
          <div className="p-4 rounded-lg border border-border bg-card">
            <p className="text-xs text-muted-foreground font-bold">Pending</p>
            <p className="text-2xl font-black text-amber-500 mt-2">₹{stats.pending_amount || 0}</p>
          </div>
          <div className="p-4 rounded-lg border border-border bg-card">
            <p className="text-xs text-muted-foreground font-bold">Overdue</p>
            <p className="text-2xl font-black text-rose-500 mt-2">₹{stats.overdue_amount || 0}</p>
          </div>
        </div>
      )}

      {dataLoading ? (
        <div className="space-y-3">{[...Array(6)].map((_, i) => <div key={i} className="h-12 bg-muted/20 rounded-lg animate-pulse" />)}</div>
      ) : invoices.length === 0 ? (
        <div className="text-center py-12 p-6 rounded-lg border border-border bg-card">
          <CreditCard className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">No invoices generated</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <th className="px-6 py-3 text-left font-bold text-foreground">Invoice #</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">Date</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">Amount</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">Status</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">Due Date</th>
                <th className="px-6 py-3 text-right font-bold text-foreground">Action</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((invoice) => (
                <tr key={invoice.id} className="border-b border-border hover:bg-muted/20">
                  <td className="px-6 py-3 font-mono text-xs text-foreground">{invoice.invoice_number}</td>
                  <td className="px-6 py-3 text-muted-foreground text-xs">{new Date(invoice.created_at).toLocaleDateString()}</td>
                  <td className="px-6 py-3 text-foreground font-bold">₹{invoice.amount}</td>
                  <td className="px-6 py-3">
                    <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold ${statusBg(invoice.status)}`}>
                      {invoice.status === 'paid' && <CheckCircle className="w-3 h-3 mr-1" />}
                      {invoice.status}
                    </span>
                  </td>
                  <td className="px-6 py-3 text-muted-foreground text-xs">{new Date(invoice.due_date).toLocaleDateString()}</td>
                  <td className="px-6 py-3 text-right flex gap-2 justify-end">
                    <button className="p-2 text-accent hover:bg-accent/10 rounded"><Eye className="w-4 h-4" /></button>
                    <button className="p-2 text-accent hover:bg-accent/10 rounded"><Download className="w-4 h-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="p-4 bg-accent/5 border border-accent/20 rounded-lg flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-accent mt-0.5 flex-shrink-0" />
        <p className="text-sm text-muted-foreground">Track invoice status and follow up on pending payments. Download invoices for customer delivery.</p>
      </div>
    </div>
  );
}
