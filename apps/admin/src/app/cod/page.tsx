'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenant } from '@/contexts/TenantContext';
import { useRouter } from 'next/navigation';
import { shipmentsApi } from '@uniex/api-client';
import { Banknote, RefreshCw, AlertCircle, CheckCircle, Clock, Eye } from 'lucide-react';

export default function CODPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const { tenant } = useTenant();
  const router = useRouter();
  const [shipments, setShipments] = useState<any[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [stats, setStats] = useState<any>(null);
  const [reconciling, setReconciling] = useState<string | null>(null);

  useEffect(() => {
    if (loading || !isLoggedIn || user?.role === 'superadmin') return;
    if (!tenant) return;
    loadCOD();
  }, [loading, isLoggedIn, user, tenant, router]);

  const loadCOD = async () => {
    setDataLoading(true);
    try {
      const data = await shipmentsApi.getCODShipments();
      setShipments(data || []);
      
      const totalCOD = data?.reduce((sum, s) => sum + (s.cod_amount || 0), 0) || 0;
      const collected = data?.filter(s => s.cod_status === 'collected').reduce((sum, s) => sum + (s.cod_amount || 0), 0) || 0;
      const pending = data?.filter(s => s.cod_status === 'pending').reduce((sum, s) => sum + (s.cod_amount || 0), 0) || 0;
      
      setStats({ total_cod: totalCOD, collected, pending, count: data?.length || 0 });
    } catch (err) {
      console.error('Failed to load COD:', err);
    } finally {
      setDataLoading(false);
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
            <Banknote className="w-7 h-7 text-accent" />
            COD Management
          </h1>
          <p className="text-muted-foreground text-xs mt-1">Track and reconcile cash-on-delivery</p>
        </div>
        <button onClick={loadCOD} disabled={dataLoading} className="px-4 py-2 bg-accent/10 hover:bg-accent/20 text-accent border border-accent/30 rounded-lg text-sm font-bold transition-all disabled:opacity-50">
          <RefreshCw className="w-4 h-4 inline mr-2" />
          Refresh
        </button>
      </div>

      {stats && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="p-4 rounded-lg border border-border bg-card">
            <p className="text-xs text-muted-foreground font-bold">Total COD</p>
            <p className="text-2xl font-black text-foreground mt-2">₹{stats.total_cod}</p>
          </div>
          <div className="p-4 rounded-lg border border-border bg-card">
            <p className="text-xs text-muted-foreground font-bold">Collected</p>
            <p className="text-2xl font-black text-emerald-500 mt-2">₹{stats.collected}</p>
          </div>
          <div className="p-4 rounded-lg border border-border bg-card">
            <p className="text-xs text-muted-foreground font-bold">Pending</p>
            <p className="text-2xl font-black text-amber-500 mt-2">₹{stats.pending}</p>
          </div>
          <div className="p-4 rounded-lg border border-border bg-card">
            <p className="text-xs text-muted-foreground font-bold">Shipments</p>
            <p className="text-2xl font-black text-foreground mt-2">{stats.count}</p>
          </div>
        </div>
      )}

      {dataLoading ? (
        <div className="space-y-3">{[...Array(6)].map((_, i) => <div key={i} className="h-12 bg-muted/20 rounded-lg animate-pulse" />)}</div>
      ) : shipments.length === 0 ? (
        <div className="text-center py-12 p-6 rounded-lg border border-border bg-card">
          <Banknote className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">No COD shipments found</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <th className="px-6 py-3 text-left font-bold text-foreground">AWB</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">Customer</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">COD Amount</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">Status</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">Delivered</th>
                <th className="px-6 py-3 text-right font-bold text-foreground">Action</th>
              </tr>
            </thead>
            <tbody>
              {shipments.map((shipment) => (
                <tr key={shipment.id} className="border-b border-border hover:bg-muted/20">
                  <td className="px-6 py-3 font-mono text-xs text-foreground">{shipment.awb}</td>
                  <td className="px-6 py-3 text-foreground font-bold text-sm">{shipment.recipient_name}</td>
                  <td className="px-6 py-3 text-foreground font-bold">₹{shipment.cod_amount}</td>
                  <td className="px-6 py-3">
                    <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold ${shipment.cod_status === 'collected' ? 'bg-emerald-500/10 text-emerald-700' : 'bg-amber-500/10 text-amber-700'}`}>
                      {shipment.cod_status === 'collected' ? <CheckCircle className="w-3 h-3 mr-1" /> : <Clock className="w-3 h-3 mr-1" />}
                      {shipment.cod_status}
                    </span>
                  </td>
                  <td className="px-6 py-3 text-muted-foreground text-xs">{shipment.delivered_at ? new Date(shipment.delivered_at).toLocaleDateString() : '—'}</td>
                  <td className="px-6 py-3 text-right">
                    <button className="p-2 text-accent hover:bg-accent/10 rounded"><Eye className="w-4 h-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="p-4 bg-accent/5 border border-accent/20 rounded-lg flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-accent mt-0.5 flex-shrink-0" />
        <p className="text-sm text-muted-foreground">Monitor COD collection status. Reconcile collected amounts against invoices for payment settlement.</p>
      </div>
    </div>
  );
}
