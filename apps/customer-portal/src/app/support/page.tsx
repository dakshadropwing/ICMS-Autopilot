'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useTenant } from '@/contexts/TenantContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Headphones, ArrowLeft, RefreshCw, Plus, MessageSquare, Clock, CheckCircle } from 'lucide-react';

const PRIORITY_COLORS: Record<string, string> = {
  high:   'bg-rose-50 text-rose-700',
  medium: 'bg-amber-50 text-amber-700',
  low:    'bg-sky-50 text-sky-700',
};

export default function SupportPage() {
  const { isLoggedIn, loading } = useAuth();
  const router = useRouter();
  const [tickets, setTickets] = useState<any[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [subject, setSubject] = useState('');
  const [description, setDesc] = useState('');
  const [priority, setPriority] = useState('medium');
  const [submitting, setSubmitting] = useState(false);
  const [dataLoading, setDataLoading] = useState(true);
  const [message, setMessage] = useState('');

  const { tenant } = useTenant();

  useEffect(() => {
    if (!loading && !isLoggedIn) { router.replace('/login'); return; }
    if (!loading && isLoggedIn) load();
  }, [loading, isLoggedIn]);

  const load = async () => {
    try {
      const { supportApi } = await import('@uniex/api-client');
      const data = await supportApi.list();
      setTickets(data);
    } catch { } finally { setDataLoading(false); }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject || !description) return;
    setSubmitting(true); setMessage('');
    try {
      const { supportApi } = await import('@uniex/api-client');
      await supportApi.create({ subject, description, priority });
      setMessage('Ticket raised! We will respond within 24 hours.');
      setSubject(''); setDesc(''); setShowForm(false);
      load();
    } catch { setMessage('Failed to raise ticket.'); } finally { setSubmitting(false); }
  };

  const statusIcon = (s: string) => s === 'resolved'
    ? <CheckCircle className="w-4 h-4 text-emerald-500" />
    : <Clock className="w-4 h-4 text-amber-500" />;

  if (loading) return <div className="flex items-center justify-center min-h-screen"><RefreshCw className="animate-spin text-accent" size={32} /></div>;

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-card border-b border-border px-6 py-4 flex items-center gap-4">
        <Link href="/" className="p-2 hover:bg-muted rounded-xl"><ArrowLeft className="w-5 h-5" /></Link>
        <h1 className="text-xl font-black text-foreground flex items-center gap-2"><Headphones className="w-5 h-5 text-accent" />Support</h1>
        <button onClick={() => setShowForm(!showForm)} className="ml-auto flex items-center gap-2 px-4 py-2 bg-accent hover:bg-accent-dark text-white rounded-xl text-sm font-bold">
          <Plus className="w-4 h-4" />New Ticket
        </button>
      </header>

      <div className="max-w-2xl mx-auto p-6 space-y-5">
        {(tenant?.branding?.contact_email || tenant?.branding?.contact_phone) && (
          <div className="bg-accent/10 border border-accent/20 rounded-2xl p-4 flex gap-4 items-center">
             <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center flex-shrink-0">
               <Headphones className="w-5 h-5 text-accent" />
             </div>
             <div>
               <p className="font-bold text-foreground text-sm">Need immediate help?</p>
               <p className="text-sm text-muted-foreground">
                 {tenant.branding.contact_email && <span>Email: {tenant.branding.contact_email}</span>}
                 {tenant.branding.contact_email && tenant.branding.contact_phone && <span className="mx-2">•</span>}
                 {tenant.branding.contact_phone && <span>Phone: {tenant.branding.contact_phone}</span>}
               </p>
             </div>
          </div>
        )}
        {message && <p className={`text-sm font-medium p-3 rounded-xl ${message.includes('Failed') ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>{message}</p>}

        {showForm && (
          <form onSubmit={submit} className="bg-card border border-border rounded-2xl p-6 space-y-4">
            <h2 className="font-black text-foreground">Raise a Support Ticket</h2>
            <div>
              <label className="block text-sm font-bold text-foreground mb-2">Subject</label>
              <input value={subject} onChange={e => setSubject(e.target.value)} placeholder="What is your issue?" required
                className="w-full px-4 py-3 rounded-xl border border-border bg-input text-foreground focus:ring-2 focus:ring-accent" />
            </div>
            <div>
              <label className="block text-sm font-bold text-foreground mb-2">Priority</label>
              <div className="flex gap-2">
                {['low','medium','high'].map(p => (
                  <button key={p} type="button" onClick={() => setPriority(p)}
                    className={`px-4 py-2 rounded-xl text-sm font-bold border transition-all capitalize ${priority === p ? 'bg-accent text-white border-accent' : 'border-border text-muted-foreground hover:text-foreground'}`}>
                    {p}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-sm font-bold text-foreground mb-2">Description</label>
              <textarea value={description} onChange={e => setDesc(e.target.value)} placeholder="Describe your issue in detail…" rows={4} required
                className="w-full px-4 py-3 rounded-xl border border-border bg-input text-foreground focus:ring-2 focus:ring-accent" />
            </div>
            <div className="flex gap-2">
              <button type="submit" disabled={submitting} className="px-6 py-2.5 bg-accent text-white font-bold rounded-xl disabled:opacity-50">
                {submitting ? 'Submitting…' : 'Submit Ticket'}
              </button>
              <button type="button" onClick={() => setShowForm(false)} className="px-6 py-2.5 border border-border rounded-xl text-muted-foreground font-bold">Cancel</button>
            </div>
          </form>
        )}

        {dataLoading ? (
          <div className="space-y-3">{[...Array(3)].map((_, i) => <div key={i} className="h-20 bg-muted/30 rounded-xl animate-pulse" />)}</div>
        ) : tickets.length === 0 ? (
          <div className="text-center py-16 bg-card border border-border rounded-2xl">
            <MessageSquare className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground">No support tickets yet</p>
            <button onClick={() => setShowForm(true)} className="mt-4 px-4 py-2 bg-accent text-white font-bold rounded-xl text-sm">Raise a Ticket</button>
          </div>
        ) : (
          <div className="bg-card border border-border rounded-2xl overflow-hidden">
            <div className="divide-y divide-border">
              {tickets.map(t => (
                <div key={t.id} className="px-6 py-4 flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    {statusIcon(t.status)}
                    <div>
                      <p className="font-bold text-foreground text-sm">{t.subject}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">#{t.ticket_number} · {new Date(t.created_at).toLocaleDateString()}</p>
                    </div>
                  </div>
                  <div className="flex gap-2 flex-shrink-0">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${PRIORITY_COLORS[t.priority] || ''}`}>{t.priority}</span>
                    <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${t.status === 'resolved' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{t.status}</span>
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
