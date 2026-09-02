'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import { superadminApi, type TenantInfo } from '@uniex/api-client';
import {
  Sliders, RefreshCw, AlertCircle, CheckCircle, Search
} from 'lucide-react';

interface FeatureFlag {
  id?: number;
  feature_key: string;
  is_enabled: boolean;
  config?: string;
}

export default function FeaturesPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const router = useRouter();
  const [tenants, setTenants] = useState<TenantInfo[]>([]);
  const [selectedTenant, setSelectedTenant] = useState<number | null>(null);
  const [features, setFeatures] = useState<FeatureFlag[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn || user?.role !== 'superadmin') {
      router.replace('/login');
      return;
    }

    loadTenants();
  }, [loading, isLoggedIn, user, router]);

  const loadTenants = async () => {
    setDataLoading(true);
    try {
      const data = await superadminApi.listTenants();
      setTenants(data);
    } catch (err) {
      console.error('Failed to load tenants:', err);
    } finally {
      setDataLoading(false);
    }
  };

  const loadFeatures = async (tenantId: number) => {
    setDataLoading(true);
    try {
      const data = await superadminApi.listFeatures(tenantId);
      setFeatures(data);
    } catch (err) {
      console.error('Failed to load features:', err);
    } finally {
      setDataLoading(false);
    }
  };

  const handleTenantSelect = (tenantId: number) => {
    setSelectedTenant(tenantId);
    loadFeatures(tenantId);
    setSuccess('');
  };

  const handleToggle = async (featureKey: string, isEnabled: boolean) => {
    if (!selectedTenant) return;
    setSaving(true);

    try {
      await superadminApi.updateFeature(selectedTenant, {
        feature_key: featureKey,
        is_enabled: !isEnabled,
      });
      setSuccess(`${featureKey} updated`);
      loadFeatures(selectedTenant);
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      console.error('Failed to update feature:', err);
    } finally {
      setSaving(false);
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
      <div>
        <h1 className="text-2xl font-black text-white flex items-center gap-2">
          <Sliders className="w-7 h-7 text-amber-400" />
          Feature Flags
        </h1>
        <p className="text-gray-400 text-xs mt-1">Enable/disable features per tenant</p>
      </div>

      {/* Success Alert */}
      {success && (
        <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-lg flex items-start gap-3">
          <CheckCircle className="w-5 h-5 text-emerald-400 mt-0.5" />
          <p className="text-sm text-emerald-200">{success}</p>
        </div>
      )}

      {/* Tenant Selection */}
      <div className="p-6 rounded-lg border border-gray-800 bg-gray-800/30">
        <h2 className="font-bold text-white text-sm uppercase tracking-wider mb-4">
          Select Tenant
        </h2>
        <select
          value={selectedTenant || ''}
          onChange={(e) => handleTenantSelect(parseInt(e.target.value))}
          className="w-full px-4 py-3 rounded-lg bg-gray-800/50 border border-gray-700 text-white text-sm focus:outline-none focus:border-amber-500 transition-colors"
        >
          <option value="">Choose a tenant...</option>
          {tenants.map((tenant) => (
            <option key={tenant.id} value={tenant.id}>
              {tenant.company_name} ({tenant.status})
            </option>
          ))}
        </select>
      </div>

      {/* Features List */}
      {selectedTenant ? (
        dataLoading ? (
          <div className="space-y-3">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-16 bg-gray-800/30 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : features.length === 0 ? (
          <div className="text-center py-12 p-6 rounded-lg border border-gray-800 bg-gray-800/30">
            <AlertCircle className="w-12 h-12 text-gray-600 mx-auto mb-3" />
            <p className="text-gray-400">No features available for this tenant</p>
          </div>
        ) : (
          <div className="space-y-3">
            {features.map((feature) => (
              <div
                key={feature.feature_key}
                className="p-4 rounded-lg border border-gray-800 bg-gray-800/30 flex items-center justify-between hover:border-amber-500/30 transition-colors"
              >
                <div>
                  <h3 className="font-bold text-white">{feature.feature_key}</h3>
                  {feature.config && (
                    <p className="text-xs text-gray-400 mt-1">
                      Config: {feature.config}
                    </p>
                  )}
                </div>
                <button
                  onClick={() => handleToggle(feature.feature_key, feature.is_enabled)}
                  disabled={saving}
                  className={`relative inline-flex h-8 w-14 rounded-full transition-colors ${
                    feature.is_enabled ? 'bg-emerald-500' : 'bg-gray-700'
                  } ${saving ? 'opacity-50 cursor-not-allowed' : 'hover:shadow-lg'}`}
                >
                  <span
                    className={`inline-block h-7 w-7 transform rounded-full bg-white transition-transform ${
                      feature.is_enabled ? 'translate-x-6' : 'translate-x-0.5'
                    } mt-0.5`}
                  />
                </button>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="text-center py-12 p-6 rounded-lg border border-gray-800 bg-gray-800/30">
          <Sliders className="w-12 h-12 text-gray-600 mx-auto mb-3" />
          <p className="text-gray-400">Select a tenant to manage feature flags</p>
        </div>
      )}
    </div>
  );
}
