'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Loader2, Save, AlertCircle } from 'lucide-react';
import { superadminApi, type BillingSellerProfile } from '@/lib/api';

/** Same shape the server enforces. */
const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/;

const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur',
  'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana',
  'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry',
];

interface SellerForm {
  legal_name: string; gstin: string; address: string; state: string; pincode: string;
  email: string; phone: string; invoice_prefix: string; default_gst_rate: string;
}
interface TenantForm { legal_name: string; address: string; city: string; state: string; gst_number: string }

const emptySeller: SellerForm = { legal_name: '', gstin: '', address: '', state: '', pincode: '', email: '', phone: '', invoice_prefix: 'INV', default_gst_rate: '' };
const emptyTenant: TenantForm = { legal_name: '', address: '', city: '', state: '', gst_number: '' };

const labelStyle: React.CSSProperties = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 4 };
const errStyle: React.CSSProperties = { fontSize: 12, color: 'var(--error-text)', marginTop: 4 };

function Field({ label, required, error, hint, children }: { label: string; required?: boolean; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label style={labelStyle}>{label}{required && <span style={{ color: 'var(--error-text)' }}> *</span>}</label>
      {children}
      {error ? <div style={errStyle}>{error}</div> : hint ? <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 4 }}>{hint}</div> : null}
    </div>
  );
}

