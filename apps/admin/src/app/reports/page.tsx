'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenant } from '@/contexts/TenantContext';
import { useRouter } from 'next/navigation';
import { adminApi } from '@uniex/api-client';
import { BarChart3, RefreshCw, AlertCircle, Download, Calendar, TrendingUp, Package, Users, DollarSign } from 'lucide-react';

export default function ReportsPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const { tenant } = useTenant();
  const router = useRouter();
  const [overview, setOverview] = useState<any>(null);
  const [dayEnd, setDayEnd] = useState<any>(null);
  const [dataLoading, setDataLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [tab, setTab] = useState<'overview'|'dayend'>('overview');

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn || user?.role === 'superadmin') { router.replace('/login'); return; }
    if (!tenant) return;
    loadData();
  }, [loading, isLoggedIn, user, tenant, router]);

  const loadData = async () => {
    setDataLoading(true);
    try {
      const [ov, de] = await Promise.all([
        adminApi.getReportsOverview(),
        adminApi.getDayEndReport(selectedDate),
      ]);
      setOverview(ov);
      setDayEnd(de);
    } catch (err) {
      console.error('Failed to load reports:', err);
    } finally {
      setDataLoading(false);
    }
  };

  const loadDayEnd = async () => {
    try {
      const de = await adminApi.getDayEndReport(selectedDate);
      setDayEnd(de);
    } catch (err) {
      console.error('Failed to load day-end:', err);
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
            <BarChart3 className="w-7 h-7 text-accent" />
            Reports & Analytics
          </h1>
          <p className="text-muted-foreground text-xs mt-1">Business performance and operational insights</p>
        </div>
        <button onClick={loadData} disabled={dataLoading} className="px-4 py-2 bg-accent/10 hover:bg-accent/20 text-accent border border-accent/30 rounded-lg text-sm font-bold disabled:opacity-50">
          <RefreshCw className="w-4 h-4 inline mr-2" />Refresh
        </button>
      </div>

      <div className="flex gap-2">
        {(['overview','dayend'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2.5 rounded-lg text-sm font-bold transition-all ${tab === t ? 'bg-accent text-white' : 'bg-muted/30 text-muted-foreground border border-border hover:text-foreground'}`}>
            {t === 'overview' ? 'Overview' : 'Day-End Report'}
          </button>
        ))}
      </div>

      {dataLoading ? (
        <div className="space-y-4">{[...Array(4)].map((_, i) => <div key={i} className="h-28 bg-muted/20 rounded-lg animate-pulse" />)}</div>
      ) : tab === 'overview' && overview ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Total Shipments', value: overview.total_shipments || 0, icon: Package, color: 'text-accent' },
              { label: 'Active Customers', value: overview.active_customers || 0, icon: Users, color: 'text-emerald-500' },
              { label: 'Monthly Revenue', value: `₹${overview.monthly_revenue || 0}`, icon: DollarSign, color: 'text-amber-500' },
              { label: 'Delivery Rate', value: `${overview.delivery_rate || 0}%`, icon: TrendingUp, color: 'text-blue-500' },
            ].map(card => {
              const Icon = card.icon;
              return (
                <div key={card.label} className="p-5 rounded-lg border border-border bg-card">
                  <div className="flex items-start justify-between mb-3">
                    <p className="text-xs text-muted-foreground font-bold">{card.label}</p>
                    <Icon className={`w-5 h-5 ${card.color}`} />
                  </div>
                  <p className={`text-2xl font-black ${card.color}`}>{card.value}</p>
                </div>
              );
            })}
          </div>

          {overview.monthly_trend && (
            <div className="p-6 rounded-lg border border-border bg-card">
              <h3 className="font-bold text-foreground mb-4">Monthly Shipments Trend</h3>
              <div className="flex items-end gap-2 h-32">
                {overview.monthly_trend.map((point: any, idx: number) => {
                  const maxVal = Math.max(...overview.monthly_trend.map((p: any) => p.count || 0)) || 1;
                  const height = ((point.count || 0) / maxVal) * 100;
                  return (
                    <div key={idx} className="flex-1 flex flex-col items-center gap-1">
                      <p className="text-xs text-muted-foreground">{point.count}</p>
                      <div className="w-full bg-accent/20 rounded-t" style={{ height: `${Math.max(height, 4)}%` }} />
                      <p className="text-xs text-muted-foreground truncate w-full text-center">{point.month}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {overview.status_breakdown && (
              <div className="p-5 rounded-lg border border-border bg-card">
                <h3 className="font-bold text-foreground mb-4">Delivery Status</h3>
                <div className="space-y-2">
                  {Object.entries(overview.status_breakdown).map(([status, count]) => (
                    <div key={status} className="flex items-center justify-between text-sm">
                      <span className="capitalize text-muted-foreground">{status.replace('_', ' ')}</span>
                      <span className="font-bold text-foreground">{count as number}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {overview.top_routes && (
              <div className="p-5 rounded-lg border border-border bg-card">
                <h3 className="font-bold text-foreground mb-4">Top Routes</h3>
                <div className="space-y-2">
                  {overview.top_routes.map((route: any, idx: number) => (
                    <div key={idx} className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">{route.origin} → {route.destination}</span>
                      <span className="font-bold text-foreground">{route.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : tab === 'dayend' ? (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <Calendar className="w-5 h-5 text-accent" />
            <input type="date" value={selectedDate} onChange={e => setSelectedDate(e.target.value)}
              className="px-3 py-2 rounded-lg border border-border bg-input text-foreground text-sm focus:ring-2 focus:ring-accent" />
            <button onClick={loadDayEnd} className="px-4 py-2 bg-accent text-white rounded-lg text-sm font-bold">Load Report</button>
            <button className="px-4 py-2 border border-border rounded-lg text-sm font-bold text-muted-foreground hover:text-foreground flex items-center gap-1">
              <Download className="w-4 h-4" />Export
            </button>
          </div>

          {dayEnd ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  { label: 'Shipments Booked', value: dayEnd.booked || 0 },
                  { label: 'Picked Up', value: dayEnd.picked_up || 0 },
                  { label: 'Delivered', value: dayEnd.delivered || 0 },
                  { label: 'Revenue', value: `₹${dayEnd.revenue || 0}` },
                ].map(card => (
                  <div key={card.label} className="p-4 rounded-lg border border-border bg-card">
                    <p className="text-xs text-muted-foreground font-bold">{card.label}</p>
                    <p className="text-xl font-black text-foreground mt-2">{card.value}</p>
                  </div>
                ))}
              </div>

              {dayEnd.carrier_summary && (
                <div className="p-5 rounded-lg border border-border bg-card">
                  <h3 className="font-bold text-foreground mb-4">Carrier Summary</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead><tr className="border-b border-border"><th className="py-2 text-left font-bold text-muted-foreground">Carrier</th><th className="py-2 text-right font-bold text-muted-foreground">Shipments</th><th className="py-2 text-right font-bold text-muted-foreground">Delivered</th></tr></thead>
                      <tbody>
                        {dayEnd.carrier_summary.map((row: any, i: number) => (
                          <tr key={i} className="border-b border-border">
                            <td className="py-2 text-foreground font-bold">{row.carrier}</td>
                            <td className="py-2 text-right text-foreground">{row.shipments}</td>
                            <td className="py-2 text-right text-emerald-500 font-bold">{row.delivered}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="text-center py-12 p-6 rounded-lg border border-border bg-card">
              <BarChart3 className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
              <p className="text-muted-foreground">Select a date to load the day-end report</p>
            </div>
          )}
        </div>
      ) : (
        <div className="text-center py-12 p-6 rounded-lg border border-border bg-card">
          <AlertCircle className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">Failed to load reports</p>
        </div>
      )}

      <div className="p-4 bg-accent/5 border border-accent/20 rounded-lg flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-accent mt-0.5 flex-shrink-0" />
        <p className="text-sm text-muted-foreground">Reports refresh in real-time. Export day-end reports for accounting and auditing purposes.</p>
      </div>
    </div>
  );
}
