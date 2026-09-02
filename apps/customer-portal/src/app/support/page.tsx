'use client';

import { useCallback, useEffect, useState } from 'react';
import type { SupportTicket } from '@uniex/api-client';
import { MessageSquare, Plus, RefreshCw, X } from 'lucide-react';
import { useRequireAuth } from '@/contexts/AuthContext';
import { AppShell, ShellSkeleton } from '@/components/AppShell';
import {
  Button,
  EmptyState,
  GlassCard,
  Notice,
  RowSkeleton,
  SectionHeading,
  StatusPill,
} from '@/components/ui';
import { formatDate, statusLabel } from '@/lib/format';

/** Values mirror TicketPriority and TicketCategory on the backend. */
const PRIORITIES = ['low', 'normal', 'high'] as const;

const CATEGORIES = [
  'general',
  'tracking',
  'pickup',
  'delivery',
  'payment',
  'refund',
  'complaint',
  'technical',
];

export default function SupportPage() {
  const { ready } = useRequireAuth();

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [priority, setPriority] = useState<(typeof PRIORITIES)[number]>('normal');
  const [category, setCategory] = useState('general');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [result, setResult] = useState<{ tone: 'ok' | 'danger'; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const { supportApi } = await import('@uniex/api-client');
      setTickets(await supportApi.listTickets());
    } catch {
      setLoadError('We could not load your tickets. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (ready) load();
  }, [ready, load]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!subject.trim() || !message.trim()) return;

    setSubmitting(true);
    setResult(null);
    try {
      const { supportApi } = await import('@uniex/api-client');
      await supportApi.createTicket({
        subject: subject.trim(),
        message: message.trim(),
        priority,
        category,
      });
      setResult({ tone: 'ok', text: 'Ticket raised. We will respond within 24 hours.' });
      setSubject('');
      setMessage('');
      setPriority('normal');
      setCategory('general');
      setFormOpen(false);
      load();
    } catch {
      setResult({ tone: 'danger', text: 'We could not raise that ticket. Please try again.' });
    } finally {
      setSubmitting(false);
    }
  };

  if (!ready) return <ShellSkeleton />;

  return (
    <AppShell
      title="Support"
      actions={
        <>
          <Button variant="ghost" onClick={load} disabled={loading} className="px-3">
            <RefreshCw
              className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="sr-only">Refresh tickets</span>
          </Button>
          <Button onClick={() => setFormOpen((open) => !open)} aria-expanded={formOpen}>
            {formOpen ? (
              <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{formOpen ? 'Cancel' : 'New ticket'}</span>
          </Button>
        </>
      }
    >
      <div className="mx-auto w-full max-w-2xl space-y-5">
        {loadError ? <Notice tone="danger">{loadError}</Notice> : null}
        {result && !formOpen ? <Notice tone={result.tone}>{result.text}</Notice> : null}

        {formOpen ? (
          <GlassCard index={0} className="p-6">
            <form onSubmit={submit} className="space-y-5">
              <SectionHeading>Raise a ticket</SectionHeading>

              {result ? <Notice tone={result.tone}>{result.text}</Notice> : null}

              <div className="space-y-2">
                <label htmlFor="ticket-subject" className="block text-sm font-medium text-foreground">
                  Subject
                </label>
                <input
                  id="ticket-subject"
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  required
                  maxLength={120}
                  placeholder="Shipment has not moved since Tuesday"
                  style={{ borderColor: 'var(--glass-border)' }}
                  className="focus-ring min-h-11 w-full rounded-sm border bg-input px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground"
                />
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="ticket-category" className="block text-sm font-medium text-foreground">
                    Category
                  </label>
                  <select
                    id="ticket-category"
                    value={category}
                    onChange={(event) => setCategory(event.target.value)}
                    style={{ borderColor: 'var(--glass-border)' }}
                    className="focus-ring min-h-11 w-full rounded-sm border bg-input px-4 py-3 text-sm text-foreground"
                  >
                    {CATEGORIES.map((value) => (
                      <option key={value} value={value}>
                        {statusLabel(value)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <span className="block text-sm font-medium text-foreground">Priority</span>
                  <div className="flex gap-2" role="group" aria-label="Priority">
                    {PRIORITIES.map((value) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setPriority(value)}
                        aria-pressed={priority === value}
                        className={`focus-ring min-h-11 flex-1 rounded-sm px-3 text-sm capitalize transition-colors ${
                          priority === value
                            ? 'bg-accent font-medium text-white'
                            : 'glass glass-interactive text-muted-foreground'
                        }`}
                      >
                        {value}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="ticket-message" className="block text-sm font-medium text-foreground">
                  Details
                </label>
                <textarea
                  id="ticket-message"
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  required
                  rows={5}
                  placeholder="Include the booking number and what you expected to happen."
                  aria-describedby="ticket-message-hint"
                  style={{ borderColor: 'var(--glass-border)' }}
                  className="focus-ring w-full rounded-sm border bg-input px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground"
                />
                <p id="ticket-message-hint" className="text-xs text-muted-foreground">
                  The more detail you give, the faster we can resolve it.
                </p>
              </div>

              <div className="flex gap-3">
                <Button type="submit" disabled={submitting || !subject.trim() || !message.trim()}>
                  {submitting ? 'Submitting' : 'Submit ticket'}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setFormOpen(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          </GlassCard>
        ) : null}

        <GlassCard index={1} className="overflow-hidden">
          <div className="px-5 py-4" style={{ borderBottom: '1px solid var(--glass-border)' }}>
            <SectionHeading>Your tickets</SectionHeading>
          </div>

          {loading ? (
            <RowSkeleton rows={3} />
          ) : tickets.length === 0 ? (
            <EmptyState
              icon={MessageSquare}
              title="No tickets yet"
              hint="Raise one and our team will pick it up within 24 hours."
              action={<Button onClick={() => setFormOpen(true)}>Raise a ticket</Button>}
            />
          ) : (
            <ul>
              {tickets.map((ticket, i) => (
                <li
                  key={ticket.id}
                  className="flex flex-wrap items-start justify-between gap-3 px-5 py-4"
                  style={i === 0 ? undefined : { borderTop: '1px solid var(--glass-border)' }}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{ticket.subject}</p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      <span className="font-mono">{ticket.ticket_number}</span>
                      {' · '}
                      {formatDate(ticket.created_at)}
                    </p>
                    {ticket.replies?.length ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {ticket.replies.length}{' '}
                        {ticket.replies.length === 1 ? 'reply' : 'replies'}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="rounded-full bg-muted px-2.5 py-1 text-xs capitalize text-muted-foreground">
                      {ticket.priority}
                    </span>
                    <StatusPill status={ticket.status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>
      </div>
    </AppShell>
  );
}