export default function BillingDetailsForm({
  tenantId,
  onReadyChange,
  onSaved,
}: {
  tenantId: number | null;
  /** True when every detail an invoice needs is on file. */
  onReadyChange: (ready: boolean) => void;
  onSaved?: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState('');
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState<BillingSellerProfile | null>(null);
  const [seller, setSeller] = useState<SellerForm>(emptySeller);
  const [tenant, setTenant] = useState<TenantForm>(emptyTenant);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState('');
  // Tenant address/state as stored on the server — readiness must not depend on unsaved edits.
  const [tenantOnFile, setTenantOnFile] = useState({ address: '', state: '' });

  const load = useCallback(async () => {
    setLoading(true); setLoadError('');
    try {
      const [p, t] = await Promise.all([
        superadminApi.getSellerProfile(),
        tenantId ? superadminApi.getTenant(tenantId) : Promise.resolve(null),
      ]);
      setProfile(p);
      setSeller({
        legal_name: p.legal_name ?? '', gstin: p.gstin ?? '', address: p.address ?? '', state: p.state ?? '',
        pincode: p.pincode ?? '', email: p.email ?? '', phone: p.phone ?? '', invoice_prefix: p.invoice_prefix || 'INV',
        default_gst_rate: p.default_gst_rate ?? '',
      });
      setTenant(t ? {
        legal_name: t.legal_name ?? '', address: t.address ?? '', city: t.city ?? '', state: t.state ?? '', gst_number: t.gst_number ?? '',
      } : emptyTenant);
      setTenantOnFile({ address: (t?.address ?? '').trim(), state: (t?.state ?? '').trim() });
    } catch (e: unknown) {
      setLoadError(e instanceof Error ? e.message : 'Could not load billing details');
    } finally { setLoading(false); }
  }, [tenantId]);

  useEffect(() => { load(); }, [load]);

  // What is still missing, judged from what is on file (not from unsaved edits).
  const sellerMissing = profile?.missing_for_invoicing ?? [];
  const tenantReady = tenantId == null || (!!tenantOnFile.address && !!tenantOnFile.state);
  const ready = !loading && !loadError && sellerMissing.length === 0 && tenantReady;
  useEffect(() => { onReadyChange(ready); }, [ready, onReadyChange]);
  useEffect(() => { if (!loading && !ready && !loadError) setOpen(true); }, [loading, ready, loadError]);

  const validate = () => {
    const e: Record<string, string> = {};
    if (!seller.legal_name.trim()) e.s_legal_name = 'Seller legal name is required';
    const gstin = seller.gstin.trim().toUpperCase();
    if (!gstin) e.s_gstin = 'Seller GSTIN is required';
    else if (!GSTIN_RE.test(gstin)) e.s_gstin = 'GSTIN must be 15 characters in the standard format';
    if (!seller.address.trim()) e.s_address = 'Seller address is required';
    if (!seller.state.trim()) e.s_state = 'Seller state is required';
    const rate = seller.default_gst_rate.trim();
    if (rate === '' || Number.isNaN(Number(rate))) e.s_rate = 'GST rate is required';
    else if (Number(rate) < 0 || Number(rate) > 100) e.s_rate = 'GST rate must be between 0 and 100';
    if (seller.invoice_prefix.trim() && !/^[A-Za-z0-9-]{1,12}$/.test(seller.invoice_prefix.trim())) e.s_prefix = 'Letters, digits and hyphens only (max 12)';
    if (seller.email.trim() && !/^\S+@\S+\.\S+$/.test(seller.email.trim())) e.s_email = 'Enter a valid email address';
    if (tenantId != null) {
      if (!tenant.address.trim()) e.t_address = 'Tenant address is required';
      if (!tenant.state.trim()) e.t_state = 'Tenant state is required';
      if (tenant.gst_number.trim() && !GSTIN_RE.test(tenant.gst_number.trim().toUpperCase())) e.t_gst = 'Tenant GSTIN must be 15 characters in the standard format';
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSave = async (ev?: React.SyntheticEvent) => {
    ev?.preventDefault();
    setSaved(''); setSaveError('');
    if (!validate()) return;
    setSaving(true);
    try {
      const updatedProfile = await superadminApi.saveSellerProfile({
        legal_name: seller.legal_name.trim(),
        gstin: seller.gstin.trim().toUpperCase(),
        address: seller.address.trim(),
        state: seller.state.trim(),
        pincode: seller.pincode.trim() || null,
        email: seller.email.trim() || null,
        phone: seller.phone.trim() || null,
        invoice_prefix: seller.invoice_prefix.trim() || 'INV',
        default_gst_rate: Number(seller.default_gst_rate),
      });
      setProfile(updatedProfile);
      if (tenantId != null) {
        await superadminApi.updateTenant(tenantId, {
          legal_name: tenant.legal_name.trim() || undefined,
          address: tenant.address.trim(),
          city: tenant.city.trim() || undefined,
          state: tenant.state.trim(),
          gst_number: tenant.gst_number.trim().toUpperCase() || undefined,
        } as never);
        setTenantOnFile({ address: tenant.address.trim(), state: tenant.state.trim() });
      }
      setSaved('Billing details saved. You can issue the invoice now.');
      onSaved?.();
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : 'Could not save the billing details');
    } finally { setSaving(false); }
  };

  const set = <K extends keyof SellerForm>(k: K, v: SellerForm[K]) => setSeller(s => ({ ...s, [k]: v }));
  const setT = <K extends keyof TenantForm>(k: K, v: TenantForm[K]) => setTenant(s => ({ ...s, [k]: v }));
  const inv = (key: string) => errors[key] ? { borderColor: 'var(--error-text)' } : undefined;

  return (
    <div className="panel" style={{ background: 'var(--surface-subtle)' }}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '12px 16px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left' }}
        aria-expanded={open}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, color: 'var(--text-1)' }}>
          {loading ? <Loader2 size={14} className="animate-spin" /> : ready
            ? <CheckCircle2 size={15} style={{ color: 'var(--success-text)' }} />
            : <AlertCircle size={15} style={{ color: 'var(--warning-text)' }} />}
          Billing details
          <span style={{ fontWeight: 500, color: ready ? 'var(--success-text)' : 'var(--warning-text)' }}>
            {loading ? 'loading…' : ready ? 'complete' : 'required before an invoice can be issued'}
          </span>
        </span>
        {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      </button>

      {open && (
        // Not a <form>: this panel sits inside the invoice drawer's own form, and forms cannot nest.
        // Enter inside these fields must not issue the invoice, so it is swallowed here.
        <div
          style={{ padding: '0 16px 16px', display: 'flex', flexDirection: 'column', gap: 14 }}
          onKeyDown={e => {
            if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') e.preventDefault();
          }}
        >
          {loadError && <div style={errStyle}>{loadError} <button type="button" className="btn btn-ghost btn-sm" onClick={load}>Retry</button></div>}

          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Seller (your company)</div>
          <Field label="Seller legal name" required error={errors.s_legal_name}>
            <input className="input" style={inv('s_legal_name')} value={seller.legal_name} onChange={e => set('legal_name', e.target.value)} maxLength={200} />
          </Field>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="Seller GSTIN" required error={errors.s_gstin} hint="15 characters, as on your GST certificate">
              <input className="input" style={{ ...inv('s_gstin'), textTransform: 'uppercase', fontFamily: 'monospace' }} value={seller.gstin} onChange={e => set('gstin', e.target.value.toUpperCase())} maxLength={15} />
            </Field>
            <Field label="GST rate (%)" required error={errors.s_rate} hint="Applied to invoices when issued">
              <input className="input" style={inv('s_rate')} type="number" min={0} max={100} step="0.01" inputMode="decimal" value={seller.default_gst_rate} onChange={e => set('default_gst_rate', e.target.value)} />
            </Field>
          </div>
          <Field label="Seller address" required error={errors.s_address}>
            <textarea className="input" style={{ ...inv('s_address'), resize: 'vertical' }} rows={2} value={seller.address} onChange={e => set('address', e.target.value)} maxLength={1000} />
          </Field>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="Seller state" required error={errors.s_state} hint="Decides whether CGST/SGST or IGST applies">
              <input className="input" style={inv('s_state')} list="billing-states" value={seller.state} onChange={e => set('state', e.target.value)} maxLength={100} />
            </Field>
            <Field label="Pincode" error={errors.s_pincode}>
              <input className="input" value={seller.pincode} onChange={e => set('pincode', e.target.value.replace(/[^\d]/g, ''))} maxLength={12} inputMode="numeric" />
            </Field>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
            <Field label="Invoice prefix" error={errors.s_prefix}>
              <input className="input" style={inv('s_prefix')} value={seller.invoice_prefix} onChange={e => set('invoice_prefix', e.target.value)} maxLength={12} />
            </Field>
            <Field label="Billing email" error={errors.s_email}>
              <input className="input" style={inv('s_email')} type="email" value={seller.email} onChange={e => set('email', e.target.value)} maxLength={200} />
            </Field>
            <Field label="Phone">
              <input className="input" value={seller.phone} onChange={e => set('phone', e.target.value)} maxLength={40} />
            </Field>
          </div>

          {tenantId != null && (
            <>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em', paddingTop: 4, borderTop: '1px solid var(--border)' }}>Tenant being invoiced</div>
              <Field label="Tenant legal name" hint="Falls back to the company name when blank">
                <input className="input" value={tenant.legal_name} onChange={e => setT('legal_name', e.target.value)} maxLength={255} />
              </Field>
              <Field label="Tenant address" required error={errors.t_address}>
                <textarea className="input" style={{ ...inv('t_address'), resize: 'vertical' }} rows={2} value={tenant.address} onChange={e => setT('address', e.target.value)} maxLength={500} />
              </Field>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <Field label="Tenant city">
                  <input className="input" value={tenant.city} onChange={e => setT('city', e.target.value)} />
                </Field>
                <Field label="Tenant state" required error={errors.t_state}>
                  <input className="input" style={inv('t_state')} list="billing-states" value={tenant.state} onChange={e => setT('state', e.target.value)} />
                </Field>
              </div>
              <Field label="Tenant GSTIN (optional)" error={errors.t_gst}>
                <input className="input" style={{ ...inv('t_gst'), textTransform: 'uppercase', fontFamily: 'monospace' }} value={tenant.gst_number} onChange={e => setT('gst_number', e.target.value.toUpperCase())} maxLength={15} />
              </Field>
            </>
          )}

          <datalist id="billing-states">{INDIAN_STATES.map(s => <option key={s} value={s} />)}</datalist>

          {saveError && <div role="alert" style={errStyle}>{saveError}</div>}
          {saved && <div role="status" style={{ fontSize: 12, color: 'var(--success-text)', fontWeight: 600 }}>{saved}</div>}

          <button type="button" onClick={handleSave} disabled={saving || loading} className="btn btn-primary justify-center">
            {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
            {saving ? 'Saving…' : 'Save billing details'}
          </button>
        </div>
      )}
    </div>
  );
}
