'use client';

import React, { useEffect, useState, useCallback } from "react";
import { couponsApi, Coupon } from "@/lib/api";
import PageIntro from "./PageIntro";
import PortalModal from "./PortalModal";
import { IconChip, Tone } from "./crm/CrmDashboardPanels";
import { Plus, Save, Tag, X, Check, Copy, Percent, CheckCircle2, XCircle, TrendingUp } from "lucide-react";

export default function CouponsAdminSection() {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState('percentage');
  const [discountValue, setDiscountValue] = useState(10);
  const [minOrder, setMinOrder] = useState(0);
  const [maxDiscount, setMaxDiscount] = useState<number | ''>('');
  const [maxUses, setMaxUses] = useState<number | ''>('');
  const [maxUsesPerUser, setMaxUsesPerUser] = useState<number | ''>('');
  const [validFrom, setValidFrom] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [creating, setCreating] = useState(false);
  const [editingCoupon, setEditingCoupon] = useState<Coupon | null>(null);

  const loadCoupons = useCallback(() => {
    setLoading(true);
    couponsApi.adminList()
      .then(data => setCoupons(data))
      .catch(e => setMsg({ type: 'error', text: e.message }))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadCoupons();
  }, [loadCoupons]);

  const openCreateModal = () => {
    setEditingCoupon(null);
    setCode('');
    setDescription('');
    setDiscountType('percentage');
    setDiscountValue(10);
    setMinOrder(0);
    setMaxDiscount('');
    setMaxUses('');
    setMaxUsesPerUser('');
    setValidFrom('');
    setValidUntil('');
    setShowModal(true);
  };

  const openEditModal = (coupon: Coupon) => {
    setEditingCoupon(coupon);
    setCode(coupon.code);
    setDescription(coupon.description ?? '');
    setDiscountType(coupon.discount_type);
    setDiscountValue(coupon.discount_value);
    setMinOrder(coupon.min_order_amount ?? 0);
    setMaxDiscount(coupon.max_discount_amount ?? '');
    setMaxUses(coupon.max_uses ?? '');
    setMaxUsesPerUser(coupon.max_uses_per_user ?? '');
    setValidFrom(coupon.valid_from ? coupon.valid_from.split('T')[0] : '');
    setValidUntil(coupon.valid_until ? coupon.valid_until.split('T')[0] : '');
    setMsg(null);
    setShowModal(true);
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) {
      setMsg({ type: 'error', text: 'Coupon code is required.' });
      return;
    }
    if (discountValue <= 0) {
      setMsg({ type: 'error', text: 'Discount value must be greater than 0.' });
      return;
    }
    if (minOrder < 0) {
      setMsg({ type: 'error', text: 'Min order cannot be negative.' });
      return;
    }
    if (maxDiscount !== '' && Number(maxDiscount) < 0) {
      setMsg({ type: 'error', text: 'Max cap cannot be negative.' });
      return;
    }
    setCreating(true);
    setMsg(null);
    try {
      const payload: any = {
        description,
        discount_type: discountType,
        discount_value: Number(discountValue),
        min_order_amount: Math.max(0, Number(minOrder)),
        max_discount_amount: maxDiscount !== '' ? Math.max(0, Number(maxDiscount)) : null,
        max_uses: maxUses !== '' ? Math.max(1, Number(maxUses)) : null,
        max_uses_per_user: maxUsesPerUser !== '' ? Math.max(1, Number(maxUsesPerUser)) : null,
        valid_from: validFrom ? new Date(validFrom).toISOString() : null,
        valid_until: validUntil ? new Date(validUntil).toISOString() : null,
      };

      if (editingCoupon) {
        await couponsApi.adminUpdate(editingCoupon.id, payload);
        setMsg({ type: 'success', text: `Promo code ${editingCoupon.code} updated.` });
      } else {
        await couponsApi.adminCreate({
          code: code.trim().toUpperCase(),
          ...payload,
        });
        setMsg({ type: 'success', text: `Promo code ${code.toUpperCase()} created successfully!` });
      }
      setEditingCoupon(null);
      setShowModal(false);
      setCode('');
      setDescription('');
      setMinOrder(0);
      setMaxDiscount('');
      setMaxUses('');
      setMaxUsesPerUser('');
      setValidFrom('');
      setValidUntil('');
      loadCoupons();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Failed to create coupon.' });
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (coupon: Coupon) => {
    try {
      await couponsApi.adminUpdate(coupon.id, { is_active: !coupon.is_active });
      loadCoupons();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message });
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await couponsApi.adminDelete(id);
      setDeletingId(null);
      loadCoupons();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message });
      setDeletingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        icon={Tag}
        title="Coupons & Promo Codes"
        description="Create and manage promotional discount codes for marketing campaigns and referral offers, and toggle them active or inactive."
        stat={`${coupons.length} promo codes`}
      />

      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-[var(--text-primary)]">Coupons & Promo Codes Manager</h2>
          <p className="text-xs text-[var(--text-muted)] mt-1">Manage promotional discount codes for marketing campaigns and referral offers.</p>
        </div>
        <button
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white font-bold text-xs px-4 py-2.5 rounded-xl transition-all"
        >
          <Plus size={16} /> Create Promo Code
        </button>
      </div>

      <div className="@container">
        <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)] @3xl:grid-cols-4">
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-gradient-to-br from-fuchsia-800 to-fuchsia-700">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-white/80">Total Promo Codes</span>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/20 text-white">
                  <Tag size={16} aria-hidden="true" />
                </span>
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-white">
                {loading ? '—' : coupons.length}
              </span>
              <span className="mt-2 text-xs font-medium text-white/80">All discount codes</span>
            </div>
          </li>
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-emerald-50 dark:bg-emerald-500/10">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Active</span>
                <IconChip icon={CheckCircle2} tone="brand" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {loading ? '—' : coupons.filter((c) => c.is_active).length}
              </span>
              <span className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">Usable at checkout</span>
            </div>
          </li>
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-slate-50 dark:bg-slate-500/15 dark:bg-white/5">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Disabled</span>
                <IconChip icon={XCircle} tone="slate" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {loading ? '—' : coupons.filter((c) => !c.is_active).length}
              </span>
              <span className="mt-2 text-xs font-medium text-[var(--text-subtle)]">Not available</span>
            </div>
          </li>
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-sky-50 dark:bg-sky-500/10">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Total Redemptions</span>
                <IconChip icon={TrendingUp} tone="sky" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {loading ? '—' : coupons.reduce((acc, c) => acc + (c.usage_count || 0), 0).toLocaleString('en-IN')}
              </span>
              <span className="mt-2 text-xs font-medium text-sky-700 dark:text-sky-300">Times codes were used</span>
            </div>
          </li>
        </ul>
      </div>

      {msg && (
        <div className={`p-4 rounded-xl text-sm font-semibold ${msg.type === 'success' ? 'bg-green-50 dark:bg-green-500/10 text-green-700 dark:text-green-400 border border-green-200 dark:border-green-500/30' : 'bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-500/30'}`}>
          {msg.text}
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-[var(--text-muted)]">Loading coupons...</div>
      ) : coupons.length === 0 ? (
        <div className="premium-bezel p-10 text-center">
          <Tag size={32} className="mx-auto text-[var(--text-muted)] mb-3" />
          <h3 className="font-bold text-[var(--text-primary)] text-base">No active promo codes</h3>
          <p className="text-xs text-[var(--text-muted)] mt-1">Create discount codes to offer special rates for first-time customers or seasonal sales.</p>
          <button
            onClick={openCreateModal}
            className="mt-4 px-4 py-2 bg-[var(--brand-primary)] text-white text-xs font-bold rounded-xl"
          >
            Create first promo code
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {coupons.map(c => (
            <div key={c.id} className="premium-bezel p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono font-bold text-base text-[var(--brand-primary)] dark:text-emerald-300 bg-[var(--brand-light)] dark:bg-emerald-500/10 px-3 py-1 rounded-lg">
                    {c.code}
                  </span>
                  <button
                    onClick={() => handleToggleActive(c)}
                    className={`text-xs font-bold px-2.5 py-1 rounded-full ${c.is_active ? 'bg-green-100 dark:bg-green-500/15 text-green-700 dark:text-green-400' : 'bg-[var(--bg-surface-hover)] text-[var(--text-muted)]'}`}
                  >
                    {c.is_active ? 'Active' : 'Disabled'}
                  </button>
                </div>
                {c.description && <p className="text-xs text-[var(--text-secondary)] mt-1">{c.description}</p>}
                <div className="mt-3 text-xs space-y-1 text-[var(--text-muted)]">
                  <p><strong>Discount:</strong> {c.discount_type === 'percentage' ? `${c.discount_value}% OFF` : `₹${c.discount_value} OFF`}</p>
                  {c.min_order_amount > 0 && <p><strong>Min Order:</strong> ₹{c.min_order_amount}</p>}
                  {c.max_discount_amount && <p><strong>Max Cap:</strong> ₹{c.max_discount_amount}</p>}
                  <p><strong>Usage Limit:</strong> {c.usage_count} / {c.max_uses ? `${c.max_uses} max` : '∞'}</p>
                  {c.max_uses_per_user && <p><strong>Per Customer:</strong> {c.max_uses_per_user} max</p>}
                  <p>
                    <strong>Validity:</strong>{' '}
                    {c.valid_from ? new Date(c.valid_from).toLocaleDateString() : 'Immediate'}
                    {' → '}
                    {c.valid_until ? new Date(c.valid_until).toLocaleDateString() : 'No expiry'}
                  </p>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-gray-100 dark:border-white/10 flex justify-end gap-2">
                {deletingId !== c.id && (
                  <button
                    onClick={() => openEditModal(c)}
                    className="text-xs text-[var(--brand-hover)] font-semibold hover:underline"
                  >
                    Edit
                  </button>
                )}
                {deletingId === c.id ? (
                  <>
                    <button
                      onClick={() => setDeletingId(null)}
                      className="text-xs text-[var(--text-muted)] font-semibold hover:underline"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => handleDelete(c.id)}
                      className="text-xs bg-red-600 text-white font-bold px-3 py-1 rounded-lg hover:bg-red-700 transition-colors"
                    >
                      Confirm Delete
                    </button>
                  </>
                ) : (
                  <button
                    onClick={() => setDeletingId(c.id)}
                    className="text-xs text-red-600 font-semibold hover:underline"
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <PortalModal onClose={() => { setShowModal(false); setEditingCoupon(null); }}>
          <div className="bg-[var(--bg-card)] rounded-3xl p-6 w-full max-w-md shadow-2xl relative">
            <button onClick={() => setShowModal(false)} className="absolute top-4 right-4 text-[var(--text-muted)] hover:text-[var(--text-secondary)]">
              <X size={18} />
            </button>
            <h3 className="text-lg font-bold text-[var(--text-primary)] mb-1">{editingCoupon ? 'Edit Promo Code' : 'Create Promo Code'}</h3>
            <p className="text-xs text-[var(--text-muted)] mb-5">{editingCoupon ? 'Change the discount terms. The code itself cannot be renamed once issued.' : 'Set discount terms for marketing campaigns.'}</p>

            <form onSubmit={handleCreateCoupon} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Coupon Code *</label>
                <input
                  type="text"
                  placeholder="e.g. UNIEX10 or FREESHIP"
                  value={code}
                  onChange={e => setCode(e.target.value.toUpperCase())}
                  disabled={!!editingCoupon}
                  className="w-full border-2 border-[var(--border-soft)] rounded-xl px-4 py-2.5 text-sm font-mono font-bold disabled:opacity-60"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Description</label>
                <input
                  type="text"
                  placeholder="e.g. 10% discount for first booking"
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  className="w-full border-2 border-[var(--border-soft)] rounded-xl px-4 py-2.5 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Discount Type</label>
                  <select
                    value={discountType}
                    onChange={e => setDiscountType(e.target.value as 'percentage' | 'flat')}
                    className="w-full border-2 border-[var(--border-soft)] rounded-xl px-3 py-2 text-sm bg-[var(--bg-card)]"
                  >
                    <option value="percentage">Percentage (%)</option>
                    <option value="flat">Flat Amount (₹)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">
                    Value {discountType === 'percentage' ? '(%)' : '(₹)'} *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    placeholder={discountType === 'percentage' ? '10' : '250'}
                    value={discountValue}
                    onChange={e => {
                      const val = parseFloat(e.target.value);
                      setDiscountValue(isNaN(val) ? 0 : Math.max(0, val));
                    }}
                    className="w-full border-2 border-[var(--border-soft)] rounded-xl px-4 py-2 text-sm font-mono font-bold"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Min Order (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0"
                    value={minOrder}
                    onChange={e => {
                      const val = parseFloat(e.target.value);
                      setMinOrder(isNaN(val) ? 0 : Math.max(0, val));
                    }}
                    className="w-full border-2 border-[var(--border-soft)] rounded-xl px-3 py-2.5 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Max Cap (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Optional"
                    value={maxDiscount}
                    onChange={e => {
                      if (!e.target.value) {
                        setMaxDiscount('');
                      } else {
                        const val = parseFloat(e.target.value);
                        setMaxDiscount(isNaN(val) ? '' : Math.max(0, val));
                      }
                    }}
                    className="w-full border-2 border-[var(--border-soft)] rounded-xl px-3 py-2.5 text-sm font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Max Total Uses</label>
                  <input
                    type="number"
                    min="1"
                    placeholder="Unlimited"
                    value={maxUses}
                    onChange={e => {
                      if (!e.target.value) setMaxUses('');
                      else {
                        const val = parseInt(e.target.value, 10);
                        setMaxUses(isNaN(val) ? '' : Math.max(1, val));
                      }
                    }}
                    className="w-full border-2 border-[var(--border-soft)] rounded-xl px-3 py-2.5 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Max Per Customer</label>
                  <input
                    type="number"
                    min="1"
                    placeholder="Unlimited"
                    value={maxUsesPerUser}
                    onChange={e => {
                      if (!e.target.value) setMaxUsesPerUser('');
                      else {
                        const val = parseInt(e.target.value, 10);
                        setMaxUsesPerUser(isNaN(val) ? '' : Math.max(1, val));
                      }
                    }}
                    className="w-full border-2 border-[var(--border-soft)] rounded-xl px-3 py-2.5 text-sm font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Valid From (Start Date)</label>
                  <input
                    type="date"
                    value={validFrom}
                    onChange={e => setValidFrom(e.target.value)}
                    className="w-full border-2 border-[var(--border-soft)] rounded-xl px-3 py-2 text-sm bg-[var(--bg-card)] font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] uppercase mb-1">Valid Until (End Date)</label>
                  <input
                    type="date"
                    value={validUntil}
                    onChange={e => setValidUntil(e.target.value)}
                    className="w-full border-2 border-[var(--border-soft)] rounded-xl px-3 py-2 text-sm bg-[var(--bg-card)] font-semibold"
                  />
                </div>
              </div>

              <div className="pt-3 flex gap-3">
                <button
                  type="submit"
                  disabled={creating}
                  className="flex-1 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white font-bold py-3 rounded-xl text-sm"
                >
                  {creating ? (editingCoupon ? 'Saving...' : 'Creating...') : (editingCoupon ? 'Save Changes' : 'Create Promo Code')}
                </button>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-3 bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] font-semibold text-sm rounded-xl"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </PortalModal>
      )}
    </div>
  );
}