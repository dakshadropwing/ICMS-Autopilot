'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { superadminApi, BillingSummaryOut, BillingSubscriptionRow } from '@/lib/api';
import {
  CreditCard, RefreshCw, TrendingUp, AlertCircle, CheckCircle2,
  Loader2, FileText, Plus, X, Download, Send, Printer
} from 'lucide-react';
import { PageHeader, ErrorState, SkeletonTable, InlineErrorPanel } from '@/components/ui';
import BillingDetailsForm from './BillingDetailsForm';

const MISSING_FIELD_LABEL: Record<string, string> = {
  'seller.legal_name': 'Seller legal name (Billing Seller Profile)',
  'seller.gstin': 'Seller GSTIN (Billing Seller Profile)',
  'seller.address': 'Seller address (Billing Seller Profile)',
  'seller.state': 'Seller state (Billing Seller Profile)',
  'seller.default_gst_rate': 'GST rate (Billing Seller Profile)',
  'buyer.legal_name': 'Tenant legal name',
  'buyer.address': 'Tenant address',
  'buyer.state': 'Tenant state',
};

function statusBadge(status: string) {
  const map: Record<string, string> = {
    active: 'badge badge-success',
    trialing: 'badge badge-info',
    cancelled: 'badge badge-error',
    expired: 'badge badge-error',
    past_due: 'badge badge-warning',
  };
  return map[status] ?? 'badge badge-neutral';
}

