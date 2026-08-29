'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { 
  ShieldCheck, 
  Building2, 
  Users, 
  Activity, 
  CreditCard, 
  Sliders, 
  History, 
  RefreshCw,
  Search,
  CheckCircle,
  AlertTriangle,
  Plus
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

interface Tenant {
  id: number;
  name: string;
  slug: string;
  plan_tier: string;
  is_active: boolean;
  user_count: number;
}

export default function SuperAdminPage() {
  const { user, token } = useAuth();
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const fetchSuperAdminData = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/superadmin/tenants', {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (res.ok) {
        const data = await res.json();
        setTenants(data);
      } else {
        // Fallback demo data
        setTenants([
          { id: 1, name: 'UniEx Global Direct', slug: 'uniex-primary', plan_tier: 'enterprise', is_active: true, user_count: 24 },
          { id: 2, name: 'Apex Courier Partners', slug: 'apex-express', plan_tier: 'pro', is_active: true, user_count: 8 },
          { id: 3, name: 'EuroFreight Logistics', slug: 'euro-freight', plan_tier: 'starter', is_active: false, user_count: 3 },
        ]);
      }
    } catch (e) {
      console.error(e);
      setTenants([
        { id: 1, name: 'UniEx Global Direct', slug: 'uniex-primary', plan_tier: 'enterprise', is_active: true, user_count: 24 },
        { id: 2, name: 'Apex Courier Partners', slug: 'apex-express', plan_tier: 'pro', is_active: true, user_count: 8 }
      ]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSuperAdminData();
  }, [token]);

  const filteredTenants = tenants.filter(t => 
    t.name.toLowerCase().includes(search.toLowerCase()) || 
    t.slug.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-[#071709] text-white selection:bg-amber-400 selection:text-black">
      {/* Top Navbar */}
      <header className="border-b border-emerald-900/60 bg-[#0B230E]/80 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-amber-400/10 border border-amber-400/30 rounded-xl text-amber-400">
              <ShieldCheck size={26} />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
                Super Admin Tower
                <span className="bg-amber-400/20 border border-amber-400/30 text-amber-300 text-[10px] uppercase font-bold px-2 py-0.5 rounded-full">
                  Root Platform
                </span>
              </h1>
              <p className="text-xs text-emerald-200/70">
                Superuser: <span className="font-semibold text-white">{user?.full_name || 'Superadmin'}</span> ({user?.email || 'admin@uniex.in'})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={fetchSuperAdminData}
              className="p-2 bg-emerald-900/50 hover:bg-emerald-800/80 border border-emerald-700/40 rounded-xl text-emerald-200 text-xs font-semibold flex items-center gap-1.5 transition-all"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Sync
            </button>
            <Link
              href="/super-admin"
              className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-black font-extrabold rounded-xl text-xs transition-all shadow-md flex items-center gap-1.5"
            >
              <ShieldCheck size={14} /> Full Super Admin Console
            </Link>
            <Link
              href="/admin-pickup-executive"
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition-all shadow-md"
            >
              Admin & Pickup Console
            </Link>
          </div>
        </div>

        {/* Sub-Navigation Strip */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center gap-2 overflow-x-auto border-t border-emerald-900/40 text-xs font-semibold">
          <Link href="/super-admin/tenants" className="px-3 py-1.5 rounded-lg bg-emerald-900/40 hover:bg-emerald-800/60 text-emerald-200 hover:text-white transition-all">
            🏢 Tenants Directory
          </Link>
          <Link href="/super-admin/plans" className="px-3 py-1.5 rounded-lg bg-emerald-900/40 hover:bg-emerald-800/60 text-emerald-200 hover:text-white transition-all">
            💳 SaaS Plans & Pricing
          </Link>
          <Link href="/super-admin/integrations" className="px-3 py-1.5 rounded-lg bg-emerald-900/40 hover:bg-emerald-800/60 text-emerald-200 hover:text-white transition-all">
            🔌 Global Integrations (FedEx/DHL/UPS)
          </Link>
          <Link href="/super-admin/features" className="px-3 py-1.5 rounded-lg bg-emerald-900/40 hover:bg-emerald-800/60 text-emerald-200 hover:text-white transition-all">
            🚩 Feature Flags
          </Link>
          <Link href="/super-admin/system-health" className="px-3 py-1.5 rounded-lg bg-emerald-900/40 hover:bg-emerald-800/60 text-emerald-200 hover:text-white transition-all">
            💚 System Health Telemetry
          </Link>
          <Link href="/super-admin/audit-logs" className="px-3 py-1.5 rounded-lg bg-emerald-900/40 hover:bg-emerald-800/60 text-emerald-200 hover:text-white transition-all">
            📜 Audit Logs
          </Link>
        </div>
      </header>

      {/* Main Body */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        
        {/* KPI Banner */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="bg-[#0D2E11] border border-emerald-800/50 p-5 rounded-2xl flex items-center justify-between shadow-lg">
            <div>
              <p className="text-xs font-bold text-emerald-400 uppercase tracking-wider">Active Tenants</p>
              <h3 className="text-2xl font-black text-white mt-1">{tenants.filter(t => t.is_active).length}</h3>
            </div>
            <div className="p-3 bg-emerald-500/10 text-emerald-400 rounded-xl">
              <Building2 size={24} />
            </div>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="bg-[#0D2E11] border border-emerald-800/50 p-5 rounded-2xl flex items-center justify-between shadow-lg">
            <div>
              <p className="text-xs font-bold text-amber-400 uppercase tracking-wider">Platform Users</p>
              <h3 className="text-2xl font-black text-white mt-1">
                {tenants.reduce((acc, curr) => acc + (curr.user_count || 0), 0)}
              </h3>
            </div>
            <div className="p-3 bg-amber-500/10 text-amber-400 rounded-xl">
              <Users size={24} />
            </div>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="bg-[#0D2E11] border border-emerald-800/50 p-5 rounded-2xl flex items-center justify-between shadow-lg">
            <div>
              <p className="text-xs font-bold text-blue-400 uppercase tracking-wider">System Status</p>
              <h3 className="text-lg font-black text-emerald-400 mt-1 flex items-center gap-1.5">
                <CheckCircle size={18} /> 99.98% Operational
              </h3>
            </div>
            <div className="p-3 bg-blue-500/10 text-blue-400 rounded-xl">
              <Activity size={24} />
            </div>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} className="bg-[#0D2E11] border border-emerald-800/50 p-5 rounded-2xl flex items-center justify-between shadow-lg">
            <div>
              <p className="text-xs font-bold text-purple-400 uppercase tracking-wider">Global Roles</p>
              <h3 className="text-sm font-semibold text-gray-200 mt-1">Superadmin, Admin, Pickup Exec, Customer</h3>
            </div>
            <div className="p-3 bg-purple-500/10 text-purple-400 rounded-xl">
              <ShieldCheck size={24} />
            </div>
          </motion.div>
        </div>

        {/* Tenant Table Controls */}
        <div className="bg-[#0B230E] border border-emerald-800/60 p-6 rounded-2xl shadow-lg space-y-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Building2 size={20} className="text-amber-400" /> Platform Tenants & Organizations
              </h2>
              <p className="text-xs text-emerald-200/60 mt-0.5">Manage root organization accounts, plan tiers, and global access permissions.</p>
            </div>

            <div className="flex items-center gap-3 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-64">
                <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="Filter organizations..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 border border-emerald-800/80 rounded-xl text-xs font-medium bg-[#071709] text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto border border-emerald-800/40 rounded-xl">
            <table className="w-full text-left text-xs text-emerald-100">
              <thead className="bg-[#071709] border-b border-emerald-800/60 text-emerald-400 font-bold uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3">Tenant Name</th>
                  <th className="px-4 py-3">Slug</th>
                  <th className="px-4 py-3">Plan Tier</th>
                  <th className="px-4 py-3">Users</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-900/40">
                {filteredTenants.map(t => (
                  <tr key={t.id} className="hover:bg-emerald-900/20 transition-colors">
                    <td className="px-4 py-3.5 font-bold text-white">{t.name}</td>
                    <td className="px-4 py-3.5 font-mono text-emerald-300">{t.slug}</td>
                    <td className="px-4 py-3.5">
                      <span className="bg-amber-400/10 border border-amber-400/30 text-amber-300 text-[10px] font-bold px-2 py-0.5 rounded-md uppercase">
                        {t.plan_tier}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-white">{t.user_count}</td>
                    <td className="px-4 py-3.5">
                      <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        t.is_active ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'bg-red-500/20 text-red-300 border border-red-500/40'
                      }`}>
                        {t.is_active ? <CheckCircle size={10} /> : <AlertTriangle size={10} />}
                        {t.is_active ? 'Active' : 'Suspended'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <button className="text-xs font-bold text-amber-400 hover:text-amber-300 underline">
                        Manage Tenant
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

      </main>
    </div>
  );
}
