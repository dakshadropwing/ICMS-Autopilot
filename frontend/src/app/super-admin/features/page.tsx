'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { superadminApi, TenantInfo } from '@/lib/api';
import { Sliders, RefreshCw, CheckCircle2, XCircle, Settings, ShieldCheck } from 'lucide-react';

export default function FeaturesPage() {
  const [tenants, setTenants] = useState<TenantInfo[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const data = await superadminApi.listTenants();
      setTenants(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const coreModules = [
    { key: 'crm', label: 'CRM & Sales Pipeline' },
    { key: 'operations', label: 'Operations & Booking' },
    { key: 'tracking', label: 'Live Tracking Engine' },
    { key: 'invoices', label: 'Invoices & Billing' },
    { key: 'reports', label: 'Analytics & Day-End Reports' },
    { key: 'ai_agent', label: 'AI Virtual Assistant' },
    { key: 'custom_branding', label: 'White-Label Branding' },
    { key: 'whatsapp_api', label: 'WhatsApp Direct API' },
    { key: 'developer_webhooks', label: 'Developer Webhooks' },
  ];

  return (
    <div className="space-y-8 max-w-7xl mx-auto text-gray-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight">Feature Matrix & Module Entitlements</h1>
          <p className="text-xs text-gray-400 mt-1">Configure module availability and custom JSON configs across all tenant organizations</p>
        </div>
        <button
          onClick={load}
          className="flex items-center space-x-2 px-3.5 py-2 bg-gray-800 hover:bg-gray-700 text-gray-200 rounded-xl text-xs font-bold transition-colors border border-gray-700 self-start"
        >
          <RefreshCw size={14} />
          <span>Refresh Matrix</span>
        </button>
      </div>

      {/* Tenants Feature Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {loading ? (
          <div className="col-span-2 py-16 text-center text-gray-500">
            <RefreshCw className="animate-spin mx-auto text-amber-400 mb-2" size={24} />
            <span>Loading feature entitlement matrix...</span>
          </div>
        ) : (
          tenants.map((t) => (
            <div 
              key={t.id} 
              className="bg-[#111620] border border-gray-800/80 hover:border-gray-700 rounded-3xl p-6 shadow-xl space-y-4 flex flex-col justify-between transition-all"
            >
              <div>
                <div className="flex justify-between items-start pb-4 border-b border-gray-800">
                  <div>
                    <h3 className="font-bold text-white text-base">{t.company_name}</h3>
                    <div className="text-[11px] text-amber-400 font-mono mt-0.5">/{t.slug} • Plan: {t.plan_name || 'Standard'}</div>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                    t.status === 'active' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
                    t.status === 'expired' ? 'bg-red-500/10 text-red-400 border border-red-500/20 font-black' :
                    'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                  }`}>
                    {t.status}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-4">
                  {coreModules.map((mod) => (
                    <div 
                      key={mod.key}
                      className="p-2.5 bg-[#18202C] rounded-xl border border-gray-800/80 flex items-center justify-between text-xs"
                    >
                      <span className="text-gray-300 font-medium">{mod.label}</span>
                      <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-gray-800 flex justify-end">
                <Link
                  href={`/super-admin/tenants/${t.id}`}
                  className="flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-[#090C10] rounded-xl text-xs font-black transition-all shadow-md shadow-amber-500/20"
                >
                  <Settings size={13} />
                  <span>Customize Flags & JSON Config →</span>
                </Link>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