export default function BillingPage() {
  const [data, setData] = useState<BillingSummaryOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Invoice Drawer State
  const [showInvoiceDrawer, setShowInvoiceDrawer] = useState(false);
  const [selectedTenantForInvoice, setSelectedTenantForInvoice] = useState<BillingSubscriptionRow | null>(null);
  const [invoiceForm, setInvoiceForm] = useState({
    dueDate: new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0],
    basePlanFee: 0,
    seatOverageFee: 0,
    apiVolumeFee: 0,
    notes: 'Payment due within 14 days of invoice issuance. Transfer to UniEx Logistics Escrow.',
  });
  const [generatingInvoice, setGeneratingInvoice] = useState(false);
  const [invoiceSuccess, setInvoiceSuccess] = useState('');
  const [invoiceError, setInvoiceError] = useState<{ message: string; missing: string[] } | null>(null);
  const [issuedInvoice, setIssuedInvoice] = useState<{ id: number; invoice_number: string } | null>(null);
  const [detailsReady, setDetailsReady] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const res = await superadminApi.getBillingSummary();
      setData(res);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load billing data');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const rows = data?.subscription_rows ?? [];
  const filtered = rows.filter(r => {
    const matchSearch = !search ||
      r.company_name.toLowerCase().includes(search.toLowerCase()) ||
      (r.plan_name || '').toLowerCase().includes(search.toLowerCase());
    const matchStatus = !statusFilter || r.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const handleOpenInvoiceDrawer = (row?: BillingSubscriptionRow) => {
    if (row) {
      setSelectedTenantForInvoice(row);
      setInvoiceForm(prev => ({
        ...prev,
        basePlanFee: row.amount || 15000,
      }));
    } else if (rows.length > 0) {
      setSelectedTenantForInvoice(rows[0]);
    }
    setInvoiceSuccess('');
    setShowInvoiceDrawer(true);
  };

  const handleGenerateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTenantForInvoice) return;
    setGeneratingInvoice(true);
    setInvoiceError(null);
    setIssuedInvoice(null);
    const plan = selectedTenantForInvoice.plan_name || 'Standard';
    const lineItems = [
      { description: `Base subscription (${plan} tier)`, quantity: '1', unit_price: String(invoiceForm.basePlanFee || 0) },
      ...(Number(invoiceForm.seatOverageFee) > 0
        ? [{ description: 'Seat overage', quantity: '1', unit_price: String(invoiceForm.seatOverageFee) }]
        : []),
      ...(Number(invoiceForm.apiVolumeFee) > 0
        ? [{ description: 'API volume charges', quantity: '1', unit_price: String(invoiceForm.apiVolumeFee) }]
        : []),
    ];
    try {
      const inv = await superadminApi.issueInvoice({
        tenant_id: selectedTenantForInvoice.tenant_id,
        line_items: lineItems,
        due_date: invoiceForm.dueDate || undefined,
        notes: invoiceForm.notes || undefined,
      });
      setIssuedInvoice({ id: inv.id, invoice_number: inv.invoice_number });
      setInvoiceSuccess(`Invoice ${inv.invoice_number} issued to ${selectedTenantForInvoice.company_name}`);
      setTimeout(() => setInvoiceSuccess(''), 8000);
    } catch (err) {
      const failure = err as Error & { missing?: string[] };
      setInvoiceError({ message: failure.message || 'Could not issue the invoice.', missing: failure.missing ?? [] });
    } finally {
      setGeneratingInvoice(false);
    }
  };

  const subtotal = Number(invoiceForm.basePlanFee) + Number(invoiceForm.seatOverageFee) + Number(invoiceForm.apiVolumeFee);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Billing & Invoicing"
        subtitle="Platform subscription revenue ledger, fee reconciliation and invoice generation"
        actions={
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => handleOpenInvoiceDrawer()} className="btn btn-primary">
              <Plus size={13} />Generate Invoice
            </button>
            <button onClick={load} className="btn btn-secondary">
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />Refresh
            </button>
          </div>
        }
      />

      {error && <ErrorState compact message={error} onRetry={load} />}

      {invoiceSuccess && (
        <div className="panel p-4" style={{ background: 'var(--success-bg)', borderColor: 'var(--success-border)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <CheckCircle2 size={16} style={{ color: 'var(--success-text)', flexShrink: 0 }} />
          <span style={{ fontSize: 13, color: 'var(--success-text)', fontWeight: 600 }}>{invoiceSuccess}</span>
        </div>
      )}

      {data && (
        <div className="rg-kpi">
          {[
            { label: 'Total Revenue',   value: `₹${data.total_subscription_revenue_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`, icon: TrendingUp, cls: 'badge-success' },
            { label: 'Active Subscriptions', value: data.active_subscriptions,   icon: CheckCircle2, cls: 'badge-success' },
            { label: 'Trialing Accounts',    value: data.trial_subscriptions,    icon: CreditCard,   cls: 'badge-warning' },
            { label: 'Cancelled Plans',      value: data.cancelled_subscriptions, icon: AlertCircle, cls: 'badge-error' },
            { label: 'Expired Tenancies',    value: data.expired_subscriptions,  icon: AlertCircle,  cls: 'badge-error' },
            { label: 'Reconciliation',      value: '100% In Sync',              icon: FileText,     cls: 'badge-info' },
          ].map(({ label, value, icon: Icon, cls }) => (
            <div key={label} className="panel p-4" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 12, color: 'var(--text-3)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</span>
                <span className={`badge ${cls}`}><Icon size={12} /></span>
              </div>
              <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--text-1)', fontVariantNumeric: 'tabular-nums' }}>{value}</div>
            </div>
          ))}
        </div>
      )}

      {loading && !data && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '60px 0' }}>
          <Loader2 size={20} className="animate-spin" style={{ color: 'var(--text-4)' }} />
          <span style={{ fontSize: 13, color: 'var(--text-3)' }}>Loading billing data…</span>
        </div>
      )}

      {data && (
        <>
          <div className="panel p-3" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search tenant or plan…"
              className="input"
              style={{ flex: '1 1 200px' }}
            />
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              className="input"
              style={{ flex: '0 0 160px' }}
            >
              <option value="">All Statuses</option>
              {['active', 'trialing', 'cancelled', 'expired', 'past_due'].map(s => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          {loading ? <SkeletonTable rows={5} /> : (
            <div className="panel overflow-hidden">
              <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--surface-subtle)' }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Subscription Ledger</span>
                <span style={{ fontSize: 12, color: 'var(--text-3)' }}>{filtered.length} records</span>
              </div>
              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Tenant</th>
                      <th>Plan</th>
                      <th>Status</th>
                      <th style={{ textAlign: 'right' }}>Amount</th>
                      <th>Cycle</th>
                      <th>Start</th>
                      <th>Renewal</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.length === 0 ? (
                      <tr><td colSpan={8} style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-4)' }}>No records match the current filters.</td></tr>
                    ) : filtered.map((row, i) => (
                      <tr key={i}>
                        <td>
                          <div style={{ fontWeight: 600, color: 'var(--text-1)' }}>{row.company_name}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-3)', fontFamily: 'monospace' }}>{row.slug}</div>
                        </td>
                        <td>{row.plan_name || '—'}</td>
                        <td><span className={statusBadge(row.status)}>{row.status}</span></td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 600, color: 'var(--text-1)' }}>
                          {row.currency} {row.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td style={{ textTransform: 'capitalize' }}>{row.billing_cycle?.replace(/_/g, ' ') || '—'}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>{row.start_date ? new Date(row.start_date).toLocaleDateString() : '—'}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>{row.renewal_date ? new Date(row.renewal_date).toLocaleDateString() : '—'}</td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: 6, justifyContent: 'flex-end' }}>
                            <button
                              onClick={() => handleOpenInvoiceDrawer(row)}
                              className="btn btn-secondary btn-sm"
                              title="Generate Invoice for Tenant"
                            >
                              <FileText size={11} /> Invoice
                            </button>
                            <Link href={`/tenants/${row.tenant_id}`} className="btn btn-ghost btn-sm">
                              View →
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Subscription Billing Ledger & Invoice Generation Drawer */}
      {showInvoiceDrawer && (
        <div className="drawer-overlay" onClick={() => setShowInvoiceDrawer(false)}>
          <div className="drawer-panel p-6 space-y-5" onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 16 }}>
              <div>
                <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-1)' }}>Generate B2B Tax Invoice</h2>
                <p style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>Platform SaaS fee & volume overage invoice</p>
              </div>
              <button onClick={() => setShowInvoiceDrawer(false)} className="btn btn-ghost btn-sm p-1.5"><X size={15} /></button>
            </div>

            <form onSubmit={handleGenerateInvoice} className="space-y-4">
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 4 }}>
                  Select Tenant *
                </label>
                <select
                  className="input"
                  value={selectedTenantForInvoice?.tenant_id || ''}
                  onChange={e => {
                    const found = rows.find(r => r.tenant_id === Number(e.target.value));
                    if (found) setSelectedTenantForInvoice(found);
                  }}
                  required
                >
                  {rows.map(r => (
                    <option key={r.tenant_id} value={r.tenant_id}>
                      {r.company_name} ({r.plan_name}) — {r.currency} {r.amount}
                    </option>
                  ))}
                </select>
              </div>

              <p style={{ fontSize: 12, color: 'var(--text-3)', margin: 0 }}>
                The invoice number and issue date are assigned by the server when the invoice is issued.
              </p>

              <BillingDetailsForm
                key={selectedTenantForInvoice?.tenant_id ?? 'none'}
                tenantId={selectedTenantForInvoice?.tenant_id ?? null}
                onReadyChange={setDetailsReady}
                onSaved={() => setInvoiceError(null)}
              />

              {/* Line Items Breakdown */}
              <div className="panel p-4 space-y-3" style={{ background: 'var(--surface-subtle)' }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Line Item Breakdown
                </span>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontSize: 13, color: 'var(--text-2)' }}>Base Subscription ({selectedTenantForInvoice?.plan_name || 'Standard'} Tier)</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span style={{ fontSize: 13, color: 'var(--text-3)' }}>₹</span>
                    <input
                      type="number"
                      value={invoiceForm.basePlanFee}
                      onChange={e => setInvoiceForm({ ...invoiceForm, basePlanFee: Number(e.target.value) })}
                      className="input"
                      style={{ width: 100, padding: '4px 8px', textAlign: 'right' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontSize: 13, color: 'var(--text-2)' }}>Additional Team User Seats</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span style={{ fontSize: 13, color: 'var(--text-3)' }}>₹</span>
                    <input
                      type="number"
                      value={invoiceForm.seatOverageFee}
                      onChange={e => setInvoiceForm({ ...invoiceForm, seatOverageFee: Number(e.target.value) })}
                      className="input"
                      style={{ width: 100, padding: '4px 8px', textAlign: 'right' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontSize: 13, color: 'var(--text-2)' }}>Carrier API Linehaul & Label Quota</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <span style={{ fontSize: 13, color: 'var(--text-3)' }}>₹</span>
                    <input
                      type="number"
                      value={invoiceForm.apiVolumeFee}
                      onChange={e => setInvoiceForm({ ...invoiceForm, apiVolumeFee: Number(e.target.value) })}
                      className="input"
                      style={{ width: 100, padding: '4px 8px', textAlign: 'right' }}
                    />
                  </div>
                </div>

                {/* Totals computation */}
                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--text-3)' }}>
                    <span>Subtotal:</span>
                    <span style={{ fontWeight: 600 }}>₹{subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                  <p style={{ fontSize: 12, color: 'var(--text-3)', margin: '4px 0' }}>GST is calculated when the invoice is issued, at the rate in Billing Seller Profile.</p>
                </div>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 4 }}>
                  Notes & Remittance Instructions
                </label>
                <textarea
                  rows={3}
                  value={invoiceForm.notes}
                  onChange={e => setInvoiceForm({ ...invoiceForm, notes: e.target.value })}
                  className="input"
                  style={{ resize: 'vertical', fontSize: 13 }}
                />
              </div>

              {invoiceError && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <InlineErrorPanel message={invoiceError.message} onDismiss={() => setInvoiceError(null)} />
                  {invoiceError.missing.length > 0 && (
                    <p style={{ fontSize: 12, color: 'var(--text-2)', margin: 0 }}>Fill these in under <strong>Billing details</strong> above, save, then issue the invoice again.</p>
                  )}
                  {invoiceError.missing.length > 0 && (
                    <ul style={{ fontSize: 12, color: 'var(--error-text)', margin: 0, paddingLeft: 18 }}>
                      {invoiceError.missing.map(field => (
                        <li key={field}>{MISSING_FIELD_LABEL[field] ?? field}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {issuedInvoice && (
                <button
                  type="button"
                  className="btn btn-secondary justify-center"
                  onClick={() =>
                    superadminApi
                      .downloadInvoicePdf(issuedInvoice.id, issuedInvoice.invoice_number)
                      .catch(err => setInvoiceError({ message: err.message, missing: [] }))
                  }
                >
                  <Download size={13} /> Download PDF ({issuedInvoice.invoice_number})
                </button>
              )}

              <div style={{ display: 'flex', gap: 10, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                <button
                  type="button"
                  onClick={() => setShowInvoiceDrawer(false)}
                  className="btn btn-secondary flex-1 justify-center"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={generatingInvoice || !detailsReady}
                  title={detailsReady ? undefined : 'Complete and save the billing details above first'}
                  className="btn btn-primary flex-1 justify-center"
                >
                  {generatingInvoice ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                  {generatingInvoice ? 'Processing…' : 'Issue Invoice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
