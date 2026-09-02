'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenant } from '@/contexts/TenantContext';
import { useRouter } from 'next/navigation';
import { adminApi, type ShipmentAdminOut as ShipmentInfo } from '@uniex/api-client';
import {
  Package, RefreshCw, AlertCircle, Plus, Search, Filter, Eye, CheckCircle, Clock, AlertTriangle, Truck
} from 'lucide-react';
import Link from 'next/link';

type StatusFilter = 'all' | 'pending' | 'picked_up' | 'in_transit' | 'delivered' | 'failed';

export default function ShipmentsPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const { tenant } = useTenant();
  const router = useRouter();
  const [shipments, setShipments] = useState<ShipmentInfo[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn || user?.role === 'superadmin') {
      router.replace('/login');
      return;
    }
    if (!tenant) return;

    loadShipments();
  }, [loading, isLoggedIn, user, tenant, router, statusFilter]);

  const loadShipments = async () => {
    setDataLoading(true);
    try {
      const data = await adminApi.getShipments(
        0, 
        50, 
        statusFilter !== 'all' ? statusFilter : undefined
      );
      setShipments(data as ShipmentInfo[]);
    } catch (err) {
      console.error('Failed to load shipments:', err);
    } finally {
      setDataLoading(false);
    }
  };

  const filteredShipments = shipments.filter((shipment) =>
    shipment.awb?.toLowerCase().includes(search.toLowerCase()) ||
    shipment.recipient_name?.toLowerCase().includes(search.toLowerCase()) ||
    shipment.origin_address?.toLowerCase().includes(search.toLowerCase())
  );

  const statusIcon = (status: string) => {
    switch (status) {
      case 'pending':
        return <Clock className="w-4 h-4 text-amber-500" />;
      case 'picked_up':
        return <Truck className="w-4 h-4 text-blue-500" />;
      case 'in_transit':
        return <Truck className="w-4 h-4 text-cyan-500" />;
      case 'delivered':
        return <CheckCircle className="w-4 h-4 text-emerald-500" />;
      case 'failed':
        return <AlertTriangle className="w-4 h-4 text-rose-500" />;
      default:
        return <AlertCircle className="w-4 h-4 text-gray-500" />;
    }
  };

  const statusBg = (status: string) => {
    switch (status) {
      case 'pending':
        return 'bg-amber-500/10 text-amber-700';
      case 'picked_up':
        return 'bg-blue-500/10 text-blue-700';
      case 'in_transit':
        return 'bg-cyan-500/10 text-cyan-700';
      case 'delivered':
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
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-foreground flex items-center gap-2">
            <Package className="w-7 h-7 text-accent" />
            Shipments
          </h1>
          <p className="text-muted-foreground text-xs mt-1">Manage and track shipments</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={loadShipments}
            disabled={dataLoading}
            className="px-4 py-2 bg-accent/10 hover:bg-accent/20 text-accent border border-accent/30 rounded-lg text-sm font-bold transition-all disabled:opacity-50"
          >
            <RefreshCw className="w-4 h-4 inline mr-2" />
            Refresh
          </button>
          <Link
            href="/shipments/create"
            className="px-4 py-2 rounded-lg bg-gradient-to-r from-accent to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white font-bold text-sm flex items-center gap-2 transition-all"
          >
            <Plus className="w-4 h-4" />
            New Shipment
          </Link>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="space-y-4">
        <div className="flex flex-col md:flex-row gap-4">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by AWB, customer, or location..."
              className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-input border border-border text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-accent focus:border-transparent transition-colors text-sm"
            />
          </div>
        </div>

        {/* Status Filter Tabs */}
        <div className="flex gap-2 flex-wrap">
          {(['all', 'pending', 'picked_up', 'in_transit', 'delivered', 'failed'] as const).map((status) => (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              className={`px-4 py-2.5 rounded-lg text-sm font-bold transition-all ${
                statusFilter === status
                  ? 'bg-accent text-white'
                  : 'bg-muted/30 text-muted-foreground hover:text-foreground border border-border'
              }`}
            >
              {status === 'all' ? 'All' : status.replace(/_/g, ' ')}
            </button>
          ))}
        </div>
      </div>

      {/* Shipments Table */}
      {dataLoading ? (
        <div className="space-y-3">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="h-12 bg-muted/20 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : filteredShipments.length === 0 ? (
        <div className="text-center py-12 p-6 rounded-lg border border-border bg-card">
          <Package className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground mb-4">No shipments found</p>
          <Link
            href="/shipments/create"
            className="px-4 py-2 bg-accent/10 hover:bg-accent/20 text-accent border border-accent/30 rounded-lg text-sm font-bold inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Create First Shipment
          </Link>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <th className="px-6 py-3 text-left font-bold text-foreground">AWB</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">Customer</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">From → To</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">Weight</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">Status</th>
                <th className="px-6 py-3 text-left font-bold text-foreground">Date</th>
                <th className="px-6 py-3 text-right font-bold text-foreground">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredShipments.map((shipment) => (
                <tr key={shipment.id} className="border-b border-border hover:bg-muted/20 transition-colors">
                  <td className="px-6 py-3 font-mono text-xs text-foreground">{shipment.awb}</td>
                  <td className="px-6 py-3 text-foreground">{shipment.recipient_name}</td>
                  <td className="px-6 py-3 text-muted-foreground text-xs">
                    {shipment.origin_address} → {shipment.destination_address}
                  </td>
                  <td className="px-6 py-3 text-foreground text-xs">{shipment.weight_kg} kg</td>
                  <td className="px-6 py-3">
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${statusBg(shipment.status || 'pending')}`}>
                      {statusIcon(shipment.status || 'pending')}
                      {shipment.status?.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="px-6 py-3 text-muted-foreground text-xs">
                    {shipment.created_at ? new Date(shipment.created_at).toLocaleDateString() : '—'}
                  </td>
                  <td className="px-6 py-3 text-right">
                    <Link
                      href={`/shipments/${shipment.id}`}
                      className="p-2 text-muted-foreground hover:text-accent hover:bg-muted/30 rounded-lg transition-colors inline-flex"
                    >
                      <Eye className="w-4 h-4" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Info */}
      <div className="p-4 bg-accent/5 border border-accent/20 rounded-lg flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-accent mt-0.5 flex-shrink-0" />
        <p className="text-sm text-muted-foreground">
          View shipment details, track status in real-time, and manage delivery operations.
        </p>
      </div>
    </div>
  );
}
