'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { superadminApi, TenantInfo } from '@/lib/api';
import { Globe, RefreshCw, AlertCircle, Search, CheckCircle2, Clock, XCircle } from 'lucide-react';

export default function DomainsPage() {
  const [tenants, setTenants] = useState<TenantInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [domainData, setDomainData] = useState<Record<number, any[]>>({});
  const [loadingDomains, setLoadingDomains] = useState(false);

  const loadTenants = async () => {
    setLoading(true); setError('');
    try {
      const data = await superadminApi.listTenants();
      setTenants(data);
    } catch (e: any) { setError(e.message || 'Failed to load tenants'); }
    finally { setLoading(false); }
  };

  const loadAllDomains = async (tenantList: TenantInfo[]) => {
    setLoadingDomains(true);
    const map: Record<number, any[]> = {};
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

  useEffect(() => {
    loadTenants().then(() => {});
  }, []);

  useEffect(() => {
    if (tenants.length > 0) loadAllDomains(tenants);
  }, [tenants]);

  const filtered = tenants.filter(t =>
    !search || t.company_name.toLowerCase().includes(search.toLowerCase()) || t.slug.includes(search.toLowerCase())
  );

  const statusIcon = (s: string) =>
    s === 'verified' ? <CheckCircle2 size={13} className="text-emerald-400" /> :
    s === 'failed' ? <XCircle size={13} className="text-red-400" /> :
    <Clock size={13} className="text-amber-400" />;

  const statusColor = (s: string) =>
    s === 'verified' ? 'text-emerald-400' : s === 'failed' ? 'text-red-400' : 'text-amber-400';

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white">Domains / White Label</h1>
          <p className="text-xs text-gray-400 mt-1">Platform-wide view of custom domain configuration and verification status</p>
        </div>
        <button
          onClick={() => { loadTenants(); }}
          className="flex items-center gap-2 px-3.5 py-2 bg-gray-800 hover:bg-gray-700 text-gray-200 rounded-xl text-xs font-bold border border-gray-700"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />Refresh
        </button>
      </div>

      {error && (
        <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 text-xs flex items-center gap-2">
          <AlertCircle size={16} />{error}
        </div>
      )}

      <div className="relative">
        <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500" />
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search tenant..."
          className="w-full sm:w-80 bg-[#111620] border border-gray-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-amber-400"
        />
      </div>

      {loading ? (
        <div className="py-16 text-center text-gray-500"><RefreshCw className="animate-spin mx-auto mb-2 text-amber-400" size={20} />Loading...</div>
      ) : (
        <div className="bg-[#111620] border border-gray-800/80 rounded-2xl overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-[#141B26] border-b border-gray-800">
              <tr className="text-gray-400 text-[10px] uppercase tracking-wider">
                <th className="py-3.5 px-5 text-left">Tenant</th>
                <th className="py-3.5 px-5 text-left">Default Subdomain</th>
                <th className="py-3.5 px-5 text-left">Custom Domains</th>
                <th className="py-3.5 px-5 text-left">Branding</th>
                <th className="py-3.5 px-5 text-right">Manage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800/60">
              {filtered.map(t => {
                const domains = domainData[t.id] || [];
                return (
                  <tr key={t.id} className="hover:bg-gray-800/20 transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="font-bold text-white">{t.company_name}</div>
                      <div className="text-[10px] font-mono text-amber-400">/{t.slug}</div>
                    </td>
                    <td className="py-3.5 px-5 font-mono text-gray-300 text-[11px]">{t.slug}.{process.env.NEXT_PUBLIC_PLATFORM_DOMAIN || 'icms.app'}</td>
                    <td className="py-3.5 px-5">
                      {loadingDomains ? (
                        <span className="text-gray-600 text-[10px]">Loading...</span>
                      ) : domains.length === 0 ? (
                        <span className="text-gray-600 text-[10px]">None configured</span>
                      ) : (
                        <div className="space-y-1">
                          {domains.slice(0, 3).map((d: any) => (
                            <div key={d.id} className="flex items-center gap-1.5">
                              {statusIcon(d.verification_status || 'pending')}
                              <span className={`font-mono text-[10px] ${statusColor(d.verification_status || 'pending')}`}>{d.domain}</span>
                              {d.is_primary && <span className="px-1.5 py-0.5 bg-blue-500/10 text-blue-400 rounded text-[9px] font-bold">Primary</span>}
                            </div>
                          ))}
                          {domains.length > 3 && <span className="text-gray-500 text-[10px]">+{domains.length - 3} more</span>}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-5">
                      <span className="text-gray-500 text-[10px]">See Tenant Branding tab</span>
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <Link href={`/tenants/${t.id}?tab=domains`} className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-white rounded-lg text-xs font-bold transition-colors">
                        Domains
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
