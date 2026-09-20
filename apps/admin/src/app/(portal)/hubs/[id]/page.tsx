'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { hubsApi, HubDetailOut } from '@/lib/api';
import { Building2, ArrowLeft, RefreshCw, AlertCircle } from 'lucide-react';
import PageIntro from '../../components/PageIntro';
import HubWorkspace from '@/components/hub/HubWorkspace';

const CAN_MANAGE_ROLES = ['admin', 'superadmin', 'hub_manager'];

export default function HubDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const hubId = parseInt(params.id as string, 10);

  const [hub, setHub] = useState<HubDetailOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const canManageStaff = !!user && CAN_MANAGE_ROLES.includes(user.role);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await hubsApi.get(hubId);
      setHub(data);
    } catch (err: any) {
      setError(err?.message || 'Failed to load hub.');
    } finally {
      setLoading(false);
    }
  }, [hubId]);

  useEffect(() => {
    if (hubId) load();
  }, [hubId, load]);

  if (loading && !hub) {
    return <div className="p-8 text-center text-slate-400">Loading hub…</div>;
  }

  if (!hub) {
    return (
      <div className="p-8 text-center">
        {error && <div className="text-red-600 text-sm mb-3">{error}</div>}
        <button onClick={() => router.push('/hubs')} className="text-sm text-emerald-700 font-semibold cursor-pointer">
          ← Back to Hubs
        </button>
      </div>
    );
  }

  return (
    <div>
      <button
        onClick={() => router.push('/hubs')}
        className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
      >
        <ArrowLeft size={14} /> All Hubs
      </button>

      <PageIntro
        icon={Building2}
        title={hub.name}
        description={[hub.address, hub.city, hub.state].filter(Boolean).join(', ') || 'No address on file'}
        stat={hub.is_active ? 'Active' : 'Inactive'}
        actions={
          <button
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 cursor-pointer"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        }
      />

      {error && (
        <div className="mb-4 flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 text-red-700 text-sm">
          <AlertCircle size={14} /> {error}
        </div>
      )}

      <HubWorkspace hub={hub} canManageStaff={canManageStaff} onRefresh={load} />
    </div>
  );
}
