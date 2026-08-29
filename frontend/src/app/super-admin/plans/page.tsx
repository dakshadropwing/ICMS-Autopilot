'use client';

import React, { useEffect, useState } from 'react';
import { Layers, Plus, Edit2, Check, ShieldCheck, Zap } from 'lucide-react';
import { superadminApi, SaaSPlan } from '@/lib/api';

export default function PlansPage() {
  const [plans, setPlans] = useState<SaaSPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingPlan, setEditingPlan] = useState<SaaSPlan | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Form State
  const [form, setForm] = useState({
    name: '',
    code: '',
    price_monthly: 0,
    price_annual: 0,
    max_users: 10,
    max_shipments_per_month: 500,
    max_customers: 1000,
    features: '{}',
    is_active: true,
  });

  const loadPlans = () => {
    setLoading(true);
    superadminApi.listPlans()
      .then(setPlans)
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadPlans();
  }, []);

  const handleOpenEdit = (p: SaaSPlan) => {
    setEditingPlan(p);
    setForm({
      name: p.name,
      code: p.code,
      price_monthly: p.price_monthly,
      price_annual: p.price_annual,
      max_users: p.max_users,
      max_shipments_per_month: p.max_shipments_per_month,
      max_customers: p.max_customers,
      features: p.features || '{}',
      is_active: p.is_active,
    });
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editingPlan) {
        await superadminApi.updatePlan(editingPlan.id, form);
      } else {
        await superadminApi.createPlan(form);
      }
      setEditingPlan(null);
      setShowCreateModal(false);
      loadPlans();
    } catch (err: any) {
      alert(err.message || 'Failed to save plan');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight">SaaS Plans & Pricing</h1>
          <p className="text-gray-400 text-xs mt-1">Configure subscription tiers, shipment quotas, user seats, and feature entitlements</p>
        </div>
        <button
          onClick={() => {
            setEditingPlan(null);
            setForm({
              name: '',
              code: '',
              price_monthly: 1999,
              price_annual: 19999,
              max_users: 5,
              max_shipments_per_month: 250,
              max_customers: 500,
              features: '{"crm": true, "operations": true, "tracking": true}',
              is_active: true,
            });
            setShowCreateModal(true);
          }}
          className="flex items-center space-x-2 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-[#090C10] rounded-xl text-xs font-black transition-all shadow-lg shadow-amber-500/20"
        >
          <Plus size={16} />
          <span>Create Custom Plan</span>
        </button>
      </div>

      {/* Plans Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {loading ? (
          <div className="col-span-3 py-16 text-center text-gray-500 text-sm">Loading plans...</div>
        ) : plans.length === 0 ? (
          <div className="col-span-3 py-16 text-center text-gray-500 text-sm">No plans configured yet.</div>
        ) : (
          plans.map((p) => (
            <div 
              key={p.id}
              className={`bg-[#111620] rounded-3xl p-6 border transition-all flex flex-col justify-between relative overflow-hidden ${
                p.code === 'professional' ? 'border-amber-400/60 shadow-xl shadow-amber-500/5' : 'border-gray-800/80 hover:border-gray-700'
              }`}
            >
              {p.code === 'professional' && (
                <div className="absolute top-0 right-0 bg-amber-400 text-[#090C10] text-[9px] font-black uppercase px-3 py-1 rounded-bl-xl tracking-wider">
                  Popular
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="p-3 bg-amber-500/10 text-amber-400 rounded-2xl">
                    <Layers size={22} />
                  </div>
                  <button
                    onClick={() => handleOpenEdit(p)}
                    className="p-2 text-gray-400 hover:text-white hover:bg-gray-800 rounded-xl transition-colors"
                    title="Customize Plan"
                  >
                    <Edit2 size={16} />
                  </button>
                </div>

                <h3 className="text-lg font-black text-white">{p.name}</h3>
                <div className="text-[11px] font-mono text-gray-400 mb-4">{p.code}</div>

                <div className="mb-6">
                  <div className="text-3xl font-black text-white">
                    ₹{p.price_monthly.toLocaleString('en-IN')}
                    <span className="text-xs font-semibold text-gray-400"> / month</span>
                  </div>
                  <div className="text-xs text-amber-400 font-semibold mt-1">
                    ₹{p.price_annual.toLocaleString('en-IN')} billed annually
                  </div>
                </div>

                <div className="space-y-3 pt-4 border-t border-gray-800/80 text-xs">
                  <div className="flex items-center space-x-2 text-gray-300">
                    <Check size={14} className="text-emerald-400" />
                    <span>Up to <strong className="text-white">{p.max_users}</strong> team seats</span>
                  </div>
                  <div className="flex items-center space-x-2 text-gray-300">
                    <Check size={14} className="text-emerald-400" />
                    <span><strong className="text-white">{p.max_shipments_per_month}</strong> shipments / month</span>
                  </div>
                  <div className="flex items-center space-x-2 text-gray-300">
                    <Check size={14} className="text-emerald-400" />
                    <span><strong className="text-white">{p.max_customers}</strong> customer master records</span>
                  </div>
                  <div className="flex items-center space-x-2 text-gray-300">
                    <Check size={14} className="text-emerald-400" />
                    <span>Live Tracking & Operations Engine</span>
                  </div>
                </div>
              </div>

              <div className="mt-8 pt-4 border-t border-gray-800">
                <button
                  onClick={() => handleOpenEdit(p)}
                  className="w-full py-2.5 bg-gray-800 hover:bg-gray-700 text-white rounded-xl text-xs font-bold transition-colors"
                >
                  Edit & Customize Plan
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* EDIT / CREATE PLAN MODAL */}
      {(editingPlan || showCreateModal) && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#111620] border border-gray-800 rounded-3xl p-6 sm:p-8 max-w-xl w-full shadow-2xl space-y-6">
            <div className="flex items-center justify-between border-b border-gray-800 pb-4">
              <div>
                <h2 className="text-lg font-black text-white">
                  {editingPlan ? `Customize Plan: ${editingPlan.name}` : 'Create New SaaS Tier'}
                </h2>
                <p className="text-xs text-gray-400">Configure pricing, quota limits, and default entitlement JSON</p>
              </div>
              <button 
                onClick={() => { setEditingPlan(null); setShowCreateModal(false); }} 
                className="text-gray-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSavePlan} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Plan Name *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm(prev => ({ ...prev, name: e.target.value }))}
                    className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Plan Code *</label>
                  <input
                    type="text"
                    required
                    disabled={!!editingPlan}
                    value={form.code}
                    onChange={(e) => setForm(prev => ({ ...prev, code: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') }))}
                    className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs text-amber-300 font-mono disabled:opacity-50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Price Monthly (₹) *</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={form.price_monthly}
                    onChange={(e) => setForm(prev => ({ ...prev, price_monthly: parseFloat(e.target.value) || 0 }))}
                    className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Price Annual (₹) *</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={form.price_annual}
                    onChange={(e) => setForm(prev => ({ ...prev, price_annual: parseFloat(e.target.value) || 0 }))}
                    className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Max Users</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={form.max_users}
                    onChange={(e) => setForm(prev => ({ ...prev, max_users: parseInt(e.target.value) || 1 }))}
                    className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Shipments/Mo</label>
                  <input
                    type="number"
                    required
                    min={10}
                    value={form.max_shipments_per_month}
                    onChange={(e) => setForm(prev => ({ ...prev, max_shipments_per_month: parseInt(e.target.value) || 10 }))}
                    className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Max Customers</label>
                  <input
                    type="number"
                    required
                    min={50}
                    value={form.max_customers}
                    onChange={(e) => setForm(prev => ({ ...prev, max_customers: parseInt(e.target.value) || 50 }))}
                    className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs text-white"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">
                  Feature Configuration (JSON)
                </label>
                <textarea
                  rows={3}
                  value={form.features}
                  onChange={(e) => setForm(prev => ({ ...prev, features: e.target.value }))}
                  className="w-full bg-[#18202C] border border-gray-700 rounded-xl p-2.5 text-xs font-mono text-gray-300"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-gray-800">
                <button
                  type="button"
                  onClick={() => { setEditingPlan(null); setShowCreateModal(false); }}
                  className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-xl text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-[#090C10] rounded-xl text-xs font-black shadow-md shadow-amber-500/20"
                >
                  {submitting ? 'Saving...' : 'Save Plan Configuration'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
