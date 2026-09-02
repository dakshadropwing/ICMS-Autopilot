'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import { superadminApi, type SaaSPlan } from '@uniex/api-client';
import {
  CreditCard, Plus, RefreshCw, AlertCircle, CheckCircle, Edit2
} from 'lucide-react';

export default function PlansPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const router = useRouter();
  const [plans, setPlans] = useState<SaaSPlan[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn || user?.role !== 'superadmin') {
      router.replace('/login');
      return;
    }

    loadPlans();
  }, [loading, isLoggedIn, user, router]);

  const loadPlans = async () => {
    setDataLoading(true);
    try {
      const data = await superadminApi.listPlans();
      setPlans(data);
    } catch (err) {
      console.error('Failed to load plans:', err);
    } finally {
      setDataLoading(false);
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
            <CreditCard className="w-7 h-7 text-amber-400" />
            SaaS Plans & Pricing
          </h1>
          <p className="text-gray-400 text-xs mt-1">Manage subscription tiers and features</p>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="px-4 py-2.5 rounded-lg bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-[#0E131B] font-bold text-sm flex items-center gap-2 transition-all"
        >
          <Plus className="w-4 h-4" />
          Create Plan
        </button>
      </div>

      {/* Plans Grid */}
      {dataLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-96 bg-gray-800/30 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : plans.length === 0 ? (
        <div className="text-center py-12 p-6 rounded-lg border border-gray-800 bg-gray-800/30">
          <CreditCard className="w-12 h-12 text-gray-600 mx-auto mb-3" />
          <p className="text-gray-400 mb-4">No plans created yet</p>
          <button
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-lg text-sm font-bold"
          >
            <Plus className="w-4 h-4 inline mr-2" />
            Create Your First Plan
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {plans.map((plan) => (
            <div
              key={plan.id}
              className="p-6 rounded-lg border border-gray-800 bg-gray-800/30 hover:border-amber-500/50 transition-colors relative group"
            >
              {/* Status Badge */}
              <div className="absolute top-4 right-4">
                {plan.is_active ? (
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 flex items-center gap-1">
                    <CheckCircle className="w-3 h-3" />
                    Active
                  </span>
                ) : (
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-gray-500/20 text-gray-300">
                    Inactive
                  </span>
                )}
              </div>

              {/* Plan Name */}
              <h3 className="font-black text-white text-lg mb-2">{plan.name}</h3>
              <p className="text-xs text-gray-400 mb-4">Code: {plan.code}</p>

              {/* Pricing */}
              <div className="space-y-2 mb-6 pb-6 border-b border-gray-700">
                <div>
                  <p className="text-xs text-gray-400">Monthly</p>
                  <p className="text-2xl font-bold text-white">₹{plan.price_monthly.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-400">Annual</p>
                  <p className="text-lg font-bold text-amber-300">₹{plan.price_annual.toLocaleString()}</p>
                </div>
              </div>

              {/* Limits */}
              <div className="space-y-3 mb-6">
                <div className="flex justify-between items-center">
                  <span className="text-xs text-gray-400">Max Users</span>
                  <span className="text-sm font-bold text-white">{plan.max_users}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-xs text-gray-400">Shipments/Month</span>
                  <span className="text-sm font-bold text-white">{plan.max_shipments_per_month.toLocaleString()}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-xs text-gray-400">Max Customers</span>
                  <span className="text-sm font-bold text-white">{plan.max_customers.toLocaleString()}</span>
                </div>
              </div>

              {/* Action */}
              <button className="w-full px-4 py-2.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-sm font-bold transition-all flex items-center justify-center gap-2">
                <Edit2 className="w-4 h-4" />
                Edit Plan
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Info */}
      <div className="p-4 bg-blue-500/10 border border-blue-500/30 rounded-lg flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-blue-400 mt-0.5 flex-shrink-0" />
        <p className="text-sm text-blue-200">
          Plans define subscription tiers. When you create a tenant, assign one of these plans to set limits on users, shipments, and customers.
        </p>
      </div>
    </div>
  );
}
