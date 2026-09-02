'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenant } from '@/contexts/TenantContext';
import { useRouter } from 'next/navigation';
import { supportApi } from '@uniex/api-client';
import { HelpCircle, RefreshCw, AlertCircle, Search, MessageSquare, CheckCircle, Clock, AlertTriangle } from 'lucide-react';

export default function SupportPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const { tenant } = useTenant();
  const router = useRouter();
  const [tickets, setTickets] = useState<any[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all'|'open'|'in_progress'|'resolved'>('all');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn || user?.role === 'superadmin') { router.replace('/login'); return; }
    if (!tenant) return;
    loadTickets();
  }, [loading, isLoggedIn, user, tenant, router, statusFilter]);

  const loadTickets = async () => {
    setDataLoading(true);
    try {
      const data = await supportApi.adminAll({
        status: statusFilter !== 'all' ? statusFilter : undefined,
      });
      setTickets(data || []);
    } catch (err) {
      console.error('Failed to load tickets:', err);
    } finally {
      setDataLoading(false);
    }
  };

  const updateStatus = async (id: string, status: string) => {
    setUpdatingId(id);
    try {
      await supportApi.adminUpdateStatus(id, { status });
      loadTickets();
    } catch (err) {
      alert(`Error: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setUpdatingId(null);
    }
  };

  const filtered = tickets.filter(t =>
    t.subject?.toLowerCase().includes(search.toLowerCase()) ||
    t.customer_name?.toLowerCase().includes(search.toLowerCase())
  );

  const priorityBg = (p: string) => {
    switch (p) {
      case 'high':   return 'bg-rose-500/10 text-rose-700';
      case 'medium': return 'bg-amber-500/10 text-amber-700';
      case 'low':    return 'bg-blue-500/10 text-blue-700';
      default:       return 'bg-gray-500/10 text-gray-700';
    }
  };

  const statusBg = (s: string) => {
    switch (s) {
      case 'open':        return 'bg-rose-500/10 text-rose-700';
      case 'in_progress': return 'bg-amber-500/10 text-amber-700';
      case 'resolved':    return 'bg-emerald-500/10 text-emerald-700';
      default:            return 'bg-gray-500/10 text-gray-700';
    }
  };

  const counts = {
    open:        tickets.filter(t => t.status === 'open').length,
    in_progress: tickets.filter(t => t.status === 'in_progress').length,
    resolved:    tickets.filter(t => t.status === 'resolved').length,
  };

  if (loading || !isLoggedIn || user?.role === 'superadmin') {
    return <div className="flex items-center justify-center min-h-screen"><RefreshCw className="animate-spin text-accent" size={32} /></div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-foreground flex items-center gap-2">
            <HelpCircle className="w-7 h-7 text-accent" />
            Support Tickets
          </h1>
          <p className="text-muted-foreground text-xs mt-1">Manage and resolve customer support requests</p>
        </div>
        <button onClick={loadTickets} disabled={dataLoading} className="px-4 py-2 bg-accent/10 hover:bg-accent/20 text-accent border border-accent/30 rounded-lg text-sm font-bold disabled:opacity-50">
          <RefreshCw className="w-4 h-4 inline mr-2" />Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-lg border border-border bg-card">
          <p className="text-xs text-muted-foreground font-bold">Open</p>
          <p className="text-2xl font-black text-rose-500 mt-2">{counts.open}</p>
        </div>
        <div className="p-4 rounded-lg border border-border bg-card">
          <p className="text-xs text-muted-foreground font-bold">In Progress</p>
          <p className="text-2xl font-black text-amber-500 mt-2">{counts.in_progress}</p>
        </div>
        <div className="p-4 rounded-lg border border-border bg-card">
          <p className="text-xs text-muted-foreground font-bold">Resolved</p>
          <p className="text-2xl font-black text-emerald-500 mt-2">{counts.resolved}</p>
        </div>
      </div>

      <div className="flex flex-col md:flex-row gap-4">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
          <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search tickets..." className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-input border border-border text-foreground placeholder-muted-foreground focus:ring-2 focus:ring-accent text-sm" />
        </div>
        <div className="flex gap-2">
          {(['all','open','in_progress','resolved'] as const).map(s => (
            <button key={s} onClick={() => setStatusFilter(s)}
              className={`px-3 py-2 rounded-lg text-xs font-bold transition-all ${statusFilter === s ? 'bg-accent text-white' : 'bg-muted/30 text-muted-foreground border border-border'}`}>
              {s === 'all' ? 'All' : s.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>

      {dataLoading ? (
        <div className="space-y-3">{[...Array(6)].map((_, i) => <div key={i} className="h-20 bg-muted/20 rounded-lg animate-pulse" />)}</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 p-6 rounded-lg border border-border bg-card">
          <HelpCircle className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">No tickets found</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map(ticket => (
            <div key={ticket.id} className="p-4 rounded-lg border border-border bg-card hover:border-accent/30 transition-all">
              <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="text-xs text-muted-foreground font-mono">#{ticket.ticket_number || ticket.id.slice(0,8)}</span>
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${statusBg(ticket.status)}`}>{ticket.status?.replace('_', ' ')}</span>
                    {ticket.priority && <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${priorityBg(ticket.priority)}`}>{ticket.priority}</span>}
                  </div>
                  <p className="font-bold text-foreground text-sm">{ticket.subject}</p>
                  <p className="text-xs text-muted-foreground mt-1">{ticket.customer_name} · {ticket.created_at ? new Date(ticket.created_at).toLocaleString() : '—'}</p>
                </div>
                <div className="flex gap-2">
                  <button className="p-2 text-accent hover:bg-accent/10 rounded-lg">
                    <MessageSquare className="w-4 h-4" />
                  </button>
                  {ticket.status === 'open' && (
                    <button onClick={() => updateStatus(ticket.id, 'in_progress')} disabled={updatingId === ticket.id}
                      className="px-3 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 border border-amber-500/30 text-xs font-bold disabled:opacity-50">
                      {updatingId === ticket.id ? '…' : 'Start'}
                    </button>
                  )}
                  {ticket.status === 'in_progress' && (
                    <button onClick={() => updateStatus(ticket.id, 'resolved')} disabled={updatingId === ticket.id}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 border border-emerald-500/30 text-xs font-bold disabled:opacity-50">
                      <CheckCircle className="w-3 h-3 inline mr-1" />{updatingId === ticket.id ? '…' : 'Resolve'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="p-4 bg-accent/5 border border-accent/20 rounded-lg flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-accent mt-0.5 flex-shrink-0" />
        <p className="text-sm text-muted-foreground">Respond to tickets within SLA. Prioritise high-priority open tickets first.</p>
      </div>
    </div>
  );
}
