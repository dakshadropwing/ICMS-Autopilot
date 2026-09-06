'use client';

import { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { crmApi, CRMLead, CRMActivity } from '@/lib/api';
import {
  Users, Search, Plus, Filter, ArrowUpRight, Phone, Mail,
  Building, Calendar, Clock, RefreshCw, CheckCircle2, UserCheck,
  Tag, AlertCircle, X, ChevronRight, MessageSquare, Send, Award, Package
} from 'lucide-react';
import {
  validateEmail, validatePhone, validateFullName, validatePositiveNumber
} from '@/lib/validation';
import PageIntro from '../PageIntro';

interface LeadsSectionProps {
  onOpenCreateQuote?: (lead: CRMLead) => void;
  onOpenCreateFollowup?: (lead: CRMLead) => void;
}

const STAGES = [
  'New', 'Contacted', 'Qualified', 'Requirement Identified',
  'Quotation Sent', 'Negotiation', 'Won', 'Lost'
];

const SOURCES = [
  'Website', 'Rate Calculator', 'Quote Request', 'Referral',
  'WhatsApp', 'Phone', 'Email', 'Social Media', 'Campaign', 'Manual Entry'
];

export default function LeadsSection({ onOpenCreateQuote, onOpenCreateFollowup }: LeadsSectionProps) {
  const searchParams = useSearchParams();
  const [leads, setLeads] = useState<CRMLead[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedStage, setSelectedStage] = useState('');
  const [selectedSource, setSelectedSource] = useState('');
  
  // Modals & Drawers
  const [selectedLead, setSelectedLead] = useState<CRMLead | null>(null);
  const [leadActivities, setLeadActivities] = useState<CRMActivity[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);

  useEffect(() => {
    if (searchParams?.get('action') === 'new') {
      setShowAddModal(true);
    }
  }, [searchParams]);
  const [showConvertModal, setShowConvertModal] = useState(false);
  const [newNote, setNewNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  // Add lead form state
  const [newLeadForm, setNewLeadForm] = useState({
    full_name: '',
    phone: '',
    email: '',
    company_name: '',
    source: 'Website',
    customer_type: 'individual',
    expected_monthly_shipments: 5,
    estimated_monthly_value: 10000,
    preferred_destination_countries: 'USA, UK, UAE',
    notes: '',
  });
  const [submittingLead, setSubmittingLead] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadLeads = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await crmApi.listLeads({
        query: search || undefined,
        stage: selectedStage || undefined,
        source: selectedSource || undefined,
      });
      setLeads(data || []);
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load leads. Please check your connection.');
      setLeads([]);
    } finally {
      setLoading(false);
    }
  }, [search, selectedStage, selectedSource]);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const data = await crmApi.listLeads({
          query: search || undefined,
          stage: selectedStage || undefined,
          source: selectedSource || undefined,
        });
        if (isMounted) {
          setLeads(data || []);
        }
      } catch (err: any) {
        if (isMounted) {
          setLoadError(err?.message || 'Unable to load leads. Please check your connection.');
          setLeads([]);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };
    load();
    return () => {
      isMounted = false;
    };
  }, [search, selectedStage, selectedSource]);

  const handleSelectLead = async (lead: CRMLead) => {
    setSelectedLead(lead);
    try {
      const acts = await crmApi.listActivities({ lead_id: lead.id });
      setLeadActivities(acts || []);
    } catch (e: any) {
      // Safe fallback
    }
  };

  const handleStageChange = async (leadId: number, newStage: string) => {
    try {
      await crmApi.updateLeadStage(leadId, { pipeline_stage: newStage });
      loadLeads();
      if (selectedLead && selectedLead.id === leadId) {
        setSelectedLead({ ...selectedLead, pipeline_stage: newStage });
      }
    } catch (err: any) {
      alert(err.message || 'Failed to update stage');
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLead || !newNote.trim()) return;
    setSavingNote(true);
    try {
      await crmApi.createActivity({
        lead_id: selectedLead.id,
        activity_type: 'Note',
        notes: newNote,
      });
      setNewNote('');
      const acts = await crmApi.listActivities({ lead_id: selectedLead.id });
      setLeadActivities(acts);
    } catch (err: any) {
      alert(err.message || 'Failed to log note');
    } finally {
      setSavingNote(false);
    }
  };

  const handleCreateLead = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};

    const nameCheck = validateFullName(newLeadForm.full_name, 'Full Name');
    if (!nameCheck.valid) {
      errors.full_name = nameCheck.message!;
    }

    const phoneCheck = validatePhone(newLeadForm.phone, true);
    if (!phoneCheck.valid) {
      errors.phone = phoneCheck.message!;
    }

    if (newLeadForm.email && newLeadForm.email.trim()) {
      const emailCheck = validateEmail(newLeadForm.email, false);
      if (!emailCheck.valid) {
        errors.email = emailCheck.message!;
      }
    }

    const shipmentsCheck = validatePositiveNumber(newLeadForm.expected_monthly_shipments, 'Estimated Monthly Shipments', 0);
    if (!shipmentsCheck.valid) {
      errors.expected_monthly_shipments = shipmentsCheck.message!;
    }

    const valueCheck = validatePositiveNumber(newLeadForm.estimated_monthly_value, 'Estimated Monthly Value', 0);
    if (!valueCheck.valid) {
      errors.estimated_monthly_value = valueCheck.message!;
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError('Please resolve the highlighted errors below.');
      return;
    }

    setSubmittingLead(true);
    setFormError('');
    setFieldErrors({});
    try {
      await crmApi.createLead({
        ...newLeadForm,
        full_name: newLeadForm.full_name.trim(),
        phone: newLeadForm.phone.trim(),
        email: newLeadForm.email ? newLeadForm.email.trim() : undefined,
        company_name: newLeadForm.company_name ? newLeadForm.company_name.trim() : undefined,
      });
      setShowAddModal(false);
      setNewLeadForm({
        full_name: '',
        phone: '',
        email: '',
        company_name: '',
        source: 'Website',
        customer_type: 'individual',
        expected_monthly_shipments: 5,
        estimated_monthly_value: 10000,
        preferred_destination_countries: 'USA, UK, UAE',
        notes: '',
      });
      setFieldErrors({});
      loadLeads();
    } catch (err: any) {
      setFormError(err.message || 'Failed to create lead');
    } finally {
      setSubmittingLead(false);
    }
  };

  const handleConvertLead = async () => {
    if (!selectedLead) return;
    try {
      const res = await crmApi.convertLead(selectedLead.id, {
        create_new_customer: true,
        customer_name: selectedLead.full_name,
        customer_phone: selectedLead.phone,
        customer_email: selectedLead.email || undefined,
      });
      alert(res.message);
      setShowConvertModal(false);
      setSelectedLead(null);
      loadLeads();
    } catch (err: any) {
      alert(err.message || 'Failed to convert lead');
    }
  };

  return (
    <div className="space-y-6">
      <PageIntro
        icon={Users}
        title="Leads"
        description="Track incoming sales leads, log calls and notes, move them through pipeline stages, and convert qualified leads into customers."
        stat={`${leads.length} leads`}
      />
      {/* Search and Filters Bar */}
      <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-1 items-center gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
            <input
              type="text"
              placeholder="Search leads by name, company, phone, email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30 focus:border-[#1d4ed8] transition-all"
            />
          </div>

          <select
            value={selectedStage}
            onChange={(e) => setSelectedStage(e.target.value)}
            className="bg-gray-50 border border-gray-200 rounded-lg px-4 py-2.5 text-sm font-semibold text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30"
          >
            <option value="">All Stages</option>
            {STAGES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          <select
            value={selectedSource}
            onChange={(e) => setSelectedSource(e.target.value)}
            className="bg-gray-50 border border-gray-200 rounded-lg px-4 py-2.5 text-sm font-semibold text-gray-700 focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30 hidden sm:block"
          >
            <option value="">All Sources</option>
            {SOURCES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={loadLeads}
            className="p-2.5 text-gray-500 hover:text-[#171A17] bg-gray-50 hover:bg-gray-100 rounded-lg border border-gray-200 transition-colors"
          >
            <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center space-x-2 px-5 py-2.5 bg-[#1d4ed8] hover:bg-[#1e40af] text-white rounded-lg font-bold text-sm shadow-md transition-all hover:scale-105"
          >
            <Plus size={18} />
            <span>Add Lead</span>
          </button>
        </div>
      </div>

      {loadError && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg flex items-center justify-between">
          <span className="text-sm">{loadError}</span>
          <button onClick={loadLeads} className="px-3 py-1 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-bold">
            Retry
          </button>
        </div>
      )}

      {/* Leads Table */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-gray-500 uppercase text-[11px] font-bold tracking-wider border-b border-gray-100">
              <tr>
                <th className="px-6 py-4">Lead Name & Company</th>
                <th className="px-6 py-4">Contact</th>
                <th className="px-6 py-4">Source</th>
                <th className="px-6 py-4">Score & Priority</th>
                <th className="px-6 py-4">Pipeline Stage</th>
                <th className="px-6 py-4">Est. Monthly</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {leads.length > 0 ? (
                leads.map((lead) => (
                  <tr key={lead.id} className="hover:bg-[#1d4ed8]/5 transition-colors cursor-pointer" onClick={() => handleSelectLead(lead)}>
                    <td className="px-6 py-4">
                      <div className="font-bold text-[#171A17]">{lead.full_name}</div>
                      {lead.company_name && (
                        <div className="text-xs text-gray-500 flex items-center mt-0.5">
                          <Building size={12} className="mr-1 text-gray-400" />
                          <span>{lead.company_name}</span>
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-4 text-gray-600">
                      <div className="font-medium text-xs text-[#171A17]">{lead.phone}</div>
                      {lead.email && <div className="text-[11px] text-gray-400 truncate max-w-[160px]">{lead.email}</div>}
                    </td>
                    <td className="px-6 py-4">
                      <span className="px-2.5 py-1 bg-gray-100 text-gray-700 rounded-lg text-xs font-semibold">
                        {lead.source}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center space-x-2">
                        <span className={`px-2 py-0.5 rounded-md text-xs font-bold ${
                          lead.score_category === 'Hot' ? 'bg-red-100 text-red-700' :
                          lead.score_category === 'Warm' ? 'bg-amber-100 text-amber-700' :
                          'bg-blue-100 text-blue-700'
                        }`}>
                          {lead.lead_score} pts ({lead.score_category})
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                      <select
                        value={lead.pipeline_stage}
                        onChange={(e) => handleStageChange(lead.id, e.target.value)}
                        className={`text-xs font-bold px-3 py-1.5 rounded-xl border focus:outline-none ${
                          lead.pipeline_stage === 'Won' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                          lead.pipeline_stage === 'Lost' ? 'bg-red-50 text-red-700 border-red-200' :
                          'bg-white text-gray-700 border-gray-200'
                        }`}
                      >
                        {STAGES.map((stg) => (
                          <option key={stg} value={stg}>{stg}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-6 py-4 font-bold text-[#171A17]">
                      ₹{(lead.estimated_monthly_value || 0).toLocaleString()}
                    </td>
                    <td className="px-6 py-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end space-x-2">
                        <button
                          onClick={() => handleSelectLead(lead)}
                          className="px-3 py-1.5 bg-gray-100 hover:bg-[#1d4ed8] hover:text-white rounded-xl text-xs font-bold text-gray-700 transition-colors"
                        >
                          View 360
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-gray-400">
                    <Users size={32} className="mx-auto text-gray-300 mb-2" />
                    <p className="font-semibold text-gray-600">No leads found</p>
                    <p className="text-xs text-gray-400 mt-1">Try adjusting your filters or click "Add Lead" to create a new one.</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Lead Detail Drawer / Modal */}
      {selectedLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <div className="bg-white rounded-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-8 shadow-2xl border border-gray-100 space-y-6">
            <div className="flex items-start justify-between border-b border-gray-100 pb-5">
              <div>
                <div className="flex items-center space-x-3">
                  <h3 className="text-2xl font-black text-[#171A17]">{selectedLead.full_name}</h3>
                  <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${
                    selectedLead.score_category === 'Hot' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'
                  }`}>
                    {selectedLead.score_category} Lead ({selectedLead.lead_score} pts)
                  </span>
                </div>
                <div className="text-sm text-gray-500 mt-1 flex items-center space-x-3">
                  <span>{selectedLead.company_name || 'Individual Client'}</span>
                  <span>·</span>
                  <span>{selectedLead.phone}</span>
                  {selectedLead.email && <><span>·</span><span>{selectedLead.email}</span></>}
                </div>
              </div>
              <button onClick={() => setSelectedLead(null)} className="text-gray-400 hover:text-gray-600">
                <X size={24} />
              </button>
            </div>

            {/* Quick Actions inside Drawer */}
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                onClick={() => {
                  const query = new URLSearchParams({
                    sender_name: selectedLead.full_name || '',
                    sender_phone: selectedLead.phone || '',
                    sender_email: selectedLead.email || '',
                    receiver_country: selectedLead.preferred_destination_countries ? selectedLead.preferred_destination_countries.split(',')[0].trim() : 'United Kingdom',
                  });
                  window.location.href = `/booking?${query.toString()}`;
                }}
                className="px-4 py-2 bg-[#2C6E35] text-white rounded-xl text-xs font-bold hover:bg-[#1f5026] transition-colors flex items-center space-x-1.5 shadow-sm"
              >
                <Package size={14} />
                <span>Create Booking</span>
              </button>
              <button
                onClick={() => {
                  onOpenCreateQuote?.(selectedLead);
                  setSelectedLead(null);
                }}
                className="px-4 py-2 bg-[#1d4ed8] text-white rounded-xl text-xs font-bold hover:bg-[#1e40af] transition-colors"
              >
                Create Quotation
              </button>
              <button
                onClick={() => {
                  onOpenCreateFollowup?.(selectedLead);
                  setSelectedLead(null);
                }}
                className="px-4 py-2 bg-gray-100 text-gray-800 rounded-xl text-xs font-bold hover:bg-gray-200 transition-colors"
              >
                Schedule Follow-up
              </button>
              {selectedLead.status !== 'converted' && (
                <button
                  onClick={() => setShowConvertModal(true)}
                  className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 transition-colors flex items-center space-x-1.5"
                >
                  <UserCheck size={14} />
                  <span>Convert to Customer</span>
                </button>
              )}
            </div>

            {/* Overview Details */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 bg-gray-50 p-5 rounded-lg">
              <div>
                <span className="text-[10px] text-gray-400 uppercase font-bold">Source</span>
                <div className="text-sm font-bold text-gray-800 mt-0.5">{selectedLead.source}</div>
              </div>
              <div>
                <span className="text-[10px] text-gray-400 uppercase font-bold">Stage</span>
                <div className="text-sm font-bold text-gray-800 mt-0.5">{selectedLead.pipeline_stage}</div>
              </div>
              <div>
                <span className="text-[10px] text-gray-400 uppercase font-bold">Est. Monthly Shipments</span>
                <div className="text-sm font-bold text-gray-800 mt-0.5">{selectedLead.expected_monthly_shipments} pkgs</div>
              </div>
              <div>
                <span className="text-[10px] text-gray-400 uppercase font-bold">Est. Monthly Value</span>
                <div className="text-sm font-bold text-gray-800 mt-0.5">₹{(selectedLead.estimated_monthly_value || 0).toLocaleString()}</div>
              </div>
            </div>

            {/* Interaction Log & Add Note */}
            <div className="space-y-4">
              <h4 className="font-bold text-[#171A17] flex items-center space-x-2">
                <MessageSquare size={16} className="text-[#1d4ed8]" />
                <span>Activities & Interaction Timeline</span>
              </h4>

              <form onSubmit={handleAddNote} className="flex gap-2">
                <input
                  type="text"
                  placeholder="Add a call note, meeting takeaway or update..."
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  className="flex-1 px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30"
                />
                <button
                  type="submit"
                  disabled={savingNote || !newNote.trim()}
                  className="px-5 py-2.5 bg-[#1d4ed8] text-white rounded-xl text-sm font-bold hover:bg-[#1e40af] disabled:opacity-50 flex items-center space-x-1.5"
                >
                  <Send size={14} />
                  <span>Log</span>
                </button>
              </form>

              <div className="space-y-2 max-h-60 overflow-y-auto">
                {leadActivities.length > 0 ? (
                  leadActivities.map((act) => (
                    <div key={act.id} className="p-3 bg-gray-50 rounded-xl border border-gray-100 text-xs">
                      <div className="flex justify-between items-center text-gray-400 mb-1">
                        <span className="font-bold text-gray-700">{act.activity_type}</span>
                        <span>{new Date(act.created_at).toLocaleString()}</span>
                      </div>
                      <p className="text-gray-800 font-medium">{act.notes}</p>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-gray-400 italic">No activity logs recorded for this lead yet.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Convert Lead Confirmation Modal */}
      {showConvertModal && selectedLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <div className="bg-white rounded-xl max-w-md w-full p-8 shadow-2xl space-y-6">
            <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-lg flex items-center justify-center">
              <UserCheck size={24} />
            </div>
            <div>
              <h3 className="text-xl font-bold text-[#171A17]">Convert Lead into Customer?</h3>
              <p className="text-sm text-gray-500 mt-2">
                This will automatically link or create a registered Customer account for <strong>{selectedLead.full_name}</strong> ({selectedLead.phone}) and preserve all quotations and activity history.
              </p>
            </div>
            <div className="flex space-x-3 pt-2">
              <button
                onClick={() => setShowConvertModal(false)}
                className="flex-1 py-2.5 border border-gray-200 text-gray-700 rounded-xl text-sm font-semibold hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={handleConvertLead}
                className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-bold shadow-md"
              >
                Confirm Conversion
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Lead Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <div className="bg-white rounded-xl max-w-lg w-full p-8 shadow-2xl space-y-6 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-3 border-b border-gray-100">
              <h3 className="text-xl font-bold text-[#171A17]">Add New Sales Lead</h3>
              <button onClick={() => setShowAddModal(false)} className="text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>

            {formError && (
              <div className="p-3 bg-red-50 text-red-600 rounded-xl text-xs flex items-center space-x-2">
                <AlertCircle size={14} />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleCreateLead} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={newLeadForm.full_name}
                  onChange={(e) => {
                    setNewLeadForm({ ...newLeadForm, full_name: e.target.value });
                    if (fieldErrors.full_name) setFieldErrors(fe => { const c = { ...fe }; delete c.full_name; return c; });
                  }}
                  placeholder="e.g. Ramesh Patel"
                  className={`w-full px-4 py-2.5 bg-gray-50 border rounded-xl text-sm focus:outline-none focus:ring-2 ${
                    fieldErrors.full_name ? 'border-red-400 bg-red-50/30 focus:ring-red-300' : 'border-gray-200 focus:ring-[#1d4ed8]/30'
                  }`}
                />
                {fieldErrors.full_name && (
                  <p className="text-xs text-red-600 font-semibold mt-1 flex items-center gap-1">
                    <AlertCircle size={12} /> {fieldErrors.full_name}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Phone Number *</label>
                  <input
                    type="text"
                    required
                    value={newLeadForm.phone}
                    onChange={(e) => {
                      setNewLeadForm({ ...newLeadForm, phone: e.target.value });
                      if (fieldErrors.phone) setFieldErrors(fe => { const c = { ...fe }; delete c.phone; return c; });
                    }}
                    placeholder="+91 98765 43210"
                    className={`w-full px-4 py-2.5 bg-gray-50 border rounded-xl text-sm focus:outline-none focus:ring-2 ${
                      fieldErrors.phone ? 'border-red-400 bg-red-50/30 focus:ring-red-300' : 'border-gray-200 focus:ring-[#1d4ed8]/30'
                    }`}
                  />
                  {fieldErrors.phone && (
                    <p className="text-xs text-red-600 font-semibold mt-1 flex items-center gap-1">
                      <AlertCircle size={12} /> {fieldErrors.phone}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    value={newLeadForm.email}
                    onChange={(e) => {
                      setNewLeadForm({ ...newLeadForm, email: e.target.value });
                      if (fieldErrors.email) setFieldErrors(fe => { const c = { ...fe }; delete c.email; return c; });
                    }}
                    placeholder="client@company.com"
                    className={`w-full px-4 py-2.5 bg-gray-50 border rounded-xl text-sm focus:outline-none focus:ring-2 ${
                      fieldErrors.email ? 'border-red-400 bg-red-50/30 focus:ring-red-300' : 'border-gray-200 focus:ring-[#1d4ed8]/30'
                    }`}
                  />
                  {fieldErrors.email && (
                    <p className="text-xs text-red-600 font-semibold mt-1 flex items-center gap-1">
                      <AlertCircle size={12} /> {fieldErrors.email}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Company Name</label>
                  <input
                    type="text"
                    value={newLeadForm.company_name}
                    onChange={(e) => setNewLeadForm({ ...newLeadForm, company_name: e.target.value })}
                    placeholder="Patel Textiles LLP"
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Lead Source</label>
                  <select
                    value={newLeadForm.source}
                    onChange={(e) => setNewLeadForm({ ...newLeadForm, source: e.target.value })}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30"
                  >
                    {SOURCES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Est. Monthly Shipments</label>
                  <input
                    type="number"
                    min={0}
                    value={newLeadForm.expected_monthly_shipments}
                    onChange={(e) => {
                      setNewLeadForm({ ...newLeadForm, expected_monthly_shipments: Number(e.target.value) });
                      if (fieldErrors.expected_monthly_shipments) setFieldErrors(fe => { const c = { ...fe }; delete c.expected_monthly_shipments; return c; });
                    }}
                    className={`w-full px-4 py-2.5 bg-gray-50 border rounded-xl text-sm focus:outline-none focus:ring-2 ${
                      fieldErrors.expected_monthly_shipments ? 'border-red-400 bg-red-50/30 focus:ring-red-300' : 'border-gray-200 focus:ring-[#1d4ed8]/30'
                    }`}
                  />
                  {fieldErrors.expected_monthly_shipments && (
                    <p className="text-xs text-red-600 font-semibold mt-1">{fieldErrors.expected_monthly_shipments}</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Est. Monthly Value (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={newLeadForm.estimated_monthly_value}
                    onChange={(e) => {
                      setNewLeadForm({ ...newLeadForm, estimated_monthly_value: Number(e.target.value) });
                      if (fieldErrors.estimated_monthly_value) setFieldErrors(fe => { const c = { ...fe }; delete c.estimated_monthly_value; return c; });
                    }}
                    className={`w-full px-4 py-2.5 bg-gray-50 border rounded-xl text-sm focus:outline-none focus:ring-2 ${
                      fieldErrors.estimated_monthly_value ? 'border-red-400 bg-red-50/30 focus:ring-red-300' : 'border-gray-200 focus:ring-[#1d4ed8]/30'
                    }`}
                  />
                  {fieldErrors.estimated_monthly_value && (
                    <p className="text-xs text-red-600 font-semibold mt-1">{fieldErrors.estimated_monthly_value}</p>
                  )}
                </div>
              </div>

              <div className="flex space-x-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="flex-1 py-2.5 border border-gray-200 text-gray-700 rounded-xl text-sm font-semibold hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingLead}
                  className="flex-1 py-2.5 bg-[#1d4ed8] hover:bg-[#1e40af] text-white rounded-xl text-sm font-bold shadow-md disabled:opacity-50"
                >
                  {submittingLead ? 'Saving...' : 'Create Lead'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
