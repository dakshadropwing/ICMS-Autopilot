'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenant } from '@/contexts/TenantContext';
import { useRouter } from 'next/navigation';
import { crmApi } from '@uniex/api-client';
import { Phone, RefreshCw, AlertCircle, Plus, Search, Star, Clock, CheckCircle, ChevronRight } from 'lucide-react';

export default function CRMPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const { tenant } = useTenant();
  const router = useRouter();
  const [leads, setLeads] = useState<any[]>([]);
  const [followups, setFollowups] = useState<any[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'leads'|'followups'>('leads');
  const [convertingId, setConvertingId] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn || user?.role === 'superadmin') { router.replace('/login'); return; }
    if (!tenant) return;
    loadData();
  }, [loading, isLoggedIn, user, tenant, router]);

  const loadData = async () => {
    setDataLoading(true);
    try {
      const [l, f] = await Promise.all([
        crmApi.listLeads(),
        crmApi.listFollowups(),
      ]);
      setLeads(l || []);
      setFollowups(f || []);
    } catch (err) {
      console.error('Failed to load CRM:', err);
    } finally {
      setDataLoading(false);
    }
  };

  const convertLead = async (id: string) => {
    setConvertingId(id);
    try {
      await crmApi.convertLead(id, { status: 'customer' });
      loadData();
    } catch (err) {
      alert(`Error: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setConvertingId(null);
    }
  };

  const filteredLeads = leads.filter(l =>
    l.name?.toLowerCase().includes(search.toLowerCase()) ||
    l.email?.toLowerCase().includes(search.toLowerCase()) ||
    l.company?.toLowerCase().includes(search.toLowerCase())
  );

  const stageBg = (stage: string) => {
    switch (stage) {
      case 'hot':      return 'bg-rose-500/10 text-rose-700';
      case 'warm':     return 'bg-amber-500/10 text-amber-700';
      case 'cold':     return 'bg-blue-500/10 text-blue-700';
      case 'converted': return 'bg-emerald-500/10 text-emerald-700';
      default:         return 'bg-gray-500/10 text-gray-700';
    }
  };

  const counts = {
    hot:   leads.filter(l => l.stage === 'hot').length,
    warm:  leads.filter(l => l.stage === 'warm').length,
    cold:  leads.filter(l => l.stage === 'cold').length,
    converted: leads.filter(l => l.stage === 'converted').length,
  };

  const upcomingFollowups = followups.filter(f => !f.completed);

  if (loading || !isLoggedIn || user?.role === 'superadmin') {
    return <div className="flex items-center justify-center min-h-screen"><RefreshCw className="animate-spin text-accent" size={32} /></div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-foreground flex items-center gap-2">
            <Phone className="w-7 h-7 text-accent" />
            CRM & Lead Management
          </h1>
          <p className="text-muted-foreground text-xs mt-1">Track leads, follow-ups, and conversions</p>
        </div>
        <div className="flex gap-2">
          <button onClick={loadData} disabled={dataLoading} className="px-4 py-2 bg-accent/10 hover:bg-accent/20 text-accent border border-accent/30 rounded-lg text-sm font-bold transition-all disabled:opacity-50">
            <RefreshCw className="w-4 h-4 inline mr-2" />Refresh
          </button>
          <button className="px-4 py-2 bg-gradient-to-r from-accent to-blue-600 text-white rounded-lg text-sm font-bold flex items-center gap-2">
            <Plus className="w-4 h-4" />New Lead
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Hot', value: counts.hot, color: 'text-rose-500' },
          { label: 'Warm', value: counts.warm, color: 'text-amber-500' },
          { label: 'Cold', value: counts.cold, color: 'text-blue-500' },
          { label: 'Converted', value: counts.converted, color: 'text-emerald-500' },
        ].map(card => (
          <div key={card.label} className="p-4 rounded-lg border border-border bg-card">
            <p className="text-xs text-muted-foreground font-bold">{card.label} Leads</p>
            <p className={`text-2xl font-black mt-2 ${card.color}`}>{card.value}</p>
          </div>
        ))}
      </div>

      <div className="flex gap-2">
        {(['leads','followups'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2.5 rounded-lg text-sm font-bold transition-all ${tab === t ? 'bg-accent text-white' : 'bg-muted/30 text-muted-foreground border border-border hover:text-foreground'}`}>
            {t === 'leads' ? `Leads (${leads.length})` : `Follow-ups (${upcomingFollowups.length})`}
          </button>
        ))}
      </div>

      {tab === 'leads' && (
        <>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
            <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search leads..." className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-input border border-border text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-accent text-sm" />
          </div>

          {dataLoading ? (
            <div className="space-y-3">{[...Array(5)].map((_, i) => <div key={i} className="h-20 bg-muted/20 rounded-lg animate-pulse" />)}</div>
          ) : filteredLeads.length === 0 ? (
            <div className="text-center py-12 p-6 rounded-lg border border-border bg-card">
              <Phone className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
              <p className="text-muted-foreground">No leads found</p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredLeads.map(lead => (
                <div key={lead.id} className="p-4 rounded-lg border border-border bg-card hover:border-accent/30 transition-all">
                  <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <p className="font-bold text-foreground">{lead.name}</p>
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${stageBg(lead.stage)}`}>{lead.stage}</span>
                      </div>
                      <p className="text-xs text-muted-foreground">{lead.email} · {lead.company}</p>
                      <p className="text-xs text-muted-foreground mt-1">{lead.shipments_per_month} shipments/month est.</p>
                    </div>
                    <div className="flex gap-2">
                      <button className="p-2 text-muted-foreground hover:text-accent hover:bg-accent/10 rounded-lg">
                        <ChevronRight className="w-4 h-4" />
                      </button>
                      {lead.stage !== 'converted' && (
                        <button onClick={() => convertLead(lead.id)} disabled={convertingId === lead.id}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 border border-emerald-500/30 text-xs font-bold disabled:opacity-50">
                          {convertingId === lead.id ? '…' : 'Convert'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'followups' && (
        <div className="space-y-2">
          {upcomingFollowups.length === 0 ? (
            <div className="text-center py-12 p-6 rounded-lg border border-border bg-card">
              <Clock className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
              <p className="text-muted-foreground">No upcoming follow-ups</p>
            </div>
          ) : (
            upcomingFollowups.map(f => (
              <div key={f.id} className="p-4 rounded-lg border border-border bg-card flex items-center justify-between">
                <div>
                  <p className="font-bold text-foreground text-sm">{f.lead_name}</p>
                  <p className="text-xs text-muted-foreground">{f.note}</p>
                  <p className="text-xs text-accent mt-1">{f.scheduled_at ? new Date(f.scheduled_at).toLocaleString() : 'TBD'}</p>
                </div>
                <button className="p-2 text-emerald-600 hover:bg-emerald-500/10 rounded-lg">
                  <CheckCircle className="w-5 h-5" />
                </button>
              </div>
            ))
          )}
        </div>
      )}

      <div className="p-4 bg-accent/5 border border-accent/20 rounded-lg flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-accent mt-0.5 flex-shrink-0" />
        <p className="text-sm text-muted-foreground">Track leads through the pipeline. Convert hot leads to customers when they're ready to onboard.</p>
      </div>
    </div>
  );
}
