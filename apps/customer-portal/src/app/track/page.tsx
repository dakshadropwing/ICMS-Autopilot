'use client';
import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Search, Package, MapPin, Clock, CheckCircle, AlertTriangle, RefreshCw, ArrowLeft } from 'lucide-react';
import Link from 'next/link';

export default function TrackPage() {
  const { isLoggedIn, loading } = useAuth();
  const router = useRouter();
  const [awb, setAwb] = useState('');
  const [tracking, setTracking] = useState<any>(null);
  const [events, setEvents] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!loading && !isLoggedIn) router.replace('/login');
  }, [loading, isLoggedIn, router]);

  const search = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!awb.trim()) return;
    setSearching(true); setError(''); setTracking(null);
    try {
      const { shipmentsApi } = await import('@uniex/api-client');
      const results = await shipmentsApi.list({ awb_number: awb.trim() });
      if (!results.length) { setError('No shipment found for AWB: ' + awb); return; }
      const shipment = results[0];
      setTracking(shipment);
      const evts = await shipmentsApi.getTracking(shipment.id);
      setEvents(evts);
    } catch {
      setError('Failed to fetch tracking info. Please try again.');
    } finally {
      setSearching(false);
    }
  };

  const statusIcon = (status: string) => {
    switch (status) {
      case 'delivered':  return <CheckCircle className="w-5 h-5 text-emerald-500" />;
      case 'in_transit': return <Package className="w-5 h-5 text-sky-500" />;
      case 'failed':     return <AlertTriangle className="w-5 h-5 text-rose-500" />;
      default:           return <Clock className="w-5 h-5 text-amber-500" />;
    }
  };

  if (loading) return <div className="flex items-center justify-center min-h-screen"><RefreshCw className="animate-spin text-accent" size={32} /></div>;

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-card border-b border-border px-6 py-4 flex items-center gap-4">
        <Link href="/" className="p-2 hover:bg-muted rounded-xl"><ArrowLeft className="w-5 h-5" /></Link>
        <h1 className="text-xl font-black text-foreground flex items-center gap-2"><Search className="w-5 h-5 text-accent" />Track Shipment</h1>
      </header>

      <div className="max-w-2xl mx-auto p-6 space-y-6">
        <form onSubmit={search} className="flex gap-3">
          <input value={awb} onChange={e => setAwb(e.target.value)} placeholder="Enter AWB / tracking number"
            className="flex-1 px-4 py-3 rounded-xl border border-border bg-card text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-accent" />
          <button type="submit" disabled={searching} className="px-6 py-3 bg-accent hover:bg-accent-dark text-white font-bold rounded-xl disabled:opacity-50 flex items-center gap-2">
            {searching ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Track
          </button>
        </form>

        {error && <div className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-700 text-sm font-medium">{error}</div>}

        {tracking && (
          <div className="space-y-4">
            <div className="bg-card border border-border rounded-2xl p-6">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <p className="text-xs text-muted-foreground font-bold">AWB NUMBER</p>
                  <p className="font-black font-mono text-xl text-foreground">{tracking.awb_number}</p>
                </div>
                <div className="flex items-center gap-2">
                  {statusIcon(tracking.status)}
                  <span className="font-bold text-foreground capitalize">{tracking.status?.replace(/_/g,' ')}</span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-muted-foreground">From</p>
                  <p className="font-medium text-foreground">{tracking.origin_address}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">To</p>
                  <p className="font-medium text-foreground">{tracking.destination_address}</p>
                </div>
              </div>
            </div>

            {events.length > 0 && (
              <div className="bg-card border border-border rounded-2xl p-6">
                <h2 className="font-black text-foreground mb-4">Tracking Timeline</h2>
                <div className="space-y-4">
                  {events.map((evt: any, i: number) => (
                    <div key={i} className="flex gap-4">
                      <div className="flex flex-col items-center">
                        <div className="w-3 h-3 rounded-full bg-accent mt-1 flex-shrink-0" />
                        {i < events.length - 1 && <div className="w-0.5 flex-1 bg-border mt-1" />}
                      </div>
                      <div className="pb-4">
                        <p className="font-bold text-foreground text-sm">{evt.status?.replace(/_/g,' ')}</p>
                        {evt.location && <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5"><MapPin className="w-3 h-3" />{evt.location}</p>}
                        {evt.remarks && <p className="text-xs text-muted-foreground mt-0.5">{evt.remarks}</p>}
                        <p className="text-xs text-muted-foreground mt-1">{new Date(evt.timestamp || evt.created_at).toLocaleString()}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
