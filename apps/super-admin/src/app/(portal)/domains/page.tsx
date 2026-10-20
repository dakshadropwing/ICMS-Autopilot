'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { superadminApi, TenantInfo } from '@/lib/api';
import { Globe, RefreshCw, Search, CheckCircle2, Clock, XCircle, Loader2 } from 'lucide-react';
import { PageHeader, ErrorState, EmptyState, SkeletonTable } from '@/components/ui';

export default function DomainsPage() {
  const [tenants, setTenants] = useState<TenantInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [domainData, setDomainData] = useState<Record<number, { id: number; domain: string; verification_status: string; is_primary: boolean }[]>>({});
  const [loadingDomains, setLoadingDomains] = useState(false);

  const loadTenants = async () => {
    setLoading(true); setError('');
    try {
      const data = await superadminApi.listTenants();
      setTenants(data);
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'Failed to load tenants'); }
    finally { setLoading(false); }
  };

  const loadAllDomains = async (tenantList: TenantInfo[]) => {
    setLoadingDomains(true);
    const map: Record<number, { id: number; domain: string; verification_status: string; is_primary: boolean }[]> = {};
    await Promise.allSettled(
      tenantList.slice(0, 50).map(async (t) => {
        try {
          const domains = await superadminApi.getDomains(t.id);
          if (domains && domains.length > 0) map[t.id] = domains;
        } catch { /* individual tenant may have no domains configured */ }
      })
    );
    setDomainData(map);
    setLoadingDomains(false);
  };

  useEffect(() => { loadTenants(); }, []);
  useEffect(() => { if (tenants.length > 0) loadAllDomains(tenants); }, [tenants]);

  const filtered = tenants.filter(t =>
    !search || t.company_name.toLowerCase().includes(search.toLowerCase()) || t.slug.includes(search.toLowerCase())
  );

  const statusIcon = (s: string) =>
    s === 'verified' ? <CheckCircle2 size={13} style={{ color: 'var(--success-text)' }} /> :
    s === 'failed' ? <XCircle size={13} style={{ color: 'var(--error-text)' }} /> :
    <Clock size={13} style={{ color: 'var(--warning-text)' }} />;

  const statusText = (s: string) =>
    s === 'verified' ? 'var(--success-text)' : s === 'failed' ? 'var(--error-text)' : 'var(--warning-text)';

  return (
    <div className="space-y-5">
      <PageHeader
        title="Domains / White Label"
        subtitle="Platform-wide view of custom domain configuration and verification status"
        actions={
          <>
            <div style={{ position: 'relative' }}>
              <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-4)' }} />
              <input
                type="text" value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Search tenant…" className="input rg-search"
                style={{ paddingLeft: 32, width: 220 }}
              />
            </div>
            <button onClick={loadTenants} className="btn btn-secondary">
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />Refresh
            </button>
          </>
        }
      />

      {error && <ErrorState compact message={error} onRetry={loadTenants} />}

      {loading ? <SkeletonTable rows={8} /> : (
        <div className="panel overflow-hidden">
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tenant</th>
                  <th>Default Subdomain</th>
                  <th>Custom Domains</th>
                  <th>Branding</th>
                  <th style={{ textAlign: 'right' }}>Manage</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr><td colSpan={5}>
                    <EmptyState icon={Globe} title="No tenants found" />
                  </td></tr>
                ) : filtered.map(t => {
                  const domains = domainData[t.id] || [];
                  return (
                    <tr key={t.id}>
                      <td>
                        <div style={{ fontWeight: 600, color: 'var(--text-1)' }}>{t.company_name}</div>
                        <div style={{ fontSize: 12, fontFamily: 'monospace', color: 'var(--text-4)' }}>/{t.slug}</div>
                      </td>
                      <td style={{ fontFamily: 'monospace', fontSize: 12, color: 'var(--text-2)' }}>
                        {t.slug}.{process.env.NEXT_PUBLIC_PLATFORM_DOMAIN || 'icms.app'}
                      </td>
                      <td>
                        {loadingDomains ? (
                          <Loader2 size={12} className="animate-spin" style={{ color: 'var(--text-4)' }} />
                        ) : domains.length === 0 ? (
                          <span style={{ fontSize: 12, color: 'var(--text-4)' }}>None configured</span>
                        ) : (
                          <div className="space-y-1">
                            {domains.slice(0, 3).map(d => (
                              <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                {statusIcon(d.verification_status || 'pending')}
                                <span style={{ fontFamily: 'monospace', fontSize: 12, color: statusText(d.verification_status || 'pending') }}>{d.domain}</span>
                                {d.is_primary && <span className="badge badge-info" style={{ fontSize: 12 }}>Primary</span>}
                              </div>
                            ))}
                            {domains.length > 3 && <span style={{ fontSize: 12, color: 'var(--text-4)' }}>+{domains.length - 3} more</span>}
                          </div>
                        )}
                      </td>
                      <td style={{ fontSize: 12, color: 'var(--text-4)' }}>See Tenant Branding tab</td>
                      <td style={{ textAlign: 'right' }}>
                        <Link href={`/tenants/${t.id}?tab=domains`} className="btn btn-secondary btn-sm">
                          Domains
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
