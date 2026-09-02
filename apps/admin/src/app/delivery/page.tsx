'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenant } from '@/contexts/TenantContext';
import { useRouter } from 'next/navigation';
import { fieldApi, type DeliveryInfo } from '@uniex/api-client';
import { Truck, RefreshCw, AlertCircle, MapPin, Camera, CheckCircle } from 'lucide-react';

export default function DeliveryPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const { tenant } = useTenant();
  const router = useRouter();
  const [deliveries, setDeliveries] = useState<DeliveryInfo[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    if (loading || !isLoggedIn || user?.role === 'superadmin') return;
    if (!tenant) return;
    loadDeliveries();
  }, [loading, isLoggedIn, user, tenant, router]);

  const loadDeliveries = async () => {
    setDataLoading(true);
    try {
      const data = await fieldApi.runSheet({ type: 'delivery' });
      setDeliveries(data);
    } catch (err) {
      console.error('Failed to load deliveries:', err);
    } finally {
      setDataLoading(false);
    }
  };

  const recordPOD = async (shipmentId: string) => {
    setUpdatingId(shipmentId);
    try {
      await fieldApi.recordPod(shipmentId, { pod_type: 'signature' });
      loadDeliveries();
    } catch (err) {
      alert(`Error: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setUpdatingId(null);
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
            <Truck className="w-7 h-7 text-accent" />
            Delivery Operations
          </h1>
          <p className="text-muted-foreground text-xs mt-1">Track deliveries and capture proof of delivery</p>
        </div>
        <button onClick={loadDeliveries} disabled={dataLoading} className="px-4 py-2 bg-accent/10 hover:bg-accent/20 text-accent border border-accent/30 rounded-lg text-sm font-bold transition-all disabled:opacity-50">
          <RefreshCw className="w-4 h-4 inline mr-2" />
          Refresh
        </button>
      </div>

      {dataLoading ? (
        <div className="space-y-3">{[...Array(8)].map((_, i) => <div key={i} className="h-16 bg-muted/20 rounded-lg animate-pulse" />)}</div>
      ) : deliveries.length === 0 ? (
        <div className="text-center py-12 p-6 rounded-lg border border-border bg-card">
          <Truck className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">No deliveries scheduled</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <th className="px-6 py-3 text-left font-bold text-foreground">AWB</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">Recipient</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">Address</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">Phone</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">Status</th>
                <th className="px-6 py-3 text-right font-bold text-foreground">Action</th>
              </tr>
            </thead>
            <tbody>
              {deliveries.map((item) => (
                <tr key={item.shipment_id} className="border-b border-border hover:bg-muted/20">
                  <td className="px-6 py-3 font-mono text-xs text-foreground">{item.awb}</td>
                  <td className="px-6 py-3 text-foreground font-bold text-sm">{item.recipient_name}</td>
                  <td className="px-6 py-3 text-muted-foreground text-xs">{item.destination_address}</td>
                  <td className="px-6 py-3 text-foreground text-xs font-mono">{item.recipient_phone}</td>
                  <td className="px-6 py-3"><span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-cyan-500/10 text-cyan-700">{item.status || 'In Transit'}</span></td>
                  <td className="px-6 py-3 text-right">
                    <button onClick={() => recordPOD(item.shipment_id)} disabled={updatingId === item.shipment_id} className="px-3 py-1.5 rounded-lg bg-accent/10 hover:bg-accent/20 text-accent border border-accent/30 text-xs font-bold disabled:opacity-50">
                      <Camera className="w-3 h-3 inline mr-1" />
                      {updatingId === item.shipment_id ? 'Capturing...' : 'POD'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="p-4 bg-accent/5 border border-accent/20 rounded-lg flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-accent mt-0.5 flex-shrink-0" />
        <p className="text-sm text-muted-foreground">Capture proof of delivery (signature, photo, OTP) to mark shipments as delivered.</p>
      </div>
    </div>
  );
}
