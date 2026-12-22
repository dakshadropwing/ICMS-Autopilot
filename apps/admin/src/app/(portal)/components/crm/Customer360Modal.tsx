import { useEffect, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useAppTheme } from '@/contexts/AppThemeContext';
import { useAuth } from '@/contexts/AuthContext';
import { crmApi, Customer360Data, CrmStaffMember, pricingAdminApi, deliveryPartnersApi, DeliveryPartner, getApiBaseUrl } from '@/lib/api';
import {
  User, Building, Phone, Mail, Package, ShieldCheck,
  DollarSign, Clock, MessageSquare, FileText, CheckCircle2,
  AlertCircle, X, RefreshCw, ChevronRight, Activity, HelpCircle,
  MapPin, Globe, Home, Briefcase, Trash2, ExternalLink, Eye
} from 'lucide-react';

interface Customer360ModalProps {
  customerId: number;
  onClose: () => void;
  onCustomerUpdated?: () => void;
}

export default function Customer360Modal({ customerId, onClose, onCustomerUpdated }: Customer360ModalProps) {
  const { user } = useAuth();
  const canWrite = ['superadmin', 'admin', 'crm', 'marketing'].includes((user?.role || '').toLowerCase());
  const [mounted, setMounted] = useState(false);
  const appTheme = useAppTheme();
  const [data, setData] = useState<Customer360Data | null>(null);
  const [staffList, setStaffList] = useState<CrmStaffMember[]>([]);

  useEffect(() => {
    setMounted(true);
  }, []);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'overview' | 'shipments' | 'addresses' | 'activities' | 'quotes' | 'kyc' | 'tickets' | 'timeline' | 'pricing_rules'>('overview');
  const [pricingRules, setPricingRules] = useState<any[]>([]);
  const [partners, setPartners] = useState<DeliveryPartner[]>([]);
  const [newRule, setNewRule] = useState({ partner_code: '', zone: '', margin_override_percentage: '', discount_percentage: '' });
  const [ruleError, setRuleError] = useState('');
  const [previewDoc, setPreviewDoc] = useState<{ url: string; name: string; isPdf: boolean } | null>(null);

  // Edit profile state
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({
    company_name: '',
    full_name: '',
    phone: '',
    business_type: '',
    industry: '',
    city: '',
    state: '',
    country: '',
    address: '',
    billing_info: '',
    business_requirements: '',
    customer_preferences: '',
    commercial_terms: '',
    internal_notes: '',
    account_manager_id: '',
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');

  // Inline Activity logging state
  const [actForm, setActForm] = useState({
    activity_type: 'Call',
    notes: '',
    outcome: '',
    channel: 'Manual',
    followup_due: '',
  });
  const [savingAct, setSavingAct] = useState(false);
  const [actError, setActError] = useState('');

  const load360 = useCallback(async () => {
    setLoading(true);
    try {
      const [res, staff] = await Promise.all([
        crmApi.getCustomer360(customerId),
        crmApi.listStaff().catch(() => []),
      ]);
      setData(res);
      setStaffList(staff || []);
      const c = res.customer;
      setProfileForm({
        company_name: c.company_name || '',
        full_name: c.full_name || '',
        phone: c.phone || '',
        business_type: c.business_type || '',
        industry: c.industry || '',
        city: c.city || '',
        state: c.state || '',
        country: c.country || '',
        address: c.address || '',
        billing_info: c.billing_info || '',
        business_requirements: c.business_requirements || '',
        customer_preferences: c.customer_preferences || '',
        commercial_terms: c.commercial_terms || '',
        internal_notes: c.internal_notes || '',
        account_manager_id: c.account_manager_id ? String(c.account_manager_id) : '',
      });
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [customerId]);

  useEffect(() => {
    let isMounted = true;
    void load360();
    const loadPricing = async () => {
      try {
        const [rules, parts] = await Promise.all([
          pricingAdminApi.listCustomerPricingRules(customerId),
          deliveryPartnersApi.list()
        ]);
        if (isMounted) {
          setPricingRules(rules);
          setPartners(parts);
        }
      } catch (e) {
        console.error(e);
      }
    };
    loadPricing();
    return () => {
      isMounted = false;
    };
  }, [customerId, load360]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileError('');
    try {
      await crmApi.updateCustomer(customerId, {
        ...profileForm,
        account_manager_id: profileForm.account_manager_id ? Number(profileForm.account_manager_id) : null,
      });
      setEditingProfile(false);
      await load360();
      onCustomerUpdated?.();
    } catch (err: any) {
      setProfileError(err?.message || 'Failed to update customer profile');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleLogActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actForm.notes.trim()) {
      setActError('Activity notes are required.');
      return;
    }
    setSavingAct(true);
    setActError('');
    try {
      await crmApi.createActivity({
        customer_id: customerId,
        activity_type: actForm.activity_type,
        notes: actForm.notes.trim(),
        outcome: actForm.outcome.trim() || undefined,
        channel: actForm.channel || 'Manual',
      });
      if (actForm.activity_type === 'Follow-up') {
        const due = actForm.followup_due ? new Date(actForm.followup_due).toISOString() : new Date(Date.now() + 86400000).toISOString();
        await crmApi.createFollowup({
          customer_id: customerId,
          title: `Follow-up: ${data?.customer.company_name || data?.customer.full_name || 'Customer'}`,
          type: 'Call',
          due_date: due,
          notes: actForm.notes.trim(),
        });
      }
      setActForm({ activity_type: 'Call', notes: '', outcome: '', channel: 'Manual', followup_due: '' });
      await load360();
      onCustomerUpdated?.();
    } catch (err: any) {
      setActError(err?.message || 'Failed to record activity');
    } finally {
      setSavingAct(false);
    }
  };

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
    <div data-app-theme={appTheme} className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-xs" onClick={onClose} />
      <div className="relative bg-white dark:bg-[var(--bg-card)] rounded-xl max-w-4xl w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-8 shadow-2xl space-y-6 z-10">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-gray-100 dark:border-white/10 pb-5">
          <div className="flex items-center space-x-4">
            <div className="w-14 h-14 rounded-lg bg-gradient-to-br from-[#171A17] to-[var(--brand-hover)] text-white flex items-center justify-center font-black text-xl shadow-md">
              {data?.customer.full_name?.charAt(0) || 'C'}
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-2xl font-black text-[var(--text-primary)]">{data?.customer.full_name || 'Customer 360'}</h3>
                {data?.customer.is_verified && (
                  <span className="p-1 bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 rounded-full" title="KYC Verified">
                    <ShieldCheck size={14} />
                  </span>
                )}
              </div>
              <div className="text-xs text-gray-500 dark:text-slate-400 mt-1 flex items-center space-x-3">
                <span>{data?.customer.email}</span>
                <span>·</span>
                <span>{data?.customer.phone || 'No phone'}</span>
                <span>·</span>
                <span className="font-semibold text-gray-700 dark:text-slate-300 uppercase">Role: {data?.customer.role}</span>
              </div>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:text-slate-400">
            <X size={24} />
          </button>
        </div>

        {loading ? (
          <div className="py-20 text-center">
            <RefreshCw className="animate-spin mx-auto text-[var(--brand-hover)]" size={28} />
            <p className="text-xs text-gray-500 dark:text-slate-400 mt-2 font-semibold">Aggregating Customer 360 records...</p>
          </div>
        ) : data ? (
          <>
            {/* Quick Metrics Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 p-4 rounded-lg">
              <div>
                <span className="text-[10px] uppercase font-bold text-gray-400 dark:text-slate-500">Total Bookings</span>
                <div className="text-xl font-black text-[var(--text-primary)] mt-0.5">{data.payments_summary.total_shipments}</div>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-gray-400 dark:text-slate-500">Delivered</span>
                <div className="text-xl font-black text-emerald-600 mt-0.5">{data.payments_summary.delivered_shipments}</div>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-gray-400 dark:text-slate-500">Lifetime Revenue</span>
                <div className="text-xl font-black text-[var(--brand-hover)] mt-0.5">₹{data.payments_summary.total_spent_inr.toLocaleString()}</div>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-gray-400 dark:text-slate-500">Open Tickets</span>
                <div className="text-xl font-black text-[var(--brand-hover)] mt-0.5">
                  {data.support_tickets.filter((t) => t.status !== 'resolved' && t.status !== 'closed').length}
                </div>
              </div>
            </div>

            {/* Navigation Tabs */}
            <div className="flex border-b border-gray-100 dark:border-white/10 gap-2 overflow-x-auto pb-1">
              {[
                { id: 'overview', label: 'Overview' },
                { id: 'shipments', label: `Shipments (${data.shipments.length})` },
                { id: 'addresses', label: `Saved Addresses (${data.addresses?.length || 0})` },
                { id: 'quotes', label: `Quotes (${data.quotes.length})` },
                { id: 'activities', label: `CRM Activities (${data.crm_activities.length})` },
                { id: 'kyc', label: `KYC (${data.kyc_documents.length})` },
                { id: 'tickets', label: `Support (${data.support_tickets.length})` },
                { id: 'timeline', label: 'Unified Timeline' },
                { id: 'pricing_rules', label: 'Pricing Rules' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                    activeTab === tab.id
                      ? 'bg-[var(--brand-hover)] text-white shadow-xs'
                      : 'text-gray-500 dark:text-slate-400 hover:text-gray-800 hover:bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Tab Contents */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                {/* B2B Profile, Billing & Commercial Terms */}
                <div className="rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50/70 dark:bg-white/5 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-1.5">
                      <Building size={15} className="text-[var(--brand-primary)]" /> Company, Billing & Commercial Profile
                    </h4>
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => setEditingProfile((v) => !v)}
                        className="text-xs font-bold text-[var(--brand-primary)] hover:underline cursor-pointer"
                      >
                        {editingProfile ? 'Cancel Edit' : 'Edit Profile'}
                      </button>
                    )}
                  </div>

                  {editingProfile ? (
                    <form onSubmit={handleSaveProfile} className="grid sm:grid-cols-2 gap-3 text-xs pt-1">
                      <input placeholder="Company Name" value={profileForm.company_name} onChange={(e) => setProfileForm({ ...profileForm, company_name: e.target.value })} className="px-3 py-2 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[var(--bg-card)]" />
                      <input placeholder="Contact Name" value={profileForm.full_name} onChange={(e) => setProfileForm({ ...profileForm, full_name: e.target.value })} className="px-3 py-2 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[var(--bg-card)]" />
                      <input placeholder="Business Type (exporter, importer...)" value={profileForm.business_type} onChange={(e) => setProfileForm({ ...profileForm, business_type: e.target.value })} className="px-3 py-2 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[var(--bg-card)]" />
                      <input placeholder="Industry" value={profileForm.industry} onChange={(e) => setProfileForm({ ...profileForm, industry: e.target.value })} className="px-3 py-2 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[var(--bg-card)]" />
                      <input placeholder="City" value={profileForm.city} onChange={(e) => setProfileForm({ ...profileForm, city: e.target.value })} className="px-3 py-2 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[var(--bg-card)]" />
                      <select value={profileForm.account_manager_id} onChange={(e) => setProfileForm({ ...profileForm, account_manager_id: e.target.value })} className="px-3 py-2 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[var(--bg-card)]">
                        <option value="">Unassigned Account Manager</option>
                        {staffList.map((s) => (
                          <option key={s.id} value={s.id}>{s.full_name} ({s.role})</option>
                        ))}
                      </select>
                      <input placeholder="Billing / GST Info" value={profileForm.billing_info} onChange={(e) => setProfileForm({ ...profileForm, billing_info: e.target.value })} className="sm:col-span-2 px-3 py-2 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[var(--bg-card)]" />
                      <input placeholder="Business Requirements" value={profileForm.business_requirements} onChange={(e) => setProfileForm({ ...profileForm, business_requirements: e.target.value })} className="sm:col-span-2 px-3 py-2 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[var(--bg-card)]" />
                      <input placeholder="Customer Preferences" value={profileForm.customer_preferences} onChange={(e) => setProfileForm({ ...profileForm, customer_preferences: e.target.value })} className="px-3 py-2 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[var(--bg-card)]" />
                      <input placeholder="Approved Commercial Terms" value={profileForm.commercial_terms} onChange={(e) => setProfileForm({ ...profileForm, commercial_terms: e.target.value })} className="px-3 py-2 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[var(--bg-card)]" />
                      <textarea placeholder="Internal Notes" rows={2} value={profileForm.internal_notes} onChange={(e) => setProfileForm({ ...profileForm, internal_notes: e.target.value })} className="sm:col-span-2 px-3 py-2 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[var(--bg-card)]" />
                      {profileError && <div className="sm:col-span-2 text-rose-600 font-semibold">{profileError}</div>}
                      <div className="sm:col-span-2 flex justify-end gap-2">
                        <button type="submit" disabled={savingProfile} className="px-4 py-1.5 rounded-lg bg-[var(--brand-primary)] text-white font-bold cursor-pointer">
                          {savingProfile ? 'Saving...' : 'Save Customer Profile'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <dl className="grid sm:grid-cols-3 gap-3 text-xs">
                      <div><dt className="text-gray-400">Company</dt><dd className="font-semibold text-[var(--text-primary)]">{data.customer.company_name || '—'}</dd></div>
                      <div><dt className="text-gray-400">Type / Industry</dt><dd className="font-semibold text-[var(--text-primary)]">{[data.customer.business_type, data.customer.industry].filter(Boolean).join(' · ') || '—'}</dd></div>
                      <div><dt className="text-gray-400">Account Manager</dt><dd className="font-semibold text-[var(--text-primary)]">{data.customer.account_manager_name || 'Unassigned'}</dd></div>
                      <div><dt className="text-gray-400">Location</dt><dd className="font-semibold text-[var(--text-primary)]">{[data.customer.city, data.customer.state, data.customer.country].filter(Boolean).join(', ') || '—'}</dd></div>
                      <div className="sm:col-span-2"><dt className="text-gray-400">Billing Info</dt><dd className="font-semibold text-[var(--text-primary)]">{data.customer.billing_info || '—'}</dd></div>
                      <div className="sm:col-span-3"><dt className="text-gray-400">Business Requirements</dt><dd className="font-medium text-[var(--text-primary)]">{data.customer.business_requirements || '—'}</dd></div>
                      <div><dt className="text-gray-400">Preferences</dt><dd className="font-medium text-[var(--text-primary)]">{data.customer.customer_preferences || '—'}</dd></div>
                      <div className="sm:col-span-2"><dt className="text-gray-400">Approved Commercial Terms</dt><dd className="font-semibold text-emerald-700 dark:text-emerald-400">{data.customer.commercial_terms || 'Standard terms'}</dd></div>
                      {data.customer.internal_notes && (
                        <div className="sm:col-span-3"><dt className="text-gray-400">Internal Notes</dt><dd className="text-[var(--text-secondary)]">{data.customer.internal_notes}</dd></div>
                      )}
                    </dl>
                  )}
                </div>

                {/* Linked Leads */}
                {data.linked_leads && data.linked_leads.length > 0 && (
                  <div>
                    <h4 className="font-bold text-sm text-[var(--text-primary)] mb-2">Linked Converted Leads ({data.linked_leads.length})</h4>
                    <div className="space-y-2">
                      {data.linked_leads.map((l: any) => (
                        <div key={l.id} className="p-3 bg-gray-50 dark:bg-white/5 rounded-xl flex justify-between items-center text-xs">
                          <div>
                            <span className="font-bold text-[var(--text-primary)]">Lead #{l.id} · {l.company_name || l.full_name}</span>
                            <span className="text-gray-500 ml-2">Source: {l.source}</span>
                          </div>
                          <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 font-semibold">
                            {l.pipeline_stage} {l.converted_at ? `· ${String(l.converted_at).slice(0, 10)}` : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <h4 className="font-bold text-sm text-[var(--text-primary)] mb-2.5">Recent Shipments</h4>
                  {data.shipments.length > 0 ? (
                    <div className="space-y-2">
                      {data.shipments.slice(0, 3).map((s) => (
                        <div key={s.id} className="p-3 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 rounded-xl flex justify-between items-center text-xs">
                          <div>
                            <span className="font-bold text-gray-800 dark:text-slate-200">#{s.booking_number}</span>
                            <span className="text-gray-500 dark:text-slate-400 ml-2">to {s.receiver_country} ({s.actual_weight} kg)</span>
                          </div>
                          <div className="flex items-center space-x-3">
                            <span className="font-bold text-[var(--text-primary)]">₹{s.total_price?.toLocaleString()}</span>
                            <span className="px-2 py-0.5 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded font-semibold">{s.status}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-gray-400 dark:text-slate-500 italic">No shipments booked yet.</p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2.5">
                    <h4 className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-1.5">
                      <MapPin size={15} className="text-[var(--brand-primary)]" /> Saved Address Book
                    </h4>
                    <button
                      onClick={() => setActiveTab('addresses')}
                      className="text-xs font-bold text-[var(--brand-hover)] hover:underline"
                    >
                      View All ({data.addresses?.length || 0})
                    </button>
                  </div>
                  {data.addresses && data.addresses.length > 0 ? (
                    <div className="grid sm:grid-cols-2 gap-3">
                      {data.addresses.slice(0, 4).map((a) => (
                        <div key={a.id} className="p-3 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-100 dark:border-white/10 rounded-xl text-xs space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-[var(--brand-hover)] bg-[var(--brand-light)] px-2 py-0.5 rounded-md text-[10px] uppercase">
                              {a.label || 'Address'}
                            </span>
                            {a.is_default && (
                              <span className="text-[10px] font-bold text-gray-500 dark:text-slate-400 bg-white dark:bg-[var(--bg-card)] px-1.5 py-0.5 rounded border border-gray-200 dark:border-white/10">
                                Default
                              </span>
                            )}
                          </div>
                          <div className="font-bold text-gray-900 dark:text-white">{a.full_name}</div>
                          {a.phone && <div className="text-gray-500 dark:text-slate-400 font-medium">📞 {a.phone}</div>}
                          <div className="text-gray-600 dark:text-slate-400 truncate">{a.address_line1}, {a.city} {a.pincode}</div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-gray-400 dark:text-slate-500 italic">No saved addresses for this customer.</p>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'addresses' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                    <MapPin size={16} className="text-[var(--brand-primary)]" /> Customer Saved Addresses ({data.addresses?.length || 0})
                  </h4>
                </div>

                {data.addresses && data.addresses.length > 0 ? (
                  <div className="grid sm:grid-cols-2 gap-4">
                    {data.addresses.map((addr) => {
                      const labelLower = (addr.label || '').toLowerCase();
                      const isOverseas = addr.country && addr.country.toLowerCase() !== 'india';
                      return (
                        <div key={addr.id} className="p-4 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 rounded-xl border border-gray-200 dark:border-white/10 text-xs space-y-2 relative">
                          <div className="flex items-center justify-between">
                            <span className="font-bold px-2.5 py-1 rounded-full bg-[var(--brand-light)] text-[var(--brand-hover)] flex items-center gap-1.5 text-[11px]">
                              {labelLower.includes('home') ? <Home size={12} /> : labelLower.includes('office') ? <Briefcase size={12} /> : isOverseas ? <Globe size={12} /> : <MapPin size={12} />}
                              {addr.label || 'Saved Address'}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {isOverseas && (
                                <span className="text-[10px] font-bold px-2 py-0.5 bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 rounded-md">
                                  {addr.country}
                                </span>
                              )}
                              {addr.is_default && (
                                <span className="text-[10px] font-bold px-2 py-0.5 bg-gray-200 dark:bg-white/10 text-gray-800 dark:text-slate-200 rounded-md">
                                  Default
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="font-black text-sm text-gray-900 dark:text-white">{addr.full_name}</div>
                          {addr.phone && <div className="text-gray-600 dark:text-slate-400 font-semibold">📞 Contact: {addr.phone}</div>}
                          
                          <div className="text-gray-700 dark:text-slate-300 leading-relaxed bg-white dark:bg-[var(--bg-card)] p-2.5 rounded-lg border border-gray-100 dark:border-white/10">
                            <div>{addr.address_line1}</div>
                            <div className="font-medium text-gray-500 dark:text-slate-400 mt-0.5">
                              {addr.city}{addr.state ? `, ${addr.state}` : ''} {addr.pincode ? `— ${addr.pincode}` : ''}
                            </div>
                            <div className="font-bold text-[var(--brand-hover)] text-[11px] mt-1">{addr.country || 'India'}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-center py-10 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 rounded-xl border border-dashed border-gray-200 dark:border-white/10 text-gray-400 dark:text-slate-500">
                    <MapPin size={32} className="mx-auto mb-2 text-gray-300 dark:text-slate-600" />
                    <p className="text-xs font-semibold">No saved addresses on file for this customer.</p>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'shipments' && (
              <div className="space-y-2">
                {data.shipments.length > 0 ? (
                  data.shipments.map((s) => (
                    <div key={s.id} className="p-4 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 rounded-lg flex justify-between items-center text-xs border border-gray-100 dark:border-white/10">
                      <div>
                        <div className="font-bold text-sm text-[var(--text-primary)]">#{s.booking_number}</div>
                        <div className="text-gray-500 dark:text-slate-400 mt-0.5">Receiver: {s.receiver_name} · Destination: {s.receiver_country}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-sm text-[var(--brand-hover)]">₹{s.total_price?.toLocaleString()}</div>
                        <span className="px-2 py-0.5 bg-white dark:bg-[var(--bg-card)] rounded font-bold text-[10px] uppercase border border-gray-200 dark:border-white/10 mt-1 inline-block">
                          {s.status}
                        </span>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-gray-400 dark:text-slate-500 italic py-6 text-center">No shipments booked yet.</p>
                )}
              </div>
            )}

            {activeTab === 'quotes' && (
              <div className="space-y-2">
                {data.quotes.length > 0 ? (
                  data.quotes.map((q) => (
                    <div key={q.id} className="p-4 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 rounded-lg flex justify-between items-center text-xs border border-gray-100 dark:border-white/10">
                      <div>
                        <div className="font-bold text-sm text-[var(--text-primary)]">#{q.quote_number} {q.courier_name ? `· ${q.courier_name}` : ''}</div>
                        <div className="text-gray-500 dark:text-slate-400 mt-0.5">Destination: {q.destination_country} {q.valid_until ? `· Valid thru ${String(q.valid_until).slice(0, 10)}` : ''}</div>
                        {q.commercial_terms && <div className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">Terms: {q.commercial_terms}</div>}
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-sm text-[var(--brand-hover)]">₹{q.final_total?.toLocaleString()}</div>
                        <span className="px-2 py-0.5 bg-[var(--brand-light)] text-[var(--brand-hover)] rounded font-bold text-[10px] uppercase mt-1 inline-block">
                          {q.status}
                        </span>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-gray-400 dark:text-slate-500 italic py-6 text-center">No quotations generated.</p>
                )}
              </div>
            )}

            {activeTab === 'kyc' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                    <ShieldCheck size={16} className="text-[var(--brand-primary)]" /> KYC Verification Records ({data.kyc_documents.length})
                  </h4>
                </div>

                {data.kyc_documents.length > 0 ? (
                  <div className="grid sm:grid-cols-2 gap-4">
                    {data.kyc_documents.map((doc: any) => {
                      const docType = doc.doc_type || doc.document_type || 'Document';
                      const fileUrl = doc.file_url ? (doc.file_url.startsWith('http') || doc.file_url.startsWith('data:') ? doc.file_url : `${getApiBaseUrl().replace(/\/+$/, '')}/${doc.file_url.replace(/^\/+/, '')}`) : '';
                      const isPdf = Boolean(fileUrl.toLowerCase().includes('.pdf') || doc.file_name?.toLowerCase().endsWith('.pdf') || doc.mime_type === 'application/pdf');
                      const isApproved = doc.status === 'approved';
                      const isPending = doc.status === 'pending';

                      return (
                        <div key={doc.id} className="p-4 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 rounded-2xl border border-gray-200 dark:border-white/10 text-xs space-y-3 relative flex flex-col justify-between">
                          <div>
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <span className="font-extrabold uppercase text-[11px] text-[var(--brand-hover)] bg-[var(--brand-light)] px-2.5 py-1 rounded-lg">
                                {docType.replace(/_/g, ' ')}
                              </span>
                              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                                isApproved ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800' : isPending ? 'bg-amber-100 dark:bg-amber-500/15 text-amber-800' : 'bg-red-100 dark:bg-red-500/15 text-red-800'
                              }`}>
                                {doc.status}
                              </span>
                            </div>

                            <div className="font-bold text-gray-900 dark:text-white text-sm truncate">
                              {doc.file_name || `${docType}_document`}
                            </div>
                            {doc.created_at && (
                              <div className="text-[11px] text-gray-500 dark:text-slate-400 mt-0.5">
                                Submitted on {new Date(doc.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                              </div>
                            )}
                            {doc.rejection_reason && (
                              <div className="mt-2 bg-red-50 dark:bg-red-500/15 border border-red-200 rounded-xl p-2.5 text-red-700 text-[11px]">
                                <span className="font-bold">Rejection: </span>{doc.rejection_reason}
                              </div>
                            )}
                          </div>

                          {fileUrl && (
                            <div className="pt-2 border-t border-gray-200/60 dark:border-white/10 flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setPreviewDoc({ url: fileUrl, name: doc.file_name || docType, isPdf })}
                                className="premium-bezel flex-1 inline-flex items-center justify-center gap-1 hover:bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 text-gray-800 dark:text-slate-200 font-bold py-1.5 px-3 transition-colors cursor-pointer"
                              >
                                <Eye size={12} className="text-[var(--brand-hover)]" /> Quick Preview
                              </button>
                              <a
                                href={fileUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="premium-bezel p-1.5 hover:bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 text-gray-600 dark:text-slate-400 hover:text-black"
                                title="Open in new tab"
                              >
                                <ExternalLink size={13} />
                              </a>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-center py-10 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 rounded-2xl border border-dashed border-gray-200 dark:border-white/10 text-gray-400 dark:text-slate-500">
                    <ShieldCheck size={32} className="mx-auto mb-2 text-gray-300 dark:text-slate-600" />
                    <p className="text-xs font-semibold">No KYC documents uploaded for this customer yet.</p>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'activities' && (
              <div className="space-y-4">
                <form onSubmit={handleLogActivity} className="p-4 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50/70 dark:bg-white/5 space-y-3 text-xs">
                  <div className="font-bold text-[var(--text-primary)]">Record Interaction / Activity</div>
                  <div className="grid sm:grid-cols-3 gap-2.5">
                    <select value={actForm.activity_type} onChange={(e) => setActForm({ ...actForm, activity_type: e.target.value })} className="px-3 py-2 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[var(--bg-card)]">
                      <option value="Call">Call</option>
                      <option value="Meeting">Meeting</option>
                      <option value="Email">Email</option>
                      <option value="Follow-up">Follow-up</option>
                      <option value="Service Discussion">Service Discussion</option>
                      <option value="Commercial Discussion">Commercial Discussion</option>
                      <option value="Internal Note">Internal Note</option>
                    </select>
                    <input placeholder="Outcome (optional)" value={actForm.outcome} onChange={(e) => setActForm({ ...actForm, outcome: e.target.value })} className="px-3 py-2 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[var(--bg-card)]" />
                    <input placeholder="Channel (Phone, Meeting, Email...)" value={actForm.channel} onChange={(e) => setActForm({ ...actForm, channel: e.target.value })} className="px-3 py-2 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[var(--bg-card)]" />
                  </div>
                  {actForm.activity_type === 'Follow-up' && (
                    <input type="date" value={actForm.followup_due} onChange={(e) => setActForm({ ...actForm, followup_due: e.target.value })} className="px-3 py-2 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[var(--bg-card)]" />
                  )}
                  <textarea rows={2} placeholder="Summarize call, meeting, commercial terms, or internal notes..." value={actForm.notes} onChange={(e) => setActForm({ ...actForm, notes: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[var(--bg-card)]" />
                  {actError && <div className="text-rose-600 font-semibold">{actError}</div>}
                  <div className="flex justify-end">
                    <button type="submit" disabled={savingAct} className="px-4 py-1.5 rounded-lg bg-[var(--brand-primary)] text-white font-bold cursor-pointer disabled:opacity-50">
                      {savingAct ? 'Recording...' : 'Record Activity'}
                    </button>
                  </div>
                </form>

                {data.crm_activities.length > 0 ? (
                  data.crm_activities.map((act) => (
                    <div key={act.id} className="p-4 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 rounded-xl border border-gray-100 dark:border-white/10 text-xs flex items-start gap-3">
                      <Activity size={16} className="text-[var(--brand-hover)] shrink-0 mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="font-bold uppercase text-[10px] text-[var(--brand-hover)] bg-[var(--brand-light)] px-2 py-0.5 rounded">
                            {act.activity_type}
                          </span>
                          <span className="text-gray-400 dark:text-slate-500 text-[10px]">{act.created_at ? new Date(act.created_at).toLocaleString() : ''}</span>
                        </div>
                        <div className="font-bold text-gray-800 dark:text-slate-200 mt-1.5">{act.subject || act.activity_type}</div>
                        {act.notes && <p className="text-gray-600 dark:text-slate-400 mt-1">{act.notes}</p>}
                        {act.outcome && <div className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-1">Outcome: {act.outcome}</div>}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-gray-400 dark:text-slate-500 italic py-6 text-center">No CRM activities recorded.</p>
                )}
              </div>
            )}

            {activeTab === 'tickets' && (
              <div className="space-y-3">
                {data.support_tickets.length > 0 ? (
                  data.support_tickets.map((t) => (
                    <div key={t.id} className="p-4 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 rounded-xl border border-gray-100 dark:border-white/10 text-xs flex justify-between items-center">
                      <div>
                        <div className="font-bold text-gray-800 dark:text-slate-200">#{t.ticket_number} — {t.subject}</div>
                        <div className="text-gray-500 dark:text-slate-400 mt-0.5">Priority: <span className="font-semibold uppercase">{t.priority}</span></div>
                      </div>
                      <span className="px-2.5 py-1 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-bold uppercase text-[10px]">
                        {t.status}
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-gray-400 dark:text-slate-500 italic py-6 text-center">No support tickets found.</p>
                )}
              </div>
            )}

            {activeTab === 'timeline' && (
              <div className="space-y-3 relative pl-4 before:absolute before:left-1 before:top-2 before:bottom-2 before:w-0.5 before:bg-gray-200 dark:bg-white/10">
                {data.timeline.map((event, idx) => (
                  <div key={idx} className="relative pl-6">
                    <div className="absolute left-0 top-1 w-2.5 h-2.5 rounded-full bg-[var(--brand-hover)] border-2 border-white dark:border-white/10 shadow-xs" />
                    <div className="bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 p-3 rounded-xl border border-gray-100 dark:border-white/10 text-xs">
                      <div className="flex justify-between items-center text-gray-400 dark:text-slate-500 mb-0.5">
                        <span className="font-bold text-gray-700 dark:text-slate-300">{event.title}</span>
                        <span>{event.timestamp ? new Date(event.timestamp).toLocaleString() : ''}</span>
                      </div>
                      <p className="text-gray-600 dark:text-slate-400">{event.description}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeTab === 'pricing_rules' && (
              <div className="space-y-4">
                <h4 className="font-bold text-sm text-[var(--text-primary)]">Customer-Specific Pricing Overrides</h4>
                <p className="text-xs text-gray-500 dark:text-slate-400">Configure margins and discounts specifically for this customer. If zone is left blank, it applies to all zones for the partner. If partner is also blank, it applies globally.</p>
                <div className="max-h-60 overflow-y-auto border border-gray-100 dark:border-white/10 rounded-lg divide-y divide-gray-50 dark:divide-white/10">
                  {pricingRules.map((rule) => (
                    <div key={rule.id} className="flex items-center justify-between px-4 py-3 text-xs">
                      <div>
                        <span className="font-bold text-[var(--text-primary)]">{rule.partner_code || 'All Partners'}</span>
                        <span className="text-gray-500 dark:text-slate-400 ml-2">{rule.zone ? `Zone: ${rule.zone}` : 'All Zones'}</span>
                      </div>
                      <div className="flex items-center space-x-4">
                        {rule.margin_override_percentage !== null && <span className="font-semibold text-[var(--brand-hover)] bg-[var(--brand-light)] px-2 py-0.5 rounded">Margin: {rule.margin_override_percentage}%</span>}
                        {rule.discount_percentage !== null && <span className="font-semibold text-emerald-700 bg-emerald-50 dark:bg-emerald-500/15 px-2 py-0.5 rounded">Discount: {rule.discount_percentage}%</span>}
                        <button onClick={async () => {
                          await pricingAdminApi.deleteCustomerPricingRule(customerId, rule.id);
                          const rules = await pricingAdminApi.listCustomerPricingRules(customerId);
                          setPricingRules(rules);
                        }} className="text-red-500 hover:text-red-700 ml-2">
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                  {pricingRules.length === 0 && <div className="p-4 text-xs text-gray-400 dark:text-slate-500 italic text-center">No active pricing overrides.</div>}
                </div>
                
                <div className="flex items-center gap-2 mt-4 flex-wrap bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 p-3 rounded-lg border border-gray-100 dark:border-white/10">
                  <select value={newRule.partner_code} onChange={(e) => setNewRule({ ...newRule, partner_code: e.target.value })} className="px-3 py-2 border border-gray-200 dark:border-white/10 rounded-lg text-xs font-semibold text-[var(--text-primary)]">
                    <option value="">Any Partner</option>
                    {partners.map(p => <option key={p.code} value={p.code}>{p.name} ({p.code})</option>)}
                  </select>
                  <input placeholder="Zone (optional)" value={newRule.zone} onChange={(e) => setNewRule({ ...newRule, zone: e.target.value })} className="px-3 py-2 border border-gray-200 dark:border-white/10 rounded-lg text-xs w-32 font-semibold" />
                  <input placeholder="Margin % override" type="number" value={newRule.margin_override_percentage} onChange={(e) => setNewRule({ ...newRule, margin_override_percentage: e.target.value })} className="px-3 py-2 border border-gray-200 dark:border-white/10 rounded-lg text-xs w-36 font-semibold" />
                  <input placeholder="Discount %" type="number" value={newRule.discount_percentage} onChange={(e) => setNewRule({ ...newRule, discount_percentage: e.target.value })} className="px-3 py-2 border border-gray-200 dark:border-white/10 rounded-lg text-xs w-32 font-semibold" />
                  <button onClick={async () => {
                    setRuleError('');
                    try {
                      await pricingAdminApi.createCustomerPricingRule(customerId, {
                        partner_code: newRule.partner_code || null,
                        zone: newRule.zone || null,
                        margin_override_percentage: newRule.margin_override_percentage ? parseFloat(newRule.margin_override_percentage) : null,
                        discount_percentage: newRule.discount_percentage ? parseFloat(newRule.discount_percentage) : null,
                      });
                      setNewRule({ partner_code: '', zone: '', margin_override_percentage: '', discount_percentage: '' });
                      const rules = await pricingAdminApi.listCustomerPricingRules(customerId);
                      setPricingRules(rules);
                    } catch (e: any) {
                      setRuleError(e?.message || 'Failed to add rule');
                    }
                  }} className="px-4 py-2 bg-[#171A17] text-white rounded-lg text-xs font-bold hover:bg-black transition-colors ml-auto">
                    Add Override
                  </button>
                </div>
                {ruleError && <div className="text-red-500 text-xs font-bold">{ruleError}</div>}
              </div>
            )}
          </>
        ) : null}

        {/* Quick KYC Document Preview Modal */}
        {previewDoc && (
          <div className="fixed inset-0 z-60 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="premium-bezel w-full max-w-2xl max-h-[85dvh] flex flex-col overflow-hidden">
              <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-white/10 bg-gray-50/80 dark:bg-gray-500/20 dark:bg-white/5">
                <div className="min-w-0">
                  <h4 className="font-bold text-sm text-gray-900 dark:text-white truncate">{previewDoc.name}</h4>
                  <p className="text-[11px] text-gray-500 dark:text-slate-400">Customer KYC Document Preview</p>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={previewDoc.url}
                    target="_blank"
                    rel="noreferrer"
                    className="premium-bezel p-1.5 hover:bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 text-gray-700 dark:text-slate-300"
                    title="Open in new tab"
                  >
                    <ExternalLink size={14} />
                  </a>
                  <button
                    onClick={() => setPreviewDoc(null)}
                    className="premium-bezel p-1.5 hover:bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 text-gray-500 dark:text-slate-400 hover:text-black"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              <div className="p-4 flex-1 overflow-auto bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 flex items-center justify-center min-h-[350px]">
                {previewDoc.isPdf ? (
                  <iframe
                    src={`${previewDoc.url}#view=FitH&toolbar=0`}
                    title={previewDoc.name}
                    className="premium-bezel w-full h-[60vh]"
                  />
                ) : (
                  <img
                    src={previewDoc.url}
                    alt={previewDoc.name}
                    className="max-h-[60dvh] max-w-full object-contain rounded-xl shadow-sm"
                  />
                )}
              </div>

              <div className="px-6 py-3 bg-white dark:bg-[var(--bg-card)] border-t border-gray-100 dark:border-white/10 flex items-center justify-between">
                <span className="text-xs text-gray-500 dark:text-slate-400 font-medium truncate max-w-xs">{previewDoc.name}</span>
                <button
                  onClick={() => setPreviewDoc(null)}
                  className="px-4 py-1.5 bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 hover:bg-gray-200 text-gray-800 dark:text-slate-200 text-xs font-bold rounded-xl"
                >
                  Close Preview
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
