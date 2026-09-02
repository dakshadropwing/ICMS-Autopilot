'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { superadminApi, type TenantInfo } from '@uniex/api-client';
import {
  ArrowLeft, Building2, Mail, Phone, MapPin, Calendar, Users,
  Package, RefreshCw, AlertCircle, CheckCircle, Save
} from 'lucide-react';
import { TenantDomainManager } from './DomainManager';
import { TenantBrandingManager } from './BrandingManager';

export default function TenantDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user, loading, isLoggedIn } = useAuth();
  const tenantId = params.id as string;

  const [tenant, setTenant] = useState<TenantInfo | null>(null);
  const [dataLoading, setDataLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [impersonating, setImpersonating] = useState(false);
  const [exchangeCode, setExchangeCode] = useState('');

  const handleImpersonate = async () => {
    if (!tenant) return;
    setImpersonating(true);
    setError('');
    setExchangeCode('');
    try {
      const res = await superadminApi.impersonateTenant(tenant.id);
      setExchangeCode(res.exchange_code);
    } catch (err: any) {
      setError(err.message || 'Failed to generate impersonation code');
    } finally {
      setImpersonating(false);
    }
  };

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn || user?.role !== 'superadmin') {
      router.replace('/login');
      return;
    }

    loadTenant();
  }, [loading, isLoggedIn, user, router, tenantId]);

  const loadTenant = async () => {
    setDataLoading(true);
    try {
      const data = await superadminApi.getTenant(parseInt(tenantId));
      setTenant(data);
    } catch (err: any) {
      setError(err.message || 'Failed to load tenant');
    } finally {
      setDataLoading(false);
    }
  };

  const handleStatusUpdate = async (newStatus: string) => {
    if (!tenant) return;
    setSaving(true);
    setError('');
    setSuccess('');

    try {
      await superadminApi.updateTenantStatus(tenant.id, newStatus);
      setSuccess(`Tenant status updated to ${newStatus}`);
      loadTenant();
    } catch (err: any) {
      setError(err.message || 'Failed to update status');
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

  if (dataLoading) {
    return (
      <div className="space-y-6">
        <div className="h-12 bg-gray-800/30 rounded-lg animate-pulse" />
        <div className="h-96 bg-gray-800/30 rounded-lg animate-pulse" />
      </div>
    );
  }

  if (!tenant) {
    return (
      <div className="text-center py-12">
        <AlertCircle className="w-12 h-12 text-rose-400 mx-auto mb-3" />
        <p className="text-rose-300 mb-4">Tenant not found</p>
        <button
          onClick={() => router.back()}
          className="px-4 py-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-lg text-sm font-bold"
        >
          <ArrowLeft className="w-4 h-4 inline mr-2" />
          Go Back
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => router.back()}
          className="p-2 hover:bg-gray-800/50 rounded-lg transition-colors"
        >
          <ArrowLeft className="w-5 h-5 text-gray-400" />
        </button>
        <div>
          <h1 className="text-2xl font-black text-white">{tenant.company_name}</h1>
          <p className="text-sm text-gray-400">{tenant.slug}</p>
        </div>
      </div>

      {/* Alerts */}
      {error && (
        <div className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-lg flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-rose-400 mt-0.5" />
          <p className="text-sm text-rose-200">{error}</p>
        </div>
      )}
      {success && (
        <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-lg flex items-start gap-3">
          <CheckCircle className="w-5 h-5 text-emerald-400 mt-0.5" />
          <p className="text-sm text-emerald-200">{success}</p>
        </div>
      )}

      {/* Main Info Card */}
      <div className="p-6 rounded-lg border border-gray-800 bg-gray-800/30 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Contact Info */}
          <div className="space-y-4">
            <h2 className="font-bold text-white text-sm uppercase tracking-wider">Contact Information</h2>
            {tenant.email && (
              <div className="flex items-center gap-3">
                <Mail className="w-4 h-4 text-gray-500" />
                <div>
                  <p className="text-xs text-gray-400">Email</p>
                  <p className="text-sm text-white">{tenant.email}</p>
                </div>
              </div>
            )}
            {tenant.phone && (
              <div className="flex items-center gap-3">
                <Phone className="w-4 h-4 text-gray-500" />
                <div>
                  <p className="text-xs text-gray-400">Phone</p>
                  <p className="text-sm text-white">{tenant.phone}</p>
                </div>
              </div>
            )}
            {tenant.address && (
              <div className="flex items-center gap-3">
                <MapPin className="w-4 h-4 text-gray-500" />
                <div>
                  <p className="text-xs text-gray-400">Address</p>
                  <p className="text-sm text-white">{tenant.address}, {tenant.city}, {tenant.state}</p>
                </div>
              </div>
            )}
          </div>

          {/* Subscription Info */}
          <div className="space-y-4">
            <h2 className="font-bold text-white text-sm uppercase tracking-wider">Subscription</h2>
            <div className="flex items-center gap-3">
              <Calendar className="w-4 h-4 text-gray-500" />
              <div>
                <p className="text-xs text-gray-400">Plan</p>
                <p className="text-sm text-white">{tenant.plan_name || 'No plan'}</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Clock className="w-4 h-4 text-gray-500" />
              <div>
                <p className="text-xs text-gray-400">Activation Date</p>
                <p className="text-sm text-white">
                  {tenant.activation_date
                    ? new Date(tenant.activation_date).toLocaleDateString()
                    : 'Not activated'}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Stats */}
        <div className="pt-4 border-t border-gray-700 grid grid-cols-3 gap-4">
          <div>
            <p className="text-xs text-gray-400">Total Users</p>
            <p className="text-2xl font-bold text-white">{tenant.users_count}</p>
          </div>
          <div>
            <p className="text-xs text-gray-400">Shipments</p>
            <p className="text-2xl font-bold text-white">{tenant.shipments_count}</p>
          </div>
          <div>
            <p className="text-xs text-gray-400">Customers</p>
            <p className="text-2xl font-bold text-white">{tenant.customers_count}</p>
          </div>
        </div>
      </div>

      {/* Status Management */}
      <div className="p-6 rounded-lg border border-gray-800 bg-gray-800/30 space-y-4">
        <h2 className="font-bold text-white text-sm uppercase tracking-wider">Status Management</h2>
        <div className="flex items-center gap-3">
          <span className="text-gray-400">Current Status:</span>
          <span className="px-3 py-1 rounded-full text-sm font-bold bg-amber-500/20 text-amber-300">
            {tenant.status}
          </span>
        </div>
        <div className="flex flex-wrap gap-2 pt-4">
          {['active', 'trial', 'suspended'].map((status) => (
            <button
              key={status}
              onClick={() => handleStatusUpdate(status)}
              disabled={saving || tenant.status === status}
              className="px-4 py-2 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-sm font-bold transition-all disabled:opacity-50"
            >
              {saving && tenant.status !== status ? (
                <RefreshCw className="w-4 h-4 inline mr-1 animate-spin" />
              ) : null}
              Set to {status}
            </button>
          ))}
        </div>
      </div>

      {/* Branding and Domains */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <TenantDomainManager tenantId={tenant.id} />
        <TenantBrandingManager tenantId={tenant.id} />
      </div>

      {/* Impersonation */}
      <div className="p-6 rounded-lg border border-amber-500/30 bg-amber-500/5 space-y-4">
        <h2 className="font-bold text-amber-300 text-sm uppercase tracking-wider">Impersonate Tenant</h2>
        <p className="text-xs text-gray-400">
          Access this tenant's admin panel as a super admin for debugging and support purposes.
        </p>
        <button
          onClick={handleImpersonate}
          disabled={impersonating}
          className="px-4 py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/50 text-sm font-bold transition-all disabled:opacity-50"
        >
          {impersonating ? (
            <RefreshCw className="w-4 h-4 inline mr-1 animate-spin" />
          ) : null}
          Generate Impersonation Code
        </button>
        {exchangeCode && (
          <div className="mt-4 p-4 bg-amber-500/10 border border-amber-500/30 rounded-lg">
            <p className="text-sm text-amber-200 mb-2 font-bold">Impersonation Code Generated</p>
            <code className="block p-3 bg-gray-900 rounded text-amber-300 break-all select-all font-mono text-sm">
              {exchangeCode}
            </code>
            <p className="text-xs text-gray-400 mt-2">
              Use this code in the Tenant Admin login screen. It will expire in 5 minutes.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
