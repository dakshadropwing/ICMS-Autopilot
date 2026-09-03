'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { 
  Building2, Users, Package, TrendingUp, ShieldAlert, 
  ExternalLink, Zap, RefreshCw, AlertTriangle, Send, CheckCircle2,
  Clock, Server
} from 'lucide-react';
import { superadminApi, SuperAdminDashboardData, ExpiringTenantInfo } from '@/lib/api';

export default function SuperAdminDashboardPage() {
  const [stats, setStats] = useState<SuperAdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [reminderModal, setReminderModal] = useState<ExpiringTenantInfo | null>(null);
  const [reminderMessage, setReminderMessage] = useState('');
  const [sendingReminder, setSendingReminder] = useState(false);
  const [successNotice, setSuccessNotice] = useState('');

  const [loadError, setLoadError] = useState('');

  const loadData = () => {
    setLoading(true);
    setLoadError('');
    superadminApi.getDashboard()
      .then(setStats)
      .catch((e: any) => setLoadError(e.message || 'Failed to load dashboard data'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleScanExpirations = async () => {
    setScanning(true);
    try {
      const res = await superadminApi.triggerExpirationScan();
      setSuccessNotice(`Scan complete: ${res.locked_count} expired tenant account(s) locked.`);
      loadData();
      setTimeout(() => setSuccessNotice(''), 5000);
    } catch (err: any) {
      alert(err.message || 'Scan failed');
    } finally {
      setScanning(false);
    }
  };

  const handleSendReminder = async () => {
    if (!reminderModal) return;
    setSendingReminder(true);
    try {
      const res = await superadminApi.sendAIReminder({
        tenant_id: reminderModal.tenant_id,
        channel: 'all',
        custom_message: reminderMessage || undefined,
      });
      setSuccessNotice(`AI Renewal Reminder dispatched to ${res.tenant_name}!`);
      setReminderModal(null);
      setReminderMessage('');
      loadData();
      setTimeout(() => setSuccessNotice(''), 5000);
    } catch (err: any) {
      alert(err.message || 'Failed to send reminder');
    } finally {
      setSendingReminder(false);
    }
  };

  if (loading && !stats) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-amber-400 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-gray-400 text-sm font-medium">Aggregating platform metrics...</p>
        </div>
      </div>
    );
  }

  if (loadError && !stats) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center max-w-sm">
          <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-2xl text-red-400 text-sm mb-4">{loadError}</div>
          <button onClick={loadData} className="px-4 py-2 bg-amber-500 text-[#090C10] rounded-xl text-xs font-black">Retry</button>
        </div>
      </div>
    );
  }

  const kpis = [
    { label: 'Total Tenants', value: stats?.total_tenants || 0, icon: Building2, color: 'text-blue-400', bg: 'bg-blue-500/10' },
    { label: 'Active Organizations', value: stats?.active_tenants || 0, icon: Zap, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
    { label: 'Platform Users', value: stats?.total_users || 0, icon: Users, color: 'text-indigo-400', bg: 'bg-indigo-500/10' },
    { label: 'Total Shipments', value: stats?.total_shipments || 0, icon: Package, color: 'text-amber-400', bg: 'bg-amber-500/10' },
    { label: 'Platform GMV', value: `₹${(stats?.platform_revenue_inr || 0).toLocaleString('en-IN')}`, icon: TrendingUp, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
    { label: 'Expiring / Expired', value: stats?.expiring_tenants?.length || 0, icon: ShieldAlert, color: 'text-rose-400', bg: 'bg-rose-500/10' },
  ];

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight">Platform Control Center</h1>
          <p className="text-gray-400 text-xs mt-1">Multi-tenant international courier SaaS architecture telemetry</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={handleScanExpirations}
            disabled={scanning}
            className="flex items-center space-x-2 px-3.5 py-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-xl text-xs font-bold transition-all disabled:opacity-50"
            title="Scan all tenants for subscription expiration and auto-lock unpaid accounts"
          >
            <Clock size={14} className={scanning ? 'animate-spin' : ''} />
            <span>{scanning ? 'Scanning...' : 'Scan Expirations'}</span>
          </button>
          <button
            onClick={loadData}
            className="flex items-center space-x-2 px-3.5 py-2 bg-gray-800 hover:bg-gray-700 text-gray-200 rounded-xl text-xs font-bold transition-colors border border-gray-700"
          >
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
          <Link
            href="/tenants"
            className="flex items-center space-x-2 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-[#090C10] rounded-xl text-xs font-black transition-transform active:scale-95 shadow-lg shadow-amber-500/20"
          >
            <Building2 size={15} />
            <span>Onboard Tenant</span>
          </Link>
        </div>
      </div>

      {/* Success Notification */}
      {successNotice && (
        <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl flex items-center gap-3 text-emerald-300 text-xs font-bold">
          <CheckCircle2 size={18} className="text-emerald-400 shrink-0" />
          <span>{successNotice}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {kpis.map((kpi, idx) => {
          const Icon = kpi.icon;
          return (
            <div key={idx} className="bg-[#111620] border border-gray-800/80 rounded-2xl p-4 flex flex-col justify-between hover:border-gray-700 transition-colors">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[11px] font-semibold text-gray-400">{kpi.label}</span>
                <div className={`p-2 rounded-xl ${kpi.bg}`}>
                  <Icon size={16} className={kpi.color} />
                </div>
              </div>
              <div className="text-xl font-black text-white">{kpi.value}</div>
            </div>
          );
        })}
      </div>

      {/* EXPIRING TENANTS & AI RENEWAL ALERTS SECTION */}
      {stats?.expiring_tenants && stats.expiring_tenants.length > 0 && (
        <div className="bg-[#111620] border border-rose-900/40 rounded-3xl p-6 relative overflow-hidden">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-rose-500/20 text-rose-400 rounded-xl">
                <AlertTriangle size={18} />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white">Subscription Expiration & Renewal Alerts</h2>
                <p className="text-xs text-gray-400">Tenants with subscriptions expiring soon or locked due to non-payment</p>
              </div>
            </div>
            <span className="px-2.5 py-1 bg-rose-500/20 text-rose-300 border border-rose-500/30 rounded-lg text-xs font-bold">
              {stats.expiring_tenants.length} Action Needed
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-gray-800 text-gray-400 font-semibold">
                  <th className="pb-3">Tenant Organization</th>
                  <th className="pb-3">SaaS Plan</th>
                  <th className="pb-3">Expiration Date</th>
                  <th className="pb-3">Status</th>
                  <th className="pb-3">Last AI Reminder</th>
                  <th className="pb-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/60">
                {stats.expiring_tenants.map((t) => (
                  <tr key={t.tenant_id} className="hover:bg-gray-800/30 transition-colors">
                    <td className="py-3 font-bold text-white">
                      <div>{t.company_name}</div>
                      <div className="text-[10px] text-gray-400 font-normal">{t.email || t.slug}</div>
                    </td>
                    <td className="py-3 text-gray-300">{t.plan_name}</td>
                    <td className="py-3">
                      {t.subscription_ends_at ? new Date(t.subscription_ends_at).toLocaleDateString() : 'N/A'}
                    </td>
                    <td className="py-3">
                      {t.is_expired ? (
                        <span className="px-2 py-0.5 bg-red-500/20 text-red-300 border border-red-500/30 rounded text-[10px] font-black">
                          EXPIRED (LOCKED)
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded text-[10px] font-black">
                          Expires in {t.days_remaining}d
                        </span>
                      )}
                    </td>
                    <td className="py-3 text-gray-400 text-[11px]">
                      {t.reminder_sent_at ? new Date(t.reminder_sent_at).toLocaleString() : 'Not sent yet'}
                    </td>
                    <td className="py-3 text-right">
                      <button
                        onClick={() => {
                          setReminderModal(t);
                          setReminderMessage(
                            `Dear ${t.company_name} Team, your UniEx courier platform subscription expires on ${t.subscription_ends_at ? new Date(t.subscription_ends_at).toLocaleDateString() : 'soon'}. Please complete renewal to prevent portal lockout.`
                          );
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-[#090C10] rounded-xl text-xs font-bold transition-all"
                      >
                        <Send size={12} />
                        <span>Send AI Reminder</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tenant Resource & Activity Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-[#111620] border border-gray-800/80 rounded-3xl p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-sm font-bold text-white">Top Tenant Volume & Utilization</h2>
              <p className="text-xs text-gray-400">Real-time resource utilization across active courier tenants</p>
            </div>
            <Link href="/tenants" className="text-xs text-amber-400 hover:underline flex items-center gap-1">
              <span>View All</span>
              <ExternalLink size={12} />
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-gray-800 text-gray-400 font-semibold">
                  <th className="pb-3">Tenant</th>
                  <th className="pb-3">Status</th>
                  <th className="pb-3 text-right">Shipments</th>
                  <th className="pb-3 text-right">Users</th>
                  <th className="pb-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/60">
                {stats?.usage_by_tenant?.map((t) => (
                  <tr key={t.tenant_id} className="hover:bg-gray-800/20 transition-colors">
                    <td className="py-3.5 font-bold text-white">{t.company_name}</td>
                    <td className="py-3.5">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        t.status === 'active' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
                        t.status === 'expired' ? 'bg-red-500/10 text-red-400 border border-red-500/20' :
                        'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                      }`}>
                        {t.status.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-3.5 text-right font-mono text-gray-300">{t.shipments}</td>
                    <td className="py-3.5 text-right font-mono text-gray-300">{t.users}</td>
                    <td className="py-3.5 text-right">
                      <Link
                        href={`/tenants/${t.tenant_id}`}
                        className="text-amber-400 hover:text-amber-300 font-bold"
                      >
                        Manage →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Quick Config Links */}
        <div className="space-y-4">
          <div className="bg-[#111620] border border-gray-800/80 rounded-3xl p-6">
            <h3 className="text-sm font-bold text-white mb-4">Platform Control Hub</h3>
            <div className="space-y-3">
              <Link 
                href="/plans" 
                className="flex items-center justify-between p-3.5 bg-gray-800/40 hover:bg-gray-800 border border-gray-700/60 rounded-2xl transition-colors group"
              >
                <div>
                  <div className="text-xs font-bold text-white group-hover:text-amber-400 transition-colors">Plans & Pricing</div>
                  <div className="text-[10px] text-gray-400">Customize SaaS tiers & shipment quotas</div>
                </div>
                <span className="text-xs text-gray-400 font-black">→</span>
              </Link>

              <Link 
                href="/integrations" 
                className="flex items-center justify-between p-3.5 bg-gray-800/40 hover:bg-gray-800 border border-gray-700/60 rounded-2xl transition-colors group"
              >
                <div>
                  <div className="text-xs font-bold text-white group-hover:text-amber-400 transition-colors">Global Carrier & Payment APIs</div>
                  <div className="text-[10px] text-gray-400">FedEx, DHL, Razorpay API credentials</div>
                </div>
                <span className="text-xs text-gray-400 font-black">→</span>
              </Link>

              <Link 
                href="/features" 
                className="flex items-center justify-between p-3.5 bg-gray-800/40 hover:bg-gray-800 border border-gray-700/60 rounded-2xl transition-colors group"
              >
                <div>
                  <div className="text-xs font-bold text-white group-hover:text-amber-400 transition-colors">Feature Matrix</div>
                  <div className="text-[10px] text-gray-400">Configure feature flags per tenant</div>
                </div>
                <span className="text-xs text-gray-400 font-black">→</span>
              </Link>

              <Link 
                href="/system-health" 
                className="flex items-center justify-between p-3.5 bg-gray-800/40 hover:bg-gray-800 border border-gray-700/60 rounded-2xl transition-colors group"
              >
                <div>
                  <div className="text-xs font-bold text-white group-hover:text-amber-400 transition-colors">System Telemetry & Health</div>
                  <div className="text-[10px] text-gray-400">PostgreSQL 16 connection pool & latency</div>
                </div>
                <Server size={14} className="text-emerald-400" />
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* AI Reminder Modal */}
      {reminderModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#111620] border border-gray-800 rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Send AI Renewal Notice</h3>
              <button 
                onClick={() => setReminderModal(null)} 
                className="text-gray-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>
            
            <div className="text-xs text-gray-300">
              Dispatches automated renewal notification to <strong className="text-white">{reminderModal.company_name}</strong> via Email, WhatsApp, and In-App notification feed.
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">
                Notification Message
              </label>
              <textarea
                value={reminderMessage}
                onChange={(e) => setReminderMessage(e.target.value)}
                rows={4}
                className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setReminderModal(null)}
                className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-xl text-xs font-bold"
              >
                Cancel
              </button>
              <button
                onClick={handleSendReminder}
                disabled={sendingReminder}
                className="flex items-center gap-2 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-[#090C10] rounded-xl text-xs font-black transition-all"
              >
                <Send size={14} />
                <span>{sendingReminder ? 'Sending...' : 'Dispatch Now'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
