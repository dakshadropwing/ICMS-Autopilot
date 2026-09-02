'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenant } from '@/contexts/TenantContext';
import { useRouter } from 'next/navigation';
import { fieldApi, type RunSheetJob } from '@uniex/api-client';
import {
  Truck, RefreshCw, AlertCircle, MapPin, CheckCircle
} from 'lucide-react';

export default function PickupPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const { tenant } = useTenant();
  const router = useRouter();
  const [runSheet, setRunSheet] = useState<RunSheetJob[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [summary, setSummary] = useState<any>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn || user?.role === 'superadmin') {
      router.replace('/login');
      return;
    }
    if (!tenant) return;

    loadRunSheet();
  }, [loading, isLoggedIn, user, tenant, router]);

  const loadRunSheet = async () => {
    setDataLoading(true);
    try {
      const [sheet, summaryData] = await Promise.all([
        fieldApi.runSheet(),
        fieldApi.summary(),
      ]);
      setRunSheet(sheet.pickups);
      setSummary(summaryData);
    } catch (err) {
      console.error('Failed to load run sheet:', err);
    } finally {
      setDataLoading(false);
    }
  };

  const updatePickupStatus = async (shipmentId: string, newStatus: string) => {
    setUpdatingId(shipmentId);
    try {
      await fieldApi.setStatus(shipmentId, { status: newStatus });
      loadRunSheet();
    } catch (err) {
      console.error('Failed to update status:', err);
      alert(`Error: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setUpdatingId(null);
    }
  };

  const statusColor = (status: string) => {
    switch (status) {
      case 'pending':
        return 'bg-amber-500/10 text-amber-700';
      case 'picked_up':
        return 'bg-emerald-500/10 text-emerald-700';
      case 'failed':
        return 'bg-rose-500/10 text-rose-700';
      default:
        return 'bg-gray-500/10 text-gray-700';
    }
  };

  if (loading || !isLoggedIn || user?.role === 'superadmin') {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <RefreshCw className="animate-spin text-accent" size={32} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-foreground flex items-center gap-2">
            <Truck className="w-7 h-7 text-accent" />
            Pickup Operations
          </h1>
          <p className="text-muted-foreground text-xs mt-1">Manage pickup run sheet and assignments</p>
        </div>
        <button
          onClick={loadRunSheet}
          disabled={dataLoading}
          className="px-4 py-2 bg-accent/10 hover:bg-accent/20 text-accent border border-accent/30 rounded-lg text-sm font-bold transition-all disabled:opacity-50"
        >
          <RefreshCw className="w-4 h-4 inline mr-2" />
          Refresh
        </button>
      </div>

      {summary && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="p-4 rounded-lg border border-border bg-card">
            <p className="text-xs text-muted-foreground font-bold">Total Pickups</p>
            <p className="text-2xl font-black text-foreground mt-2">{summary.total_pickups || 0}</p>
          </div>
          <div className="p-4 rounded-lg border border-border bg-card">
            <p className="text-xs text-muted-foreground font-bold">Pending</p>
            <p className="text-2xl font-black text-amber-500 mt-2">{summary.pending_pickups || 0}</p>
          </div>
          <div className="p-4 rounded-lg border border-border bg-card">
            <p className="text-xs text-muted-foreground font-bold">Picked Up</p>
            <p className="text-2xl font-black text-emerald-500 mt-2">{summary.completed_pickups || 0}</p>
          </div>
          <div className="p-4 rounded-lg border border-border bg-card">
            <p className="text-xs text-muted-foreground font-bold">Failed</p>
            <p className="text-2xl font-black text-rose-500 mt-2">{summary.failed_pickups || 0}</p>
          </div>
        </div>
      )}

      {dataLoading ? (
        <div className="space-y-3">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="h-16 bg-muted/20 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : runSheet.length === 0 ? (
        <div className="text-center py-12 p-6 rounded-lg border border-border bg-card">
          <Truck className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">No pickups scheduled</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <th className="px-6 py-3 text-left font-bold text-foreground">AWB</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">Sender</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">Address</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">Phone</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">Weight</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">Status</th>
                <th className="px-6 py-3 text-right font-bold text-foreground">Action</th>
              </tr>
            </thead>
            <tbody>
              {runSheet.map((item) => (
                <tr key={item.shipment_id} className="border-b border-border hover:bg-muted/20 transition-colors">
                  <td className="px-6 py-3 font-mono text-xs text-foreground">{item.awb}</td>
                  <td className="px-6 py-3 text-foreground font-bold text-sm">{item.sender_name}</td>
                  <td className="px-6 py-3 text-muted-foreground text-xs">{item.origin_address}</td>
                  <td className="px-6 py-3 text-foreground text-xs font-mono">{item.sender_phone}</td>
                  <td className="px-6 py-3 text-foreground text-xs">{item.weight_kg} kg</td>
                  <td className="px-6 py-3">
                    <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold ${statusColor(item.status || 'pending')}`}>
                      {item.status?.replace(/_/g, ' ') || 'Pending'}
                    </span>
                  </td>
                  <td className="px-6 py-3 text-right">
                    {item.status !== 'picked_up' && (
                      <button
                        onClick={() => updatePickupStatus(item.shipment_id, 'picked_up')}
                        disabled={updatingId === item.shipment_id}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 border border-emerald-500/30 text-xs font-bold transition-all disabled:opacity-50"
                      >
                        {updatingId === item.shipment_id ? 'Updating...' : 'Picked Up'}
                      </button>
                    )}
                    {item.status === 'picked_up' && (
                      <span className="inline-flex items-center gap-1 text-emerald-700 text-xs font-bold">
                        <CheckCircle className="w-4 h-4" />
                        Done
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="p-4 bg-accent/5 border border-accent/20 rounded-lg flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-accent mt-0.5 flex-shrink-0" />
        <p className="text-sm text-muted-foreground">
          Mark shipments as picked up once field staff collects them.
        </p>
      </div>
    </div>
  );
}
