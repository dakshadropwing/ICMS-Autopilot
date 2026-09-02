'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenant } from '@/contexts/TenantContext';
import { useRouter, useParams } from 'next/navigation';
import { shipmentsApi, type ShipmentInfo, type TrackingEvent } from '@uniex/api-client';
import {
  Package, RefreshCw, AlertCircle, ArrowLeft, CheckCircle, Clock, AlertTriangle, Truck, MapPin, Weight, DollarSign
} from 'lucide-react';
import Link from 'next/link';

export default function ShipmentDetailPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const { tenant } = useTenant();
  const router = useRouter();
  const params = useParams();
  const shipmentId = params.id as string;

  const [shipment, setShipment] = useState<ShipmentInfo | null>(null);
  const [tracking, setTracking] = useState<TrackingEvent[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn || user?.role === 'superadmin') {
      router.replace('/login');
      return;
    }
    if (!tenant) return;

    loadShipment();
  }, [loading, isLoggedIn, user, tenant, router, shipmentId]);

  const loadShipment = async () => {
    setDataLoading(true);
    try {
      const data = await shipmentsApi.get(shipmentId);
      setShipment(data);

      // Load tracking events
      try {
        const events = await shipmentsApi.getTracking(shipmentId);
        setTracking(events);
      } catch (err) {
        console.error('Failed to load tracking:', err);
      }
    } catch (err) {
      console.error('Failed to load shipment:', err);
    } finally {
      setDataLoading(false);
    }
  };

  const updateStatus = async (newStatus: string) => {
    if (!shipment) return;
    setActionLoading(true);
    try {
      await shipmentsApi.updateStatus(shipmentId, { status: newStatus });
      loadShipment();
    } catch (err) {
      console.error('Failed to update status:', err);
    } finally {
      setActionLoading(false);
    }
  };

  const statusIcon = (status: string) => {
    switch (status) {
      case 'pending':
        return <Clock className="w-5 h-5 text-amber-500" />;
      case 'picked_up':
        return <Truck className="w-5 h-5 text-blue-500" />;
      case 'in_transit':
        return <Truck className="w-5 h-5 text-cyan-500" />;
      case 'delivered':
        return <CheckCircle className="w-5 h-5 text-emerald-500" />;
      case 'failed':
        return <AlertTriangle className="w-5 h-5 text-rose-500" />;
      default:
        return <AlertCircle className="w-5 h-5 text-gray-500" />;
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
      <div className="flex items-center gap-4">
        <Link
          href="/shipments"
          className="p-2 hover:bg-muted/30 rounded-lg transition-colors"
        >
          <ArrowLeft className="w-6 h-6 text-foreground" />
        </Link>
        <div>
          <h1 className="text-2xl font-black text-foreground flex items-center gap-2">
            <Package className="w-7 h-7 text-accent" />
            Shipment Details
          </h1>
          <p className="text-muted-foreground text-xs mt-1">Track and manage this shipment</p>
        </div>
      </div>

      {dataLoading ? (
        <div className="space-y-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-32 bg-muted/20 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : shipment ? (
        <>
          {/* Shipment Info Card */}
          <div className="p-6 rounded-lg border border-border bg-card">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
              {/* Left: Basic Info */}
              <div className="space-y-4">
                <div>
                  <p className="text-xs text-muted-foreground font-bold uppercase">AWB Number</p>
                  <p className="text-lg font-bold text-foreground font-mono">{shipment.awb}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground font-bold uppercase">Status</p>
                  <div className="flex items-center gap-2 mt-1">
                    {statusIcon(shipment.status || 'pending')}
                    <span className={`inline-flex px-3 py-1.5 rounded-full text-xs font-bold ${statusBg(shipment.status || 'pending')}`}>
                      {shipment.status?.replace(/_/g, ' ')}
                    </span>
                  </div>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground font-bold uppercase">Created Date</p>
                  <p className="text-sm text-foreground">
                    {shipment.created_at ? new Date(shipment.created_at).toLocaleString() : '—'}
                  </p>
                </div>
              </div>

              {/* Right: Dimensions & Weight */}
              <div className="space-y-4">
                <div>
                  <p className="text-xs text-muted-foreground font-bold uppercase flex items-center gap-1">
                    <Weight className="w-4 h-4" /> Weight
                  </p>
                  <p className="text-sm text-foreground font-bold">{shipment.weight_kg} kg</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground font-bold uppercase flex items-center gap-1">
                    <DollarSign className="w-4 h-4" /> Declared Value
                  </p>
                  <p className="text-sm text-foreground font-bold">₹{shipment.declared_value || 0}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground font-bold uppercase">Pieces</p>
                  <p className="text-sm text-foreground font-bold">{shipment.pieces || 1}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Location Info */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Origin */}
            <div className="p-6 rounded-lg border border-border bg-card">
              <h3 className="font-bold text-foreground mb-4 flex items-center gap-2">
                <MapPin className="w-5 h-5 text-blue-500" />
                Origin
              </h3>
              <div className="space-y-3 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Sender</p>
                  <p className="text-foreground font-bold">{shipment.sender_name}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Address</p>
                  <p className="text-foreground">{shipment.origin_address}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Phone</p>
                  <p className="text-foreground font-mono">{shipment.sender_phone}</p>
                </div>
              </div>
            </div>

            {/* Destination */}
            <div className="p-6 rounded-lg border border-border bg-card">
              <h3 className="font-bold text-foreground mb-4 flex items-center gap-2">
                <MapPin className="w-5 h-5 text-emerald-500" />
                Destination
              </h3>
              <div className="space-y-3 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Recipient</p>
                  <p className="text-foreground font-bold">{shipment.recipient_name}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Address</p>
                  <p className="text-foreground">{shipment.destination_address}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Phone</p>
                  <p className="text-foreground font-mono">{shipment.recipient_phone}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Tracking Timeline */}
          {tracking.length > 0 && (
            <div className="p-6 rounded-lg border border-border bg-card">
              <h3 className="font-bold text-foreground mb-4">Tracking History</h3>
              <div className="space-y-4">
                {tracking.map((event, idx) => (
                  <div key={idx} className="flex gap-4">
                    <div className="flex flex-col items-center">
                      <div className="w-3 h-3 rounded-full bg-accent" />
                      {idx < tracking.length - 1 && <div className="w-0.5 h-12 bg-border mt-2" />}
                    </div>
                    <div className="flex-1 pb-4">
                      <p className="text-sm font-bold text-foreground">{event.status?.replace(/_/g, ' ')}</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {event.timestamp ? new Date(event.timestamp).toLocaleString() : '—'}
                      </p>
                      {event.location && (
                        <p className="text-xs text-muted-foreground mt-0.5">{event.location}</p>
                      )}
                      {event.remark && (
                        <p className="text-xs text-foreground mt-2 italic">"{event.remark}"</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="p-6 rounded-lg border border-border bg-card">
            <h3 className="font-bold text-foreground mb-4">Actions</h3>
            <div className="flex flex-wrap gap-2">
              {shipment.status !== 'delivered' && (
                <button
                  onClick={() => updateStatus('delivered')}
                  disabled={actionLoading}
                  className="px-4 py-2 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 border border-emerald-500/30 text-sm font-bold transition-all disabled:opacity-50"
                >
                  Mark as Delivered
                </button>
              )}
              {shipment.status === 'pending' && (
                <button
                  onClick={() => updateStatus('picked_up')}
                  disabled={actionLoading}
                  className="px-4 py-2 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 text-blue-700 border border-blue-500/30 text-sm font-bold transition-all disabled:opacity-50"
                >
                  Mark as Picked Up
                </button>
              )}
              <button
                onClick={loadShipment}
                disabled={dataLoading || actionLoading}
                className="px-4 py-2 rounded-lg bg-accent/10 hover:bg-accent/20 text-accent border border-accent/30 text-sm font-bold transition-all disabled:opacity-50"
              >
                <RefreshCw className="w-4 h-4 inline mr-2" />
                Refresh
              </button>
            </div>
          </div>

          {/* Info */}
          <div className="p-4 bg-accent/5 border border-accent/20 rounded-lg flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-accent mt-0.5 flex-shrink-0" />
            <p className="text-sm text-muted-foreground">
              Use tracking history to monitor shipment progress. Update status to reflect current delivery state.
            </p>
          </div>
        </>
      ) : (
        <div className="text-center py-12 p-6 rounded-lg border border-border bg-card">
          <AlertCircle className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">Shipment not found</p>
        </div>
      )}
    </div>
  );
}
