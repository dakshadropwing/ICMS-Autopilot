'use client';

/**
 * Hub Manager console — a dedicated, RBAC-gated section for the hub_manager
 * role, separate from the desktop admin shell. A hub_manager only ever has
 * one hub, so this skips the /hubs list entirely and goes straight to their
 * own hub's workspace (staff roster + shipments), reusing the same
 * HubWorkspace component admin/superadmin use from inside (portal)/hubs/[id].
 *
 * Deliberately its own top-level route (outside the (portal) route group,
 * mirroring apps/admin/src/app/delivery/page.tsx for field roles) rather
 * than folded into the general admin sidebar: a hub_manager should land in
 * their own section on login, not have to navigate a sidebar full of links
 * that 403 for them.
 */

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Building2, LogOut, RefreshCw, AlertCircle, MapPin, Phone } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { hubsApi, HubDetailOut } from '@/lib/api';
import HubWorkspace from '@/components/hub/HubWorkspace';

export default function HubConsolePage() {
  const { user, loading: authLoading, isLoggedIn, logout } = useAuth();
  const router = useRouter();

  const [hub, setHub] = useState<HubDetailOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const hubs = await hubsApi.list();
      if (!hubs.length) {
        setError('No hub is assigned to your account yet. Contact an administrator.');
        setHub(null);
        return;
      }
      const detail = await hubsApi.get(hubs[0].id);
      setHub(detail);
    } catch (err: any) {
      setError(err?.message || 'Failed to load your hub.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!isLoggedIn) {
      router.replace('/login');
      return;
    }
    if (user && user.role !== 'hub_manager') {
      router.replace('/');
      return;
    }
    load();
  }, [authLoading, isLoggedIn, user, router, load]);

  if (authLoading || !isLoggedIn) return null;

  return (
    <div className="min-h-screen bg-[#F4F6F9]">
      <header className="bg-[#0f1120] text-white px-6 py-4 sticky top-0 z-30 shadow-lg">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 bg-[var(--brand-primary)] rounded-lg flex items-center justify-center flex-shrink-0">
              <Building2 size={18} strokeWidth={2.5} />
            </div>
            <div className="min-w-0">
              <div className="font-bold leading-none truncate">Hub Console</div>
              <div className="text-[11px] text-gray-400 font-medium mt-1 leading-none truncate">
                {user?.full_name ?? user?.email} · Hub Manager
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            <button
              onClick={load}
              disabled={loading}
              className="p-2 text-gray-400 hover:text-white disabled:opacity-50 transition-colors"
              aria-label="Refresh"
            >
              <RefreshCw size={17} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              onClick={logout}
              className="p-2 text-gray-400 hover:text-white transition-colors"
              aria-label="Log out"
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-6">
        {loading && !hub && (
          <div className="py-16 text-center text-slate-400">Loading your hub…</div>
        )}

        {error && !hub && (
          <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-red-50 text-red-700 text-sm">
            <AlertCircle size={16} /> {error}
          </div>
        )}

        {hub && (
          <>
            <div className="mb-5 flex items-start justify-between gap-4 flex-wrap">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-xl font-extrabold tracking-tight text-slate-900">{hub.name}</h1>
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold ${hub.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                    {hub.is_active ? 'Active' : 'Inactive'}
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-500 flex items-center gap-1.5">
                  <MapPin size={13} />
                  {[hub.address, hub.city, hub.state].filter(Boolean).join(', ') || 'No address on file'}
                </p>
              </div>
              {hub.phone && (
                <p className="text-sm text-slate-500 flex items-center gap-1.5">
                  <Phone size={13} /> {hub.phone}
                </p>
              )}
            </div>

            {error && (
              <div className="mb-4 flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 text-red-700 text-sm">
                <AlertCircle size={14} /> {error}
              </div>
            )}

            <HubWorkspace hub={hub} canManageStaff onRefresh={load} />
          </>
        )}
      </main>
    </div>
  );
}
