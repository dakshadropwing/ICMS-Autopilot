'use client';

import { useCallback, useEffect, useState } from 'react';
import { marketingLeadsApi, type MarketingLead, type MarketingLeadStatus } from '@uniex/api-client';
import { PageHeader, ErrorState } from '@/components/ui';

const STATUSES: { value: MarketingLeadStatus; label: string }[] = [
  { value: 'new', label: 'New' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'qualified', label: 'Qualified' },
  { value: 'demo_scheduled', label: 'Demo scheduled' },
  { value: 'closed_won', label: 'Closed won' },
  { value: 'closed_lost', label: 'Closed lost' },
];

const INTENTS: { value: '' | MarketingLead['intent']; label: string }[] = [
  { value: '', label: 'All intents' },
  { value: 'demo', label: 'Demo' },
  { value: 'quote', label: 'Quote' },
  { value: 'contact', label: 'Contact' },
  { value: 'waitlist', label: 'Waitlist' },
];

const fieldStyle: React.CSSProperties = {
  background: 'var(--surface)',
  color: 'var(--text-1)',
  border: '1px solid var(--border)',
  borderRadius: 'var(--r-md)',
  padding: '6px 10px',
  fontSize: 13,
};

const cellStyle: React.CSSProperties = {
  padding: '10px 12px',
  borderBottom: '1px solid var(--border)',
  verticalAlign: 'top',
  fontSize: 13,
  color: 'var(--text-1)',
};

function errorMessage(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback;
}

