'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import { MapPin, ArrowLeft, RefreshCw } from 'lucide-react';

export default function ShipmentDetailPage() {
  const { isLoggedIn, loading } = useAuth();
  const router = useRouter();
  const params = useParams();
  const id = params.id as string;
  const [shipment, setShipment] = useState<any>(null);
  const [events, setEvents] = useState<any[]>([]);
  const [dataLoading, setDataLoading] = useState(true);

  useEffect(() => {
    if (!loading && !isLoggedIn) { router.replace('/login'); return; }
    if (!loading && isLoggedIn && id) load();
  }, [loading, isLoggedIn, id]);

  const load = async () => {
    try {
      const { shipmentsApi } = await import('@uniex/api-client');
      const [s, evts] = await Promise.all([shipmentsApi.get(id), shipmentsApi.getTracking(id)]);
      setShipment(s); setEvents(evts);
    } catch { } finally { setDataLoading(false); }
  };

  if (loading || dataLoading) return <div className="flex items-center justify-center min-h-screen"><RefreshCw className="animate-spin text-accent" size={32} /></div>;
  if (!shipment) return <div className="p-6 text-muted-foreground">Shipment not found</div>;

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-card border-b border-border px-6 py-4 flex items-center gap-4">
        <Link href="/shipments" className="p-2 hover:bg-muted rounded-xl"><ArrowLeft className="w-5 h-5" /></Link>
        <h1 className="text-xl font-black text-foreground font-mono">{shipment.awb_number}</h1>
      </header>
      <div className="max-w-2xl mx-auto p-6 space-y-4">
        <div className="bg-card border border-border rounded-2xl p-6 grid grid-cols-2 gap-4 text-sm">
          {[
            { label: 'From',   value: shipment.origin_address },
            { label: 'To',     value: shipment.destination_address },
            { label: 'Weight', value: `${shipment.weight_kg} kg` },
            { label: 'Status', value: shipment.status?.replace(/_/g, ' ') },
          ].map(row => (
            <div key={row.label}>
              <p className="text-muted-foreground">{row.label}</p>
              <p className="font-bold text-foreground capitalize">{row.value}</p>
            </div>
          ))}
        </div>
        {events.length > 0 && (
          <div className="bg-card border border-border rounded-2xl p-6">
            <h2 className="font-black text-foreground mb-4">Tracking History</h2>
            <div className="space-y-4">
              {events.map((evt: any, i: number) => (
                <div key={i} className="flex gap-4">
                  <div className="flex flex-col items-center">
                    <div className={`w-3 h-3 rounded-full mt-1 flex-shrink-0 ${i === 0 ? 'bg-accent' : 'bg-border'}`} />
                    {i < events.length - 1 && <div className="w-0.5 flex-1 bg-border mt-1" />}
                  </div>
                  <div className="pb-4">
                    <p className="font-bold text-foreground text-sm capitalize">{evt.status?.replace(/_/g, ' ')}</p>
                    {evt.location && <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5"><MapPin className="w-3 h-3" />{evt.location}</p>}
                    <p className="text-xs text-muted-foreground mt-1">{new Date(evt.timestamp || evt.created_at).toLocaleString()}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}