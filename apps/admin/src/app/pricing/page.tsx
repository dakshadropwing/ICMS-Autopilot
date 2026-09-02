'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenant } from '@/contexts/TenantContext';
import { useRouter } from 'next/navigation';
import { pricingAdminApi } from '@uniex/api-client';
import { DollarSign, RefreshCw, AlertCircle, Plus, Edit2 } from 'lucide-react';

export default function PricingPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const { tenant } = useTenant();
  const router = useRouter();
  const [config, setConfig] = useState<any>(null);
  const [dataLoading, setDataLoading] = useState(true);

  useEffect(() => {
    if (loading || !isLoggedIn || user?.role === 'superadmin') return;
    if (!tenant) return;
    loadConfig();
  }, [loading, isLoggedIn, user, tenant, router]);

  const loadConfig = async () => {
    setDataLoading(true);
    try {
      const data = await pricingAdminApi.getConfig();
      setConfig(data);
    } catch (err) {
      console.error('Failed to load pricing:', err);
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
            <DollarSign className="w-7 h-7 text-accent" />
            Pricing Configuration
          </h1>
          <p className="text-muted-foreground text-xs mt-1">Manage rate cards and surcharges</p>
        </div>
        <button onClick={loadConfig} disabled={dataLoading} className="px-4 py-2 bg-accent/10 hover:bg-accent/20 text-accent border border-accent/30 rounded-lg text-sm font-bold transition-all disabled:opacity-50">
          <RefreshCw className="w-4 h-4 inline mr-2" />
          Refresh
        </button>
      </div>

      {dataLoading ? (
        <div className="space-y-4">{[...Array(3)].map((_, i) => <div key={i} className="h-32 bg-muted/20 rounded-lg animate-pulse" />)}</div>
      ) : config ? (
        <div className="space-y-6">
          <div className="p-6 rounded-lg border border-border bg-card">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-bold text-foreground">Base Rates</h2>
              <button className="p-2 text-accent hover:bg-accent/10 rounded-lg"><Edit2 className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div><p className="text-xs text-muted-foreground">Per KG</p><p className="text-lg font-black text-foreground">₹{config.base_rate_per_kg || 0}</p></div>
              <div><p className="text-xs text-muted-foreground">Minimum Charge</p><p className="text-lg font-black text-foreground">₹{config.minimum_charge || 0}</p></div>
              <div><p className="text-xs text-muted-foreground">Fuel Surcharge</p><p className="text-lg font-black text-foreground">{config.fuel_surcharge_percent || 0}%</p></div>
            </div>
          </div>

          <div className="p-6 rounded-lg border border-border bg-card">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-bold text-foreground">Service Overrides</h2>
              <button className="px-3 py-2 bg-accent/10 hover:bg-accent/20 text-accent rounded-lg text-xs font-bold inline-flex items-center gap-2"><Plus className="w-3 h-3" />Add Override</button>
            </div>
            <div className="space-y-2">
              {config.overrides?.map((override: any, idx: number) => (
                <div key={idx} className="p-3 rounded-lg bg-muted/30 flex items-center justify-between">
                  <div><p className="text-sm font-bold text-foreground">{override.route || 'Route'}</p><p className="text-xs text-muted-foreground">{override.rate} per shipment</p></div>
                  <button className="text-rose-500 hover:bg-rose-500/10 p-2 rounded"><AlertCircle className="w-4 h-4" /></button>
                </div>
              )) || <p className="text-muted-foreground text-xs">No overrides configured</p>}
            </div>
          </div>
        </div>
      ) : (
        <div className="text-center py-12 p-6 rounded-lg border border-border bg-card">
          <AlertCircle className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">Failed to load pricing configuration</p>
        </div>
      )}

      <div className="p-4 bg-accent/5 border border-accent/20 rounded-lg flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-accent mt-0.5 flex-shrink-0" />
        <p className="text-sm text-muted-foreground">Update pricing rates to reflect changes. Overrides apply to specific routes or service types.</p>
      </div>
    </div>
  );
}