export default function LeadsPage() {
  const [intent, setIntent] = useState<'' | MarketingLead['intent']>('');
  const [status, setStatus] = useState<'' | MarketingLeadStatus>('');
  const [priorityOnly, setPriorityOnly] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [leads, setLeads] = useState<MarketingLead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await marketingLeadsApi.list({
        intent: intent || undefined,
        status: status || undefined,
        priority_only: priorityOnly,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        limit: 100,
      });
      setLeads(rows);
    } catch (e) {
      setError(errorMessage(e, 'Could not load enquiries.'));
    } finally {
      setLoading(false);
    }
  }, [intent, status, priorityOnly, dateFrom, dateTo]);

  useEffect(() => {
    void load();
  }, [load]);

  async function triage(lead: MarketingLead, next: MarketingLeadStatus) {
    if (next === lead.status) return;
    setSavingId(lead.id);
    setError(null);
    try {
      const updated = await marketingLeadsApi.setStatus(lead.id, next);
      setLeads((rows) => rows.map((r) => (r.id === updated.id ? updated : r)));
    } catch (e) {
      setError(errorMessage(e, 'Could not update the status. Try again.'));
    } finally {
      setSavingId(null);
    }
  }

  async function erase(lead: MarketingLead) {
    if (!window.confirm(`Permanently delete the enquiry from ${lead.company}? This erases the personal data and cannot be undone.`)) return;
    setSavingId(lead.id);
    setError(null);
    try {
      await marketingLeadsApi.remove(lead.id);
      setLeads((rows) => rows.filter((r) => r.id !== lead.id));
    } catch (e) {
      setError(errorMessage(e, 'Could not delete the enquiry.'));
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div>
      <PageHeader
        title="Marketing Leads"
        subtitle="Enquiries from the ShippySoft website. Priority volumes are listed first."
      />

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 16 }}>
        <label style={{ fontSize: 12, color: 'var(--text-3)' }}>
          Intent{' '}
          <select value={intent} onChange={(e) => setIntent(e.target.value as '' | MarketingLead['intent'])} style={fieldStyle}>
            {INTENTS.map((i) => (
              <option key={i.value} value={i.value}>
                {i.label}
              </option>
            ))}
          </select>
        </label>
        <label style={{ fontSize: 12, color: 'var(--text-3)' }}>
          Status{' '}
          <select value={status} onChange={(e) => setStatus(e.target.value as '' | MarketingLeadStatus)} style={fieldStyle}>
            <option value="">All statuses</option>
            {STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label style={{ fontSize: 12, color: 'var(--text-3)', display: 'flex', alignItems: 'center', gap: 6 }}>
          <input type="checkbox" checked={priorityOnly} onChange={(e) => setPriorityOnly(e.target.checked)} />
          Priority only
        </label>
        <label style={{ fontSize: 12, color: 'var(--text-3)' }}>
          From{' '}
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} style={fieldStyle} />
        </label>
        <label style={{ fontSize: 12, color: 'var(--text-3)' }}>
          To{' '}
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} style={fieldStyle} />
        </label>
      </div>

      {error ? <ErrorState title="Enquiries unavailable" message={error} onRetry={() => void load()} compact /> : null}

      {loading ? (
        <p style={{ fontSize: 13, color: 'var(--text-3)' }}>Loading enquiries…</p>
      ) : leads.length === 0 && !error ? (
        <p style={{ fontSize: 13, color: 'var(--text-3)' }}>No enquiries match these filters.</p>
      ) : leads.length > 0 ? (
        <div style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--r-md)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 900 }}>
            <thead>
              <tr style={{ background: 'var(--surface-subtle)', textAlign: 'left', fontSize: 12, color: 'var(--text-3)' }}>
                <th style={cellStyle}>Received</th>
                <th style={cellStyle}>Company</th>
                <th style={cellStyle}>Contact</th>
                <th style={cellStyle}>Country</th>
                <th style={cellStyle}>Volume</th>
                <th style={cellStyle}>Intent</th>
                <th style={cellStyle}>Status</th>
                <th style={cellStyle}></th>
              </tr>
            </thead>
            <tbody>
              {leads.map((lead) => (
                <tr key={lead.id}>
                  <td style={cellStyle}>{new Date(lead.created_at).toLocaleString()}</td>
                  <td style={cellStyle}>
                    <strong>{lead.company}</strong>
                    {lead.is_priority ? (
                      <span
                        style={{
                          marginLeft: 8,
                          fontSize: 11,
                          padding: '1px 6px',
                          borderRadius: 4,
                          background: 'var(--warning-bg)',
                          color: 'var(--warning-text)',
                          border: '1px solid var(--warning-border)',
                        }}
                      >
                        Priority
                      </span>
                    ) : null}
                    {lead.website ? <div style={{ fontSize: 12, color: 'var(--text-3)' }}>{lead.website}</div> : null}
                    {lead.job_title ? <div style={{ fontSize: 12, color: 'var(--text-3)' }}>{lead.job_title}</div> : null}
                  </td>
                  <td style={cellStyle}>
                    <div>{lead.full_name}</div>
                    <a href={`mailto:${lead.email}`} style={{ fontSize: 12 }}>
                      {lead.email}
                    </a>
                    {lead.phone ? <div style={{ fontSize: 12, color: 'var(--text-3)' }}>{lead.phone}</div> : null}
                    <details style={{ marginTop: 4, fontSize: 12 }}>
                      <summary style={{ cursor: 'pointer', color: 'var(--text-3)' }}>Notes</summary>
                      <p style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap', maxWidth: 360 }}>{lead.improvement_notes}</p>
                    </details>
                  </td>
                  <td style={cellStyle}>{lead.country}</td>
                  <td style={cellStyle}>{lead.volume_tier ?? '—'}</td>
                  <td style={cellStyle}>{lead.intent}</td>
                  <td style={cellStyle}>
                    <select
                      aria-label={`Status for ${lead.company}`}
                      value={lead.status}
                      disabled={savingId === lead.id}
                      onChange={(e) => void triage(lead, e.target.value as MarketingLeadStatus)}
                      style={fieldStyle}
                    >
                      {STATUSES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td style={cellStyle}>
                    <button
                      type="button"
                      onClick={() => void erase(lead)}
                      disabled={savingId === lead.id}
                      aria-label={`Delete enquiry from ${lead.company}`}
                      style={{ ...fieldStyle, cursor: 'pointer', color: 'var(--error-text)' }}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
