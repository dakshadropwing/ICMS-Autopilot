'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Package, RefreshCw, ArrowLeft, Search, Eye } from 'lucide-react';

const STATUS_COLORS: Record<string, string> = {
  delivered:  'bg-emerald-50 text-emerald-700',
  in_transit: 'bg-sky-50 text-sky-700',
  picked_up:  'bg-blue-50 text-blue-700',
  pending:    'bg-amber-50 text-amber-700',
  failed:     'bg-rose-50 text-rose-700',
};

export default function ShipmentsPage() {
  const { isLoggedIn, loading } = useAuth();
  const router = useRouter();
  const [shipments, setShipments] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dataLoading, setDataLoading] = useState(true);

  useEffect(() => {
    if (!loading && !isLoggedIn) { router.replace('/login'); return; }
    if (!loading && isLoggedIn) load();
  }, [loading, isLoggedIn, statusFilter]);

  const load = async () => {
    setDataLoading(true);
    try {
      const { shipmentsApi } = await import('@uniex/api-client');
      const data = await shipmentsApi.list();
      setShipments(data);
    } catch { /* silent */ } finally { setDataLoading(false); }
  };

  const filtered = shipments.filter(s => {
    const matchesSearch = s.awb_number?.toLowerCase().includes(search.toLowerCase()) ||
      s.destination_address?.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'all' || s.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  if (loading) return <div className="flex items-center justify-center min-h-screen"><RefreshCw className="animate-spin text-accent" size={32} /></div>;

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-card border-b border-border px-6 py-4 flex items-center gap-4">
        <Link href="/" className="p-2 hover:bg-muted rounded-xl"><ArrowLeft className="w-5 h-5" /></Link>
        <h1 className="text-xl font-black text-foreground flex items-center gap-2"><Package className="w-5 h-5 text-accent" />My Shipments</h1>
        <div className="ml-auto flex items-center gap-4">
          <button onClick={load} className="text-sm text-accent font-bold flex items-center gap-1"><RefreshCw className="w-4 h-4" />Refresh</button>
          <Link href="/shipments/create" className="px-4 py-2 bg-accent text-white rounded-xl text-sm font-bold shadow-sm hover:bg-accent/90 transition-all">New Shipment</Link>
        </div>
      </header>

      <div className="max-w-4xl mx-auto p-6 space-y-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by AWB or destination"
            className="w-full pl-10 pr-4 py-3 rounded-xl border border-border bg-card text-foreground focus:ring-2 focus:ring-accent" />
        </div>

        <div className="flex gap-2 flex-wrap">
          {['all','pending','in_transit','delivered','failed'].map(s => (
            <button key={s} onClick={() => setStatusFilter(s)}
              className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${statusFilter === s ? 'bg-accent text-white' : 'bg-card border border-border text-muted-foreground hover:text-foreground'}`}>
              {s === 'all' ? 'All' : s.replace(/_/g,' ')}
            </button>
          ))}
        </div>

        {dataLoading ? (
          <div className="space-y-3">{[...Array(5)].map((_, i) => <div key={i} className="h-16 bg-muted/30 rounded-xl animate-pulse" />)}</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 bg-card border border-border rounded-2xl">
            <Package className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground">No shipments found</p>
          </div>
        ) : (
          <div className="bg-card border border-border rounded-2xl overflow-hidden">
            <div className="divide-y divide-border">
              {filtered.map(s => (
                <Link key={s.id} href={`/shipments/${s.id}`} className="flex items-center justify-between px-6 py-4 hover:bg-muted/30 transition-colors">
                  <div>
                    <p className="font-bold text-foreground font-mono">{s.awb_number}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{s.destination_address}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${STATUS_COLORS[s.status] || 'bg-gray-50 text-gray-700'}`}>{s.status?.replace(/_/g,' ')}</span>
                    <Eye className="w-4 h-4 text-muted-foreground" />
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
