'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenant } from '@/contexts/TenantContext';
import { useRouter } from 'next/navigation';
import { carrierApi, type CarrierRegistryItem } from '@uniex/api-client';
import {
  Truck, RefreshCw, AlertCircle, Search, CheckCircle, AlertTriangle, Settings, Eye
} from 'lucide-react';

export default function CarriersPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const { tenant } = useTenant();
  const router = useRouter();
  const [carriers, setCarriers] = useState<CarrierRegistryItem[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [testingCarrier, setTestingCarrier] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn || user?.role === 'superadmin') {
      router.replace('/login');
      return;
    }
    if (!tenant) return;

    loadCarriers();
  }, [loading, isLoggedIn, user, tenant, router]);

  const loadCarriers = async () => {
    setDataLoading(true);
    try {
      const data = await carrierApi.getRegistry();
      setCarriers(data.carriers);
    } catch (err) {
      console.error('Failed to load carriers:', err);
    } finally {
      setDataLoading(false);
    }
  };

  const testConnection = async (carrierCode: string) => {
    setTestingCarrier(carrierCode);
    try {
      await carrierApi.testConnection(carrierCode);
      // Show success message
      alert('Connection test passed');
    } catch (err) {
      alert(`Connection test failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setTestingCarrier(null);
    }
  };

  const filteredCarriers = carriers.filter((carrier) =>
    carrier.name?.toLowerCase().includes(search.toLowerCase()) ||
    carrier.code?.toLowerCase().includes(search.toLowerCase())
  );

  const statusIcon = (status: string) => {
    switch (status) {
      case 'active':
        return <CheckCircle className="w-5 h-5 text-emerald-500" />;
      case 'inactive':
        return <AlertTriangle className="w-5 h-5 text-amber-500" />;
      default:
        return <AlertCircle className="w-5 h-5 text-gray-500" />;
    }
  };

  const statusBg = (status: string) => {
    switch (status) {
      case 'active':
        return 'bg-emerald-500/10 text-emerald-700';
      case 'inactive':
        return 'bg-amber-500/10 text-amber-700';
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
            <Truck className="w-7 h-7 text-accent" />
            Carrier Integration
          </h1>
          <p className="text-muted-foreground text-xs mt-1">Manage carrier connections and settings</p>
        </div>
        <button
          onClick={loadCarriers}
          disabled={dataLoading}
          className="px-4 py-2 bg-accent/10 hover:bg-accent/20 text-accent border border-accent/30 rounded-lg text-sm font-bold transition-all disabled:opacity-50"
        >
          <RefreshCw className="w-4 h-4 inline mr-2" />
          Refresh
        </button>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search carriers..."
          className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-input border border-border text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-accent focus:border-transparent transition-colors text-sm"
        />
      </div>

      {/* Carriers Grid */}
      {dataLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="h-40 bg-muted/20 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : filteredCarriers.length === 0 ? (
        <div className="text-center py-12 p-6 rounded-lg border border-border bg-card">
          <Truck className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">No carriers found</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredCarriers.map((carrier) => (
            <div
              key={carrier.code}
              className="p-6 rounded-lg border border-border bg-card hover:border-accent/50 transition-all"
            >
              {/* Header */}
              <div className="flex items-start justify-between mb-4">
                <div>
                  <h3 className="font-bold text-foreground">{carrier.name}</h3>
                  <p className="text-xs text-muted-foreground mt-0.5 font-mono">{carrier.code}</p>
                </div>
                <div className="flex-shrink-0">
                  {statusIcon(carrier.status || 'inactive')}
                </div>
              </div>

              {/* Status Badge */}
              <div className="mb-4">
                <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold ${statusBg(carrier.status || 'inactive')}`}>
                  {carrier.status || 'Inactive'}
                </span>
              </div>

              {/* Info */}
              <div className="space-y-2 mb-4 text-xs">
                {carrier.supported_services && (
                  <div>
                    <p className="text-muted-foreground">Services</p>
                    <p className="text-foreground">{carrier.supported_services}</p>
                  </div>
                )}
                {carrier.region && (
                  <div>
                    <p className="text-muted-foreground">Region</p>
                    <p className="text-foreground">{carrier.region}</p>
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="flex gap-2">
                <button
                  onClick={() => testConnection(carrier.code)}
                  disabled={testingCarrier === carrier.code}
                  className="flex-1 px-3 py-2 rounded-lg bg-accent/10 hover:bg-accent/20 text-accent border border-accent/30 text-xs font-bold transition-all disabled:opacity-50 flex items-center justify-center gap-1"
                >
                  <Eye className="w-3 h-3" />
                  {testingCarrier === carrier.code ? 'Testing...' : 'Test'}
                </button>
                <button className="flex-1 px-3 py-2 rounded-lg bg-muted/30 hover:bg-muted/50 text-foreground border border-border text-xs font-bold transition-all flex items-center justify-center gap-1">
                  <Settings className="w-3 h-3" />
                  Settings
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-lg border border-border bg-card">
          <p className="text-xs text-muted-foreground font-bold">Total Carriers</p>
          <p className="text-2xl font-black text-foreground mt-2">{carriers.length}</p>
        </div>
        <div className="p-4 rounded-lg border border-border bg-card">
          <p className="text-xs text-muted-foreground font-bold">Active</p>
          <p className="text-2xl font-black text-emerald-500 mt-2">
            {carriers.filter((c) => c.status === 'active').length}
          </p>
        </div>
        <div className="p-4 rounded-lg border border-border bg-card">
          <p className="text-xs text-muted-foreground font-bold">Inactive</p>
          <p className="text-2xl font-black text-amber-500 mt-2">
            {carriers.filter((c) => c.status !== 'active').length}
          </p>
        </div>
      </div>

      {/* Info */}
      <div className="p-4 bg-accent/5 border border-accent/20 rounded-lg flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-accent mt-0.5 flex-shrink-0" />
        <p className="text-sm text-muted-foreground">
          Test connections before allocating shipments. Inactive carriers will not be available for booking.
        </p>
      </div>
    </div>
  );
}
