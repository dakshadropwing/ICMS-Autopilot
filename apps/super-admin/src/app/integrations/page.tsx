'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import { superadminApi, type GlobalIntegrationItem } from '@uniex/api-client';
import {
  Radio, RefreshCw, AlertCircle, CheckCircle, Edit2, AlertTriangle
} from 'lucide-react';

export default function IntegrationsPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const router = useRouter();
  const [integrations, setIntegrations] = useState<GlobalIntegrationItem[]>([]);
  const [dataLoading, setDataLoading] = useState(true);

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn || user?.role !== 'superadmin') {
      router.replace('/login');
      return;
    }

    loadIntegrations();
  }, [loading, isLoggedIn, user, router]);

  const loadIntegrations = async () => {
    setDataLoading(true);
    try {
      const data = await superadminApi.listIntegrations();
      setIntegrations(data);
    } catch (err) {
      console.error('Failed to load integrations:', err);
    } finally {
      setDataLoading(false);
    }
  };

  const statusIcon = (credentialStatus: string) => {
    switch (credentialStatus) {
      case 'LIVE':
        return <CheckCircle className="w-5 h-5 text-emerald-400" />;
      case 'IMPLEMENTED':
        return <AlertCircle className="w-5 h-5 text-blue-400" />;
      case 'CREDENTIAL_REQUIRED':
        return <AlertTriangle className="w-5 h-5 text-amber-400" />;
      default:
        return <AlertCircle className="w-5 h-5 text-gray-400" />;
    }
  };

  const statusBg = (credentialStatus: string) => {
    switch (credentialStatus) {
      case 'LIVE':
        return 'bg-emerald-500/10 text-emerald-300';
      case 'IMPLEMENTED':
        return 'bg-blue-500/10 text-blue-300';
      case 'CREDENTIAL_REQUIRED':
        return 'bg-amber-500/10 text-amber-300';
      default:
        return 'bg-gray-500/10 text-gray-300';
    }
  };

  if (loading || !isLoggedIn || user?.role !== 'superadmin') {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <RefreshCw className="animate-spin text-amber-400" size={32} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white flex items-center gap-2">
            <Radio className="w-7 h-7 text-amber-400" />
            Global Integrations
          </h1>
          <p className="text-gray-400 text-xs mt-1">Manage payment gateways and carrier APIs</p>
        </div>
        <button
          onClick={loadIntegrations}
          disabled={dataLoading}
          className="px-4 py-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-lg text-sm font-bold transition-all disabled:opacity-50"
        >
          <RefreshCw className="w-4 h-4 inline mr-2" />
          Refresh
        </button>
      </div>

      {/* Integrations Grid */}
      {dataLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="h-40 bg-gray-800/30 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : integrations.length === 0 ? (
        <div className="text-center py-12 p-6 rounded-lg border border-gray-800 bg-gray-800/30">
          <Radio className="w-12 h-12 text-gray-600 mx-auto mb-3" />
          <p className="text-gray-400">No integrations available</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {integrations.map((integration) => (
            <div
              key={integration.provider_code}
              className="p-6 rounded-lg border border-gray-800 bg-gray-800/30 hover:border-amber-500/30 transition-colors"
            >
              {/* Header */}
              <div className="flex items-start justify-between mb-4">
                <div>
                  <h3 className="font-bold text-white">{integration.name}</h3>
                  <p className="text-xs text-gray-400 mt-0.5">{integration.provider_code}</p>
                </div>
                <div className="flex-shrink-0">
                  {statusIcon(integration.credential_status)}
                </div>
              </div>

              {/* Status Badge */}
              <div className="mb-4">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${statusBg(
                    integration.credential_status
                  )}`}
                >
                  {integration.credential_status}
                </span>
              </div>

              {/* Info */}
              <div className="space-y-2 mb-4 text-xs">
                <div>
                  <p className="text-gray-400">Category</p>
                  <p className="text-white">{integration.category}</p>
                </div>
                <div>
                  <p className="text-gray-400">Environment</p>
                  <p className="text-white">{integration.environment}</p>
                </div>
                {integration.supported_services && (
                  <div>
                    <p className="text-gray-400">Services</p>
                    <p className="text-white truncate">{integration.supported_services}</p>
                  </div>
                )}
              </div>

              {/* Actions */}
              <button className="w-full px-3 py-2 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-bold transition-all flex items-center justify-center gap-2">
                <Edit2 className="w-3 h-3" />
                Configure
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Info */}
      <div className="p-4 bg-blue-500/10 border border-blue-500/30 rounded-lg flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-blue-400 mt-0.5 flex-shrink-0" />
        <p className="text-sm text-blue-200">
          Manage global integrations here. Credentials are required for CREDENTIAL_REQUIRED status integrations. Test connections before enabling for production.
        </p>
      </div>
    </div>
  );
}
