'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import { superadminApi, AuditLogPage } from '@/lib/api';
import { RefreshCw, Search, X, ChevronRight, Eye, ChevronLeft, Download } from 'lucide-react';
import { PageHeader, ErrorState, SkeletonTable, InlineErrorPanel } from '@/components/ui';
import { auditCellText, prettyJson } from '@/lib/audit-format';

type AuditLog = AuditLogPage['items'][number];

const CSV_COLUMNS: Array<keyof AuditLog> = [
  'created_at', 'action', 'actor_email', 'actor_role', 'tenant_id',
  'entity_type', 'entity_id', 'ip_address', 'reason', 'old_value', 'new_value',
];

function csvField(value: unknown): string {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

function buildAuditCsv(items: AuditLog[]): string {
  const header = CSV_COLUMNS.map(csvField).join(',');
  const rows = items.map(item => CSV_COLUMNS.map(col => csvField(item[col])).join(','));
  return [header, ...rows].join('\r\n') + '\r\n';
}

function actionBadge(action: string) {
  if (action.includes('impersonat')) return 'badge badge-warning';
  if (action.includes('create') || action.includes('provision')) return 'badge badge-success';
  if (action.includes('delete') || action.includes('suspend') || action.includes('lock')) return 'badge badge-error';
  if (action.includes('update') || action.includes('change')) return 'badge badge-info';
  return 'badge badge-neutral';
}

export default function AuditLogsPage() {
  const [page, setPage] = useState<AuditLogPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [entityTypeFilter, setEntityTypeFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [exporting, setExporting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [detail, setDetail] = useState<AuditLog | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (pageNum = 1) => {
    setLoading(true); setError('');
    try {
      const data = await superadminApi.listAuditLogsPaginated({
        action: actionFilter || undefined,
        actor_email: search || undefined,
        entity_type: entityTypeFilter || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        page: pageNum,
        page_size: 50,
      });
      setPage(data);
      setCurrentPage(pageNum);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load audit logs');
    } finally { setLoading(false); }
  }, [search, actionFilter, entityTypeFilter, dateFrom, dateTo]);

  const exportCsv = async () => {
    setExporting(true);
    setActionError(null);
    try {
      const all: AuditLog[] = [];
      let pageNum = 1;
      let totalPages = 1;
      do {
        const data = await superadminApi.listAuditLogsPaginated({
          action: actionFilter || undefined,
          actor_email: search || undefined,
          entity_type: entityTypeFilter || undefined,
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
          page: pageNum,
          page_size: 200,
        });
        all.push(...data.items);
        totalPages = data.pages;
        pageNum += 1;
      } while (pageNum <= totalPages);
      const blob = new Blob([buildAuditCsv(all)], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (e: unknown) {
      setActionError(e instanceof Error ? e.message : 'Failed to export audit logs');
    } finally {
      setExporting(false);
    }
  };

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => { load(1); }, 300);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [load]);

  const logs = page?.items ?? [];

  return (
    <div className="space-y-5">
      <InlineErrorPanel message={actionError} onDismiss={() => setActionError(null)} />
      {/* Detail drawer */}
      {detail && (
        <div className="drawer-overlay" onClick={() => setDetail(null)}>
          <div className="drawer-panel" onClick={e => e.stopPropagation()} style={{ maxWidth: 500 }}>
            <div style={{ position: 'sticky', top: 0, background: 'var(--surface)', borderBottom: '1px solid var(--border)', padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', zIndex: 10 }}>
              <h2 style={{ fontWeight: 700, fontSize: 16, color: 'var(--text-1)' }}>Audit Entry #{detail.id}</h2>
              <button onClick={() => setDetail(null)} className="btn btn-ghost btn-sm p-1.5"><X size={14} /></button>
            </div>
            <div style={{ padding: 20 }} className="space-y-4">
              {[
                { label: 'When',        value: new Date(detail.created_at).toLocaleString() },
                { label: 'Actor',       value: detail.actor_email || 'System' },
                { label: 'Actor Role',  value: detail.actor_role || '—' },
                { label: 'IP Address',  value: detail.ip_address || '—' },
                { label: 'Action',      value: detail.action },
                { label: 'Entity Type', value: detail.entity_type || '—' },
                { label: 'Entity ID',   value: detail.entity_id || '—' },
                { label: 'Tenant ID',   value: detail.tenant_id ? String(detail.tenant_id) : '—' },
                { label: 'Reason',      value: detail.reason || '—' },
              ].map(({ label, value }) => (
                <div key={label} style={{ borderBottom: '1px solid var(--border)', paddingBottom: 12 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-3)', marginBottom: 4 }}>{label}</div>
                  <div style={{ fontSize: 13, color: 'var(--text-1)', wordBreak: 'break-all' }}>{value}</div>
                </div>
              ))}
              {detail.old_value && (
                <div style={{ borderBottom: '1px solid var(--border)', paddingBottom: 12 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-3)', marginBottom: 4 }}>Previous Value</div>
                  <pre className="code-box" style={{ fontSize: 12, color: 'var(--code-text, #F1F5F9)', background: 'var(--code-bg, #0B0E14)', padding: '10px 12px', borderRadius: 'var(--r-md)', overflowX: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-all', border: '1px solid var(--border)' }}>{prettyJson(detail.old_value)}</pre>
                </div>
              )}
              {detail.new_value && (
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-3)', marginBottom: 4 }}>New Value</div>
                  <pre className="code-box" style={{ fontSize: 12, color: 'var(--code-text, #F1F5F9)', background: 'var(--code-bg, #0B0E14)', padding: '10px 12px', borderRadius: 'var(--r-md)', overflowX: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-all', border: '1px solid var(--border)' }}>{prettyJson(detail.new_value)}</pre>
                </div>
              )}
              {detail.tenant_id && (
                <div style={{ paddingTop: 8 }}>
                  <Link href={`/tenants/${detail.tenant_id}`} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--info-text)', textDecoration: 'none', fontWeight: 500 }}>
                    <ChevronRight size={13} />View Tenant #{detail.tenant_id}
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <PageHeader
        title="Audit Logs"
        subtitle={`Immutable platform-wide action history${page ? ` — ${page.total} total events` : ''}`}
        actions={
          <button onClick={() => load(1)} className="btn btn-secondary">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />Refresh
          </button>
        }
      />

      {/* Filters */}
      <div className="panel p-3" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 200px', minWidth: 180 }}>
          <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-4)' }} />
          <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Filter by actor email…" className="input" style={{ paddingLeft: 30 }} />
        </div>
        <input type="text" value={actionFilter} onChange={e => setActionFilter(e.target.value)} placeholder="Action filter…" className="input" style={{ flex: '0 0 160px' }} />
        <input type="text" value={entityTypeFilter} onChange={e => setEntityTypeFilter(e.target.value)} placeholder="Entity type…" className="input" style={{ flex: '0 0 140px' }} />
        <input type="date" aria-label="From date" value={dateFrom} max={dateTo || undefined} onChange={e => setDateFrom(e.target.value)} className="input" style={{ flex: '0 0 150px' }} />
        <input type="date" aria-label="To date" value={dateTo} min={dateFrom || undefined} onChange={e => setDateTo(e.target.value)} className="input" style={{ flex: '0 0 150px' }} />
        {(search || actionFilter || entityTypeFilter || dateFrom || dateTo) && (
          <button onClick={() => { setSearch(''); setActionFilter(''); setEntityTypeFilter(''); setDateFrom(''); setDateTo(''); }} className="btn btn-ghost btn-sm" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <X size={12} />Clear
          </button>
        )}
        <button onClick={exportCsv} disabled={exporting} className="btn btn-secondary btn-sm" style={{ display: 'flex', alignItems: 'center', gap: 4, marginLeft: 'auto' }}>
          <Download size={12} />{exporting ? 'Exporting…' : 'Export CSV'}
        </button>
      </div>

      {error && <ErrorState compact message={error} onRetry={() => load(1)} />}

      {loading ? <SkeletonTable rows={8} /> : (
        <div className="panel overflow-hidden">
          <div>
            <table className="data-table audit-table">
              <colgroup>
                <col className="c-when" /><col className="c-actor" /><col className="c-ip" /><col className="c-action" />
                <col className="c-entity" /><col className="c-tenant" /><col className="c-detail" /><col className="c-view" />
              </colgroup>
              <thead>
                <tr>
                  <th>When</th><th>Actor</th><th className="c-ip">IP</th><th>Action</th><th>Entity</th><th>Tenant</th><th className="c-detail">Detail</th>
                  <th style={{ textAlign: 'right' }}>View</th>
                </tr>
              </thead>
              <tbody>
                {logs.length === 0 ? (
                  <tr><td colSpan={8} style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-4)' }}>No audit events match the current filters.</td></tr>
                ) : logs.map(log => (
                  <tr key={log.id} style={{ cursor: 'pointer' }} onClick={() => setDetail(log)}>
                    <td style={{ color: 'var(--text-3)', fontSize: 12 }}>{new Date(log.created_at).toLocaleString()}</td>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-1)' }}>{log.actor_email || 'System'}</div>
                      {log.actor_role && <div style={{ fontSize: 12, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{log.actor_role}</div>}
                    </td>
                    <td className="c-ip" style={{ fontSize: 11, fontFamily: 'monospace', color: 'var(--text-4)' }}>
                      {log.ip_address || '—'}
                    </td>
                    <td><span className={actionBadge(log.action)} style={{ fontFamily: 'monospace', fontSize: 12, whiteSpace: 'normal', wordBreak: 'break-word' }}>{log.action}</span></td>
                    <td style={{ color: 'var(--text-2)', fontSize: 14 }}>{log.entity_type}{log.entity_id ? ` #${log.entity_id}` : ''}</td>
                    <td>
                      {log.tenant_id
                        ? <span style={{ fontSize: 12, fontFamily: 'monospace', color: 'var(--info-text)' }}>#{log.tenant_id}</span>
                        : <span style={{ color: 'var(--text-4)' }}>—</span>
                      }
                    </td>
                    <td className="c-detail" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-3)', fontSize: 12 }}>
                      {auditCellText(log.reason, log.new_value)}
                    </td>
                    <td style={{ textAlign: 'right' }} onClick={e => { e.stopPropagation(); setDetail(log); }}>
                      <button className="btn btn-ghost btn-sm p-1.5"><Eye size={13} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {page && page.pages > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-3)' }}>
          <span>Page {page.page} of {page.pages} ({page.total} total)</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => load(currentPage - 1)} disabled={currentPage <= 1 || loading} className="btn btn-secondary btn-sm" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <ChevronLeft size={12} />Prev
            </button>
            <button onClick={() => load(currentPage + 1)} disabled={currentPage >= page.pages || loading} className="btn btn-secondary btn-sm" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              Next<ChevronRight size={12} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
