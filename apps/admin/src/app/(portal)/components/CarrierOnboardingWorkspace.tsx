'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  vendorBillsApi,
  CarrierRecord,
  CarrierProfileResponse,
  CarrierAutomationAlert,
} from '@/lib/api';
import {
  Plus,
  Search,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Building2,
  Lock,
  Bell,
  Play,
  FileCheck,
  Upload,
  Eye,
  XCircle,
  Loader2,
} from 'lucide-react';
import { Button } from '@uniex/shared-ui';
import PortalModal from './PortalModal';

const ONBOARDING_STEPS = [
  { key: 'registered', label: 'Registered' },
  { key: 'info_validated', label: 'Info Validated' },
  { key: 'duplicate_checked', label: 'Duplicate Checked' },
  { key: 'docs_collected', label: 'Docs Collected' },
  { key: 'docs_reviewed', label: 'Docs Reviewed' },
  { key: 'approved', label: 'Approved' },
  { key: 'active', label: 'Active' },
];

export default function CarrierOnboardingWorkspace({
  mode,
  onAlertsCountChange,
}: {
  mode: 'carriers' | 'automation';
  onAlertsCountChange?: (cnt: number) => void;
}) {
  const [carriers, setCarriers] = useState<CarrierRecord[]>([]);
  const [alerts, setAlerts] = useState<CarrierAutomationAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Add Carrier Modal
  const [addOpen, setAddOpen] = useState(false);
  const [savingCarrier, setSavingCarrier] = useState(false);
  const [cForm, setCForm] = useState({
    code: '',
    name: '',
    carrier_type: 'international_express',
    contact_person: '',
    phone: '',
    email: '',
    registered_address: '',
    operating_regions: 'India, UK, US, UAE',
    services_provided: 'Express Air, Linehaul, Customs',
    transport_modes: 'Air, Road',
    tax_id: '',
    registration_number: '',
    bank_account_name: '',
    bank_account_number: '',
    bank_ifsc_swift: '',
    bank_name: '',
    contract_ref: '',
    contract_end_date: '',
    default_payment_terms: 'Net 15 Days',
    notes: '',
  });

  // Carrier Profile & Onboarding Modal
  const [profile, setProfile] = useState<CarrierProfileResponse | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [docType, setDocType] = useState('GST_CERTIFICATE');
  const [docExpiry, setDocExpiry] = useState('');
  const [docFileName, setDocFileName] = useState('');
  const [docFileUrl, setDocFileUrl] = useState('');
  const [stepBusy, setStepBusy] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [runningScan, setRunningScan] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cList, aList] = await Promise.all([
        vendorBillsApi.listCarriers({ search: search || undefined, status: statusFilter }),
        vendorBillsApi.getAutomationAlerts(),
      ]);
      setCarriers(cList || []);
      setAlerts(aList || []);
      onAlertsCountChange?.((aList || []).length);
    } catch (err: any) {
      setBanner({ kind: 'err', text: err?.message || 'Failed to load carrier data' });
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, onAlertsCountChange]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateCarrier = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCarrier(true);
    setBanner(null);
    try {
      const created = await vendorBillsApi.createCarrier({
        ...cForm,
        contract_end_date: cForm.contract_end_date || undefined,
      });
      setAddOpen(false);
      setBanner({ kind: 'ok', text: `Carrier ${created.name} (${created.code}) registered in onboarding pipeline.` });
      await loadAll();
    } catch (err: any) {
      setBanner({ kind: 'err', text: err?.message || 'Failed to register carrier' });
    } finally {
      setSavingCarrier(false);
    }
  };

  const openCarrierProfile = async (id: number) => {
    setProfileLoading(true);
    try {
      const res = await vendorBillsApi.getCarrier(id);
      setProfile(res);
    } catch (err: any) {
      setBanner({ kind: 'err', text: err?.message || 'Could not load carrier profile' });
    } finally {
      setProfileLoading(false);
    }
  };

  const handleUploadCarrierDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const up = await vendorBillsApi.uploadDocument(file);
      setDocFileName(up.file_name || file.name);
      setDocFileUrl(up.file_url);
    } catch (err: any) {
      setBanner({ kind: 'err', text: err?.message || 'Document upload failed' });
    }
  };

  const handleAttachDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    try {
      await vendorBillsApi.addCarrierDocument(profile.carrier.id, {
        doc_type: docType,
        file_name: docFileName || `${docType}.pdf`,
        file_url: docFileUrl || `/uploads/${docType.toLowerCase()}.pdf`,
        expiry_date: docExpiry || undefined,
      });
      setDocFileName('');
      setDocFileUrl('');
      setDocExpiry('');
      await openCarrierProfile(profile.carrier.id);
      await loadAll();
    } catch (err: any) {
      setBanner({ kind: 'err', text: err?.message || 'Could not attach document' });
    }
  };

  const handleAdvanceStep = async (step: string) => {
    if (!profile) return;
    setStepBusy(true);
    setBanner(null);
    try {
      await vendorBillsApi.advanceCarrierOnboarding(profile.carrier.id, step, rejectReason || undefined);
      await openCarrierProfile(profile.carrier.id);
      await loadAll();
      setBanner({ kind: 'ok', text: `Carrier ${profile.carrier.code} moved to '${step}'.` });
    } catch (err: any) {
      setBanner({ kind: 'err', text: err?.message || `Onboarding step '${step}' blocked` });
    } finally {
      setStepBusy(false);
    }
  };

  const handleRunScan = async () => {
    setRunningScan(true);
    try {
      const res = await vendorBillsApi.runAutomation();
      setAlerts(res.alerts || []);
      onAlertsCountChange?.(res.alerts_count || 0);
      setBanner({ kind: 'ok', text: `Automation scan completed: ${res.alerts_count} active reminder(s).` });
    } catch (err: any) {
      setBanner({ kind: 'err', text: err?.message || 'Automation scan failed' });
    } finally {
      setRunningScan(false);
    }
  };

  if (mode === 'automation') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4">
          <div className="flex items-center gap-3">
            <Bell size={18} className="text-amber-500" />
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">Vendor &amp; Carrier Automation Engine</h3>
              <p className="text-xs text-[var(--text-muted)]">Monitors due dates, overdue payouts, missing docs, duplicate bills, pending approvals &amp; carrier expiry</p>
            </div>
          </div>
          <Button variant="primary" className="btn-compact h-9 px-3.5 text-xs gap-1.5" onClick={() => void handleRunScan()} disabled={runningScan}>
            {runningScan ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />} Run Automation Scan
          </Button>
        </div>

        {banner && (
          <div className={`px-4 py-2.5 rounded-xl border text-xs font-semibold ${banner.kind === 'ok' ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700' : 'bg-rose-500/10 border-rose-500/20 text-rose-700'}`}>
            {banner.text}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {alerts.map((a, idx) => (
            <div key={a.id || idx} className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${a.severity === 'high' ? 'bg-rose-500/15 text-rose-700' : a.severity === 'medium' ? 'bg-amber-500/15 text-amber-700' : 'bg-sky-500/15 text-sky-700'}`}>
                  {a.alert_type.replace('_', ' ')}
                </span>
                <span className="text-[10px] font-mono text-[var(--text-muted)]">{a.entity_type} #{a.entity_id}</span>
              </div>
              <div className="text-xs font-bold text-[var(--text-primary)]">{a.title}</div>
              <p className="text-[11px] text-[var(--text-secondary)]">{a.message}</p>
            </div>
          ))}
          {alerts.length === 0 && (
            <div className="col-span-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-10 text-center text-xs text-[var(--text-muted)]">
              No active automation alerts. Click Run Automation Scan to check bills &amp; carrier compliance.
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative min-w-[220px] flex-1 max-w-sm">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input type="text" placeholder="Search carrier code, name, region, email..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs" />
          </div>
          <select aria-label="Carrier Status Filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs">
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="pending">Pending Onboarding</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
        <Button variant="primary" className="btn-compact h-9 px-3.5 text-xs font-bold gap-1.5" onClick={() => setAddOpen(true)}>
          <Plus size={14} /> Add Carrier
        </Button>
      </div>

      {banner && (
        <div className={`px-4 py-2.5 rounded-xl border text-xs font-semibold ${banner.kind === 'ok' ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700' : 'bg-rose-500/10 border-rose-500/20 text-rose-700'}`}>
          {banner.text}
        </div>
      )}

      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] overflow-x-auto">
        {loading ? (
          <div className="p-12 text-center text-xs text-[var(--text-muted)]">Loading carriers directory...</div>
        ) : (
          <table className="w-full min-w-[68rem] text-left text-xs">
            <thead className="border-b border-[var(--border-default)] bg-[var(--bg-surface)] text-[11px] uppercase text-[var(--text-subtle)]">
              <tr>
                <th className="px-3 py-3">Code &amp; Name</th>
                <th className="px-3 py-3">Type &amp; Contact</th>
                <th className="px-3 py-3">Regions &amp; Services</th>
                <th className="px-3 py-3">Tax &amp; Bank Access</th>
                <th className="px-3 py-3">Onboarding Pipeline</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-default)]">
              {carriers.map((c) => (
                <tr key={c.id} className="hover:bg-[var(--bg-surface)]">
                  <td className="px-3 py-3">
                    <div className="font-mono font-bold text-[var(--text-primary)]">{c.code}</div>
                    <div className="font-semibold text-[var(--text-secondary)]">{c.name}</div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="capitalize font-medium">{c.carrier_type.replace('_', ' ')}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">{c.contact_person} · {c.phone}</div>
                  </td>
                  <td className="px-3 py-3 max-w-[200px]">
                    <div className="truncate">{c.operating_regions.join(', ') || '—'}</div>
                    <div className="text-[10px] text-[var(--text-muted)] truncate">{c.services_provided.join(', ') || '—'}</div>
                  </td>
                  <td className="px-3 py-3 text-[11px] font-mono">
                    <div>Tax: {c.tax_id || '—'}</div>
                    <div className="flex items-center gap-1 text-[var(--text-muted)]">
                      {c.sensitive_masked && <Lock size={10} />} Bank: {c.bank_account_number || 'Unset'}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <span className="px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 text-[10px] font-bold uppercase">
                      {c.onboarding_status.replace('_', ' ')}
                    </span>
                    <div className="text-[10px] text-[var(--text-muted)] mt-0.5">{c.pending_requirements.length} pending req(s)</div>
                  </td>
                  <td className="px-3 py-3">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${c.is_active ? 'bg-emerald-500/10 text-emerald-700' : 'bg-amber-500/10 text-amber-700'}`}>
                      {c.is_active ? 'Active' : c.status}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right">
                    <Button variant="outline" className="btn-compact h-7 px-2.5 text-[11px] gap-1" onClick={() => void openCarrierProfile(c.id)}>
                      <Eye size={12} /> Profile &amp; Onboard
                    </Button>
                  </td>
                </tr>
              ))}
              {carriers.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-xs text-[var(--text-muted)]">No carriers onboarded yet. Click + Add Carrier to begin.</td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Add Carrier Modal */}
      {addOpen && (
        <PortalModal isOpen={true} onClose={() => setAddOpen(false)} title="Add & Register New Carrier" maxWidth="max-w-3xl">
          <form onSubmit={handleCreateCarrier} className="space-y-3 p-1 text-xs">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-bold mb-1">Carrier Code *</label>
                <input type="text" required placeholder="BLUE_DART" value={cForm.code} onChange={(e) => setCForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} className="w-full px-3 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Carrier Name *</label>
                <input type="text" required value={cForm.name} onChange={(e) => setCForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Carrier Type</label>
                <select value={cForm.carrier_type} onChange={(e) => setCForm((f) => ({ ...f, carrier_type: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]">
                  <option value="international_express">International Express</option>
                  <option value="domestic">Domestic Courier</option>
                  <option value="freight">Air / Ocean Freight</option>
                  <option value="3pl">3PL Aggregator</option>
                  <option value="linehaul">Linehaul Operator</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-bold mb-1">Contact Person *</label>
                <input type="text" required value={cForm.contact_person} onChange={(e) => setCForm((f) => ({ ...f, contact_person: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Phone *</label>
                <input type="text" required value={cForm.phone} onChange={(e) => setCForm((f) => ({ ...f, phone: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Email *</label>
                <input type="email" required value={cForm.email} onChange={(e) => setCForm((f) => ({ ...f, email: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
            </div>
            <div>
              <label className="block font-bold mb-1">Registered Address *</label>
              <input type="text" required value={cForm.registered_address} onChange={(e) => setCForm((f) => ({ ...f, registered_address: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-bold mb-1">Operating Regions</label>
                <input type="text" value={cForm.operating_regions} onChange={(e) => setCForm((f) => ({ ...f, operating_regions: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Services Provided</label>
                <input type="text" value={cForm.services_provided} onChange={(e) => setCForm((f) => ({ ...f, services_provided: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Transport Modes</label>
                <input type="text" value={cForm.transport_modes} onChange={(e) => setCForm((f) => ({ ...f, transport_modes: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
            </div>
            <div className="grid grid-cols-4 gap-3">
              <div>
                <label className="block font-bold mb-1">Tax / GSTIN</label>
                <input type="text" value={cForm.tax_id} onChange={(e) => setCForm((f) => ({ ...f, tax_id: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Reg Number</label>
                <input type="text" value={cForm.registration_number} onChange={(e) => setCForm((f) => ({ ...f, registration_number: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Contract Ref</label>
                <input type="text" value={cForm.contract_ref} onChange={(e) => setCForm((f) => ({ ...f, contract_ref: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Contract Expiry</label>
                <input type="date" value={cForm.contract_end_date} onChange={(e) => setCForm((f) => ({ ...f, contract_end_date: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
            </div>
            <div className="p-3 rounded-lg border border-amber-500/20 bg-amber-500/5 space-y-2">
              <div className="font-bold text-[11px] flex items-center gap-1.5"><Lock size={12} /> Confidential Bank Details (Finance / Admin Only)</div>
              <div className="grid grid-cols-3 gap-2">
                <input type="text" placeholder="Account Holder Name" value={cForm.bank_account_name} onChange={(e) => setCForm((f) => ({ ...f, bank_account_name: e.target.value }))} className="px-2.5 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-card)]" />
                <input type="text" placeholder="Account Number" value={cForm.bank_account_number} onChange={(e) => setCForm((f) => ({ ...f, bank_account_number: e.target.value }))} className="px-2.5 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-card)]" />
                <input type="text" placeholder="IFSC / SWIFT" value={cForm.bank_ifsc_swift} onChange={(e) => setCForm((f) => ({ ...f, bank_ifsc_swift: e.target.value }))} className="px-2.5 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-card)]" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={savingCarrier}>{savingCarrier ? 'Registering...' : 'Register Carrier'}</Button>
            </div>
          </form>
        </PortalModal>
      )}

      {/* Carrier Profile & Automated Onboarding Modal */}
      {(profileLoading || profile) && (
        <PortalModal isOpen={true} onClose={() => { setProfile(null); setProfileLoading(false); }} title={profile ? `Carrier Profile · ${profile.carrier.name} (${profile.carrier.code})` : 'Loading Carrier Profile...'} maxWidth="max-w-4xl">
          {profileLoading || !profile ? (
            <div className="p-8 text-center text-xs text-[var(--text-muted)]">Loading profile &amp; financials...</div>
          ) : (
            <div className="space-y-4 p-1 text-xs max-h-[75vh] overflow-y-auto">
              {/* 7-Step Onboarding Stepper */}
              <div className="p-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold">Automated Onboarding Progress ({profile.carrier.onboarding_status.replace('_', ' ')})</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${profile.carrier.is_active ? 'bg-emerald-500/15 text-emerald-700' : 'bg-amber-500/15 text-amber-700'}`}>
                    {profile.carrier.is_active ? 'Active Carrier' : 'Activation Gated'}
                  </span>
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {ONBOARDING_STEPS.map((st) => {
                    const done = Boolean(profile.carrier.checklist[st.key]);
                    return (
                      <div key={st.key} className={`p-1.5 rounded text-center border text-[10px] font-semibold ${done ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700' : 'bg-[var(--bg-card)] border-[var(--border-default)] text-[var(--text-muted)]'}`}>
                        {st.label}
                      </div>
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button variant="outline" className="btn-compact h-7 px-2.5 text-[11px]" disabled={stepBusy} onClick={() => void handleAdvanceStep('info_validated')}>1. Validate Info</Button>
                  <Button variant="outline" className="btn-compact h-7 px-2.5 text-[11px]" disabled={stepBusy} onClick={() => void handleAdvanceStep('duplicate_checked')}>2. Check Duplicates</Button>
                  <Button variant="outline" className="btn-compact h-7 px-2.5 text-[11px]" disabled={stepBusy} onClick={() => void handleAdvanceStep('docs_reviewed')}>3. Review Docs</Button>
                  <Button variant="primary" className="btn-compact h-7 px-2.5 text-[11px]" disabled={stepBusy} onClick={() => void handleAdvanceStep('approved')}>4. Approve</Button>
                  <Button variant="primary" className="btn-compact h-7 px-2.5 text-[11px]" disabled={stepBusy} onClick={() => void handleAdvanceStep('active')}>5. Activate Carrier</Button>
                </div>
              </div>

              {/* Financial & Rate Card Summary */}
              <div className="grid grid-cols-4 gap-3">
                <div className="p-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)]">
                  <div className="text-[10px] uppercase text-[var(--text-muted)]">Vendor Bills</div>
                  <div className="text-lg font-black mt-0.5">{profile.financial_summary.total_bills}</div>
                </div>
                <div className="p-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)]">
                  <div className="text-[10px] uppercase text-[var(--text-muted)]">Total Billed</div>
                  <div className="text-lg font-black mt-0.5">₹{profile.financial_summary.total_billed_inr.toLocaleString('en-IN')}</div>
                </div>
                <div className="p-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)]">
                  <div className="text-[10px] uppercase text-[var(--text-muted)]">Outstanding Due</div>
                  <div className="text-lg font-black text-amber-600 mt-0.5">₹{profile.financial_summary.total_outstanding_inr.toLocaleString('en-IN')}</div>
                </div>
                <div className="p-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)]">
                  <div className="text-[10px] uppercase text-[var(--text-muted)]">Rate Sheet Slabs</div>
                  <div className="text-lg font-black mt-0.5">{profile.rate_sheet.slab_count} slabs / {profile.rate_sheet.zone_count} zones</div>
                </div>
              </div>

              {/* Attach Compliance Document */}
              <form onSubmit={handleAttachDoc} className="p-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] flex flex-wrap items-end gap-2">
                <div>
                  <label className="block font-bold mb-1">Doc Type</label>
                  <select value={docType} onChange={(e) => setDocType(e.target.value)} className="px-2.5 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-card)]">
                    <option value="GST_CERTIFICATE">GST Certificate</option>
                    <option value="CONTRACT">Signed Contract</option>
                    <option value="BANK_PROOF">Bank Proof / Cancelled Cheque</option>
                    <option value="INSURANCE">Cargo Liability Insurance</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Upload File</label>
                  <input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={handleUploadCarrierDoc} className="text-[11px]" />
                </div>
                <div>
                  <label className="block font-bold mb-1">Expiry Date</label>
                  <input type="date" value={docExpiry} onChange={(e) => setDocExpiry(e.target.value)} className="px-2 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-card)]" />
                </div>
                <Button type="submit" variant="outline" className="btn-compact h-8 px-3">Attach Doc</Button>
              </form>

              {/* Docs + Bills */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-lg border border-[var(--border-default)]">
                  <h4 className="font-bold mb-2">Documents ({profile.carrier.documents.length})</h4>
                  {profile.carrier.documents.map((d, idx) => (
                    <div key={idx} className="flex justify-between py-1 border-b border-[var(--border-default)] last:border-0">
                      <span>{d.doc_type} · {d.file_name}</span>
                      <span className={d.verified ? 'text-emerald-600 font-bold' : 'text-amber-600'}>{d.verified ? 'Verified' : 'Pending'}</span>
                    </div>
                  ))}
                </div>
                <div className="p-3 rounded-lg border border-[var(--border-default)]">
                  <h4 className="font-bold mb-2">Recent Payments ({profile.payment_history.length})</h4>
                  {profile.payment_history.slice(0, 5).map((p) => (
                    <div key={p.id} className="flex justify-between py-1 border-b border-[var(--border-default)] last:border-0">
                      <span>{p.payment_date} · {p.transaction_reference || p.payment_method}</span>
                      <span className="font-bold text-emerald-600">₹{p.amount_paid.toLocaleString('en-IN')}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </PortalModal>
      )}
    </div>
  );
}
