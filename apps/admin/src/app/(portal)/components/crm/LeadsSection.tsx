'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { crmApi, CRMLead, CRMActivity } from '@/lib/api';
import {
  Users, Search, Plus, Filter, ArrowUpRight, Phone, Mail,
  Building, Calendar, Clock, RefreshCw, CheckCircle2, UserCheck,
  Tag, AlertCircle, X, ChevronRight, MessageSquare, Send, Award, Package,
  ArrowUpDown, ArrowUp, ArrowDown, Pencil, Trash2
} from 'lucide-react';
import {
  validateEmail, validatePhone, validateFullName, validatePositiveNumber
} from '@/lib/validation';
import PageIntro from '../PageIntro';
import PortalModal from '../PortalModal';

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

type LeadSortKey = 'full_name' | 'phone' | 'source' | 'lead_score' | 'pipeline_stage' | 'estimated_monthly_value';

export default function LeadsSection({ onOpenCreateQuote, onOpenCreateFollowup }: LeadsSectionProps) {
  const searchParams = useSearchParams();
  const [leads, setLeads] = useState<CRMLead[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedStage, setSelectedStage] = useState('');
  const [selectedSource, setSelectedSource] = useState('');
  const [colFilters, setColFilters] = useState({
    name: '',
    contact: '',
    source: '',
    score: '',
    stage: '',
    value: '',
  });
  const [sortConfig, setSortConfig] = useState<{ key: LeadSortKey; dir: 'asc' | 'desc' } | null>({ key: 'lead_score', dir: 'desc' });
  
  // Modals & Drawers
  const [selectedLead, setSelectedLead] = useState<CRMLead | null>(null);
  const [leadActivities, setLeadActivities] = useState<CRMActivity[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);

  useEffect(() => {
    if (searchParams?.get('action') === 'new') {
      setShowAddModal(true);
    }
    const stage = searchParams?.get('stage');
    if (stage) {
      setSelectedStage(stage);
    }
    const source = searchParams?.get('source');
    if (source) {
      setSelectedSource(source);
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

  // Edit lead state
  const [editingLead, setEditingLead] = useState<CRMLead | null>(null);
  const [editLeadForm, setEditLeadForm] = useState({
    full_name: '',
    phone: '',
    email: '',
    company_name: '',
    source: 'Website',
    customer_type: 'individual',
    pipeline_stage: 'New',
    priority: 'medium',
    expected_monthly_shipments: 5,
    estimated_monthly_value: 10000,
    preferred_destination_countries: '',
    notes: '',
  });
  const [submittingEditLead, setSubmittingEditLead] = useState(false);
  const [editFormError, setEditFormError] = useState('');
  const [editFieldErrors, setEditFieldErrors] = useState<Record<string, string>>({});

  // Delete lead state
  const [deletingLead, setDeletingLead] = useState<CRMLead | null>(null);
  const [deletingLoading, setDeletingLoading] = useState(false);

  const [submittingLead, setSubmittingLead] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadLeads = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await crmApi.listLeads({});
      setLeads(data || []);
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load leads. Please check your connection.');
      setLeads([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLeads();
  }, [loadLeads]);

  const filteredLeads = useMemo(() => {
    return leads.filter(lead => {
      // Global Search
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchesGlobal =
          lead.full_name.toLowerCase().includes(q) ||
          (lead.company_name && lead.company_name.toLowerCase().includes(q)) ||
          (lead.phone && lead.phone.toLowerCase().includes(q)) ||
          (lead.email && lead.email.toLowerCase().includes(q));
        if (!matchesGlobal) return false;
      }

      // Stage / Source dropdowns
      if (selectedStage && lead.pipeline_stage !== selectedStage) return false;
      if (selectedSource && lead.source !== selectedSource) return false;

      // Per-column
      if (colFilters.name) {
        const q = colFilters.name.toLowerCase();
        const nMatch = lead.full_name.toLowerCase().includes(q) || (lead.company_name || '').toLowerCase().includes(q);
        if (!nMatch) return false;
      }
      if (colFilters.contact) {
        const q = colFilters.contact.toLowerCase();
        const cMatch = (lead.phone || '').toLowerCase().includes(q) || (lead.email || '').toLowerCase().includes(q);
        if (!cMatch) return false;
      }
      if (colFilters.source && !lead.source.toLowerCase().includes(colFilters.source.toLowerCase())) return false;
      if (colFilters.score) {
        const scoreStr = `${lead.lead_score} ${lead.score_category}`.toLowerCase();
        if (!scoreStr.includes(colFilters.score.toLowerCase())) return false;
      }
      if (colFilters.stage && !lead.pipeline_stage.toLowerCase().includes(colFilters.stage.toLowerCase())) return false;
      if (colFilters.value && !(lead.estimated_monthly_value || 0).toString().includes(colFilters.value)) return false;

      return true;
    });
  }, [leads, search, selectedStage, selectedSource, colFilters]);

  const sortedLeads = useMemo(() => {
    if (!sortConfig) return filteredLeads;
    return [...filteredLeads].sort((a, b) => {
      let valA: any = a[sortConfig.key];
      let valB: any = b[sortConfig.key];

      if (typeof valA === 'number' && typeof valB === 'number') {
        return sortConfig.dir === 'asc' ? valA - valB : valB - valA;
      }

      const strA = String(valA || '').toLowerCase();
      const strB = String(valB || '').toLowerCase();
      return sortConfig.dir === 'asc' ? strA.localeCompare(strB) : strB.localeCompare(strA);
    });
  }, [filteredLeads, sortConfig]);

  const handleSort = (key: LeadSortKey) => {
    setSortConfig(current => {
      if (!current || current.key !== key) return { key, dir: 'asc' };
      if (current.dir === 'asc') return { key, dir: 'desc' };
      return null;
    });
  };

  const activeFilterCount = useMemo(() => {
    let cnt = 0;
    if (search) cnt++;
    if (selectedStage) cnt++;
    if (selectedSource) cnt++;
    if (colFilters.name) cnt++;
    if (colFilters.contact) cnt++;
    if (colFilters.source) cnt++;
    if (colFilters.score) cnt++;
    if (colFilters.stage) cnt++;
    if (colFilters.value) cnt++;
    return cnt;
  }, [search, selectedStage, selectedSource, colFilters]);

  const clearAllFilters = () => {
    setSearch('');
    setSelectedStage('');
    setSelectedSource('');
    setColFilters({ name: '', contact: '', source: '', score: '', stage: '', value: '' });
  };

  const renderSortIcon = (key: LeadSortKey) => {
    if (!sortConfig || sortConfig.key !== key) return <ArrowUpDown size={12} className="text-gray-400 opacity-60 group-hover:opacity-100" />;
    return sortConfig.dir === 'asc' ? <ArrowUp size={12} className="text-[var(--brand-hover)] font-bold" /> : <ArrowDown size={12} className="text-[var(--brand-hover)] font-bold" />;
  };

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

  const handleOpenEditLead = (lead: CRMLead) => {
    setEditingLead(lead);
    setEditLeadForm({
      full_name: lead.full_name || '',
      phone: lead.phone || '',
      email: lead.email || '',
      company_name: lead.company_name || '',
      source: lead.source || 'Website',
      customer_type: lead.customer_type || 'individual',
      pipeline_stage: lead.pipeline_stage || 'New',
      priority: lead.priority || 'medium',
      expected_monthly_shipments: lead.expected_monthly_shipments ?? 5,
      estimated_monthly_value: lead.estimated_monthly_value ?? 10000,
      preferred_destination_countries: lead.preferred_destination_countries || '',
      notes: lead.notes || '',
    });
    setEditFormError('');
    setEditFieldErrors({});
  };

  const handleUpdateLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLead) return;
    const errors: Record<string, string> = {};

    const nameCheck = validateFullName(editLeadForm.full_name, 'Full Name');
    if (!nameCheck.valid) errors.full_name = nameCheck.message!;

    const phoneCheck = validatePhone(editLeadForm.phone, true);
    if (!phoneCheck.valid) errors.phone = phoneCheck.message!;

    if (editLeadForm.email && editLeadForm.email.trim()) {
      const emailCheck = validateEmail(editLeadForm.email, false);
      if (!emailCheck.valid) errors.email = emailCheck.message!;
    }

    if (Object.keys(errors).length > 0) {
      setEditFieldErrors(errors);
      setEditFormError('Please resolve the highlighted errors below.');
      return;
    }

    setSubmittingEditLead(true);
    setEditFormError('');
    setEditFieldErrors({});
    try {
      const updated = await crmApi.updateLead(editingLead.id, {
        ...editLeadForm,
        full_name: editLeadForm.full_name.trim(),
        phone: editLeadForm.phone.trim(),
        email: editLeadForm.email ? editLeadForm.email.trim() : undefined,
        company_name: editLeadForm.company_name ? editLeadForm.company_name.trim() : undefined,
      });
      setEditingLead(null);
      if (selectedLead && selectedLead.id === updated.id) {
        setSelectedLead(updated);
      }
      loadLeads();
    } catch (err: any) {
      setEditFormError(err.message || 'Failed to update lead');
    } finally {
      setSubmittingEditLead(false);
    }
  };

  const handleDeleteLead = async () => {
    if (!deletingLead) return;
    setDeletingLoading(true);
    try {
      await crmApi.deleteLead(deletingLead.id);
      if (selectedLead && selectedLead.id === deletingLead.id) {
        setSelectedLead(null);
      }
      setDeletingLead(null);
      loadLeads();
    } catch (err: any) {
      alert(err.message || 'Failed to delete lead');
    } finally {
      setDeletingLoading(false);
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
    <div className="flex flex-col gap-6">
      <PageIntro
        icon={Users}
        title="Leads"
        description="Track incoming sales leads, log calls and notes, move them through pipeline stages, and convert qualified leads into customers."
        stat={`${leads.length} leads`}
      />
      {/* Search and Filters Bar */}
      <div className="premium-bezel p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-1 items-center gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
            <input
              type="text"
              placeholder="Search leads by name, company, phone, email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30 focus:border-[var(--brand-hover)] transition-all"
            />
          </div>

          <select
            value={selectedStage}
            onChange={(e) => setSelectedStage(e.target.value)}
            className="bg-gray-50 border border-gray-200 rounded-lg px-4 py-2.5 text-sm font-semibold text-gray-700 focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
          >
            <option value="">All Stages</option>
            {STAGES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          <select
            value={selectedSource}
            onChange={(e) => setSelectedSource(e.target.value)}
            className="bg-gray-50 border border-gray-200 rounded-lg px-4 py-2.5 text-sm font-semibold text-gray-700 focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30 hidden sm:block"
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
            className="flex items-center space-x-2 px-5 py-2.5 bg-[var(--brand-hover)] hover:bg-[#14501C] text-white rounded-lg font-bold text-sm shadow-md transition-all hover:scale-105"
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

      {/* Active Filter Chips */}
      {activeFilterCount > 0 && (
        <div className="px-5 py-2.5 bg-gray-50 border border-gray-100 rounded-xl flex items-center justify-between flex-wrap gap-2 text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-bold text-gray-500 flex items-center gap-1">
              <Filter size={12} /> Active Filters ({activeFilterCount}):
            </span>
            {search && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                Search: "{search}"
                <button onClick={() => setSearch('')} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
              </span>
            )}
            {selectedStage && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                Stage: {selectedStage}
                <button onClick={() => setSelectedStage('')} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
              </span>
            )}
            {selectedSource && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                Source: {selectedSource}
                <button onClick={() => setSelectedSource('')} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
              </span>
            )}
            {colFilters.name && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                Name: "{colFilters.name}"
                <button onClick={() => setColFilters(f => ({ ...f, name: '' }))} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
              </span>
            )}
            {colFilters.contact && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                Contact: "{colFilters.contact}"
                <button onClick={() => setColFilters(f => ({ ...f, contact: '' }))} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
              </span>
            )}
            {colFilters.source && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                Source Col: "{colFilters.source}"
                <button onClick={() => setColFilters(f => ({ ...f, source: '' }))} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
              </span>
            )}
            {colFilters.score && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                Score: "{colFilters.score}"
                <button onClick={() => setColFilters(f => ({ ...f, score: '' }))} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
              </span>
            )}
            {colFilters.stage && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                Stage Col: "{colFilters.stage}"
                <button onClick={() => setColFilters(f => ({ ...f, stage: '' }))} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
              </span>
            )}
            {colFilters.value && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                Value: "{colFilters.value}"
                <button onClick={() => setColFilters(f => ({ ...f, value: '' }))} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
              </span>
            )}
          </div>
          <button onClick={clearAllFilters} className="text-[var(--brand-hover)] hover:underline font-bold text-xs">
            Clear All
          </button>
        </div>
      )}

      {/* Leads Table */}
      <div className="premium-bezel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-gray-500 uppercase text-[11px] font-bold tracking-wider border-b border-gray-100">
              <tr>
                <th onClick={() => handleSort('full_name')} className="px-6 py-4 cursor-pointer group select-none">
                  <div className="flex items-center gap-1.5">
                    <span>Lead Name & Company</span>
                    {renderSortIcon('full_name')}
                  </div>
                </th>
                <th onClick={() => handleSort('phone')} className="px-6 py-4 cursor-pointer group select-none">
                  <div className="flex items-center gap-1.5">
                    <span>Contact</span>
                    {renderSortIcon('phone')}
                  </div>
                </th>
                <th onClick={() => handleSort('source')} className="px-6 py-4 cursor-pointer group select-none">
                  <div className="flex items-center gap-1.5">
                    <span>Source</span>
                    {renderSortIcon('source')}
                  </div>
                </th>
                <th onClick={() => handleSort('lead_score')} className="px-6 py-4 cursor-pointer group select-none">
                  <div className="flex items-center gap-1.5">
                    <span>Score & Priority</span>
                    {renderSortIcon('lead_score')}
                  </div>
                </th>
                <th onClick={() => handleSort('pipeline_stage')} className="px-6 py-4 cursor-pointer group select-none">
                  <div className="flex items-center gap-1.5">
                    <span>Pipeline Stage</span>
                    {renderSortIcon('pipeline_stage')}
                  </div>
                </th>
                <th onClick={() => handleSort('estimated_monthly_value')} className="px-6 py-4 cursor-pointer group select-none">
                  <div className="flex items-center gap-1.5">
                    <span>Est. Monthly</span>
                    {renderSortIcon('estimated_monthly_value')}
                  </div>
                </th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
              {/* Per column search row */}
              <tr className="bg-gray-50/70 border-t border-b border-gray-200">
                <td className="px-4 py-1.5">
                  <input
                    type="text"
                    placeholder="Filter name..."
                    value={colFilters.name}
                    onChange={e => setColFilters(f => ({ ...f, name: e.target.value }))}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-md text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white outline-none"
                  />
                </td>
                <td className="px-4 py-1.5">
                  <input
                    type="text"
                    placeholder="Filter contact..."
                    value={colFilters.contact}
                    onChange={e => setColFilters(f => ({ ...f, contact: e.target.value }))}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-md text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white outline-none"
                  />
                </td>
                <td className="px-4 py-1.5">
                  <input
                    type="text"
                    placeholder="Filter source..."
                    value={colFilters.source}
                    onChange={e => setColFilters(f => ({ ...f, source: e.target.value }))}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-md text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white outline-none"
                  />
                </td>
                <td className="px-4 py-1.5">
                  <input
                    type="text"
                    placeholder="Filter score..."
                    value={colFilters.score}
                    onChange={e => setColFilters(f => ({ ...f, score: e.target.value }))}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-md text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white outline-none"
                  />
                </td>
                <td className="px-4 py-1.5">
                  <input
                    type="text"
                    placeholder="Filter stage..."
                    value={colFilters.stage}
                    onChange={e => setColFilters(f => ({ ...f, stage: e.target.value }))}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-md text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white outline-none"
                  />
                </td>
                <td className="px-4 py-1.5">
                  <input
                    type="text"
                    placeholder="Filter est value..."
                    value={colFilters.value}
                    onChange={e => setColFilters(f => ({ ...f, value: e.target.value }))}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-md text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white outline-none"
                  />
                </td>
                <td className="px-4 py-1.5"></td>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {sortedLeads.length > 0 ? (
                sortedLeads.map((lead) => (
                  <tr key={lead.id} className="hover:bg-[var(--brand-hover)]/5 transition-colors cursor-pointer" onClick={() => handleSelectLead(lead)}>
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
                          lead.score_category === 'Hot' ? 'bg-slate-100 text-slate-800' :
                          lead.score_category === 'Warm' ? 'bg-slate-100 text-slate-700' :
                          'bg-slate-100 text-slate-700'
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
                          lead.pipeline_stage === 'Won' ? 'bg-slate-800 text-white border-slate-700' :
                          lead.pipeline_stage === 'Lost' ? 'bg-slate-100 text-slate-800 border-slate-300' :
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
                      <div className="flex items-center justify-end space-x-1.5">
                        <button
                          onClick={() => handleSelectLead(lead)}
                          className="px-2.5 py-1.5 bg-gray-100 hover:bg-[var(--brand-hover)] hover:text-white rounded-lg text-xs font-bold text-gray-700 transition-colors"
                          title="View Lead 360"
                        >
                          View 360
                        </button>
                        <button
                          onClick={() => handleOpenEditLead(lead)}
                          className="p-1.5 bg-gray-100 hover:bg-blue-600 hover:text-white rounded-lg text-gray-600 transition-colors"
                          title="Edit Lead"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          onClick={() => setDeletingLead(lead)}
                          className="p-1.5 bg-gray-100 hover:bg-red-600 hover:text-white rounded-lg text-gray-600 transition-colors"
                          title="Delete Lead"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-gray-400">
                    <Users size={32} className="mx-auto text-gray-300 mb-2" />
                    <p className="font-semibold text-gray-600">No leads found matching criteria</p>
                    <p className="text-xs text-gray-400 mt-1">Try adjusting your active filters or clear them.</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {!loading && sortedLeads.length > 0 && (
          <div className="px-6 py-3 bg-gray-50 border-t border-gray-100 flex justify-between items-center text-xs font-semibold text-gray-500">
            <span>Showing {sortedLeads.length} of {leads.length} leads</span>
          </div>
        )}
      </div>

      {/* Lead Detail Drawer / Modal */}
      {selectedLead && (
        <PortalModal onClose={() => setSelectedLead(null)}>
          <div className="premium-bezel max-w-3xl w-full max-h-[90vh] overflow-y-auto p-8 space-y-6">
            <div className="flex items-start justify-between border-b border-gray-100 pb-5">
              <div>
                <div className="flex items-center space-x-3">
                  <h3 className="text-2xl font-black text-[#171A17]">{selectedLead.full_name}</h3>
                  <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${
                    selectedLead.score_category === 'Hot' ? 'bg-slate-100 text-slate-800' : 'bg-slate-100 text-slate-700'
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
                className="px-4 py-2 bg-[var(--brand-primary)] text-white rounded-xl text-xs font-bold hover:bg-[#1f5026] transition-colors flex items-center space-x-1.5 shadow-sm"
              >
                <Package size={14} />
                <span>Create Booking</span>
              </button>
              <button
                onClick={() => {
                  onOpenCreateQuote?.(selectedLead);
                  setSelectedLead(null);
                }}
                className="px-4 py-2 bg-[var(--brand-hover)] text-white rounded-xl text-xs font-bold hover:bg-[#14501C] transition-colors"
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
              <button
                onClick={() => {
                  const l = selectedLead;
                  setSelectedLead(null);
                  handleOpenEditLead(l);
                }}
                className="px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700 transition-colors flex items-center space-x-1.5"
              >
                <Pencil size={14} />
                <span>Edit Lead</span>
              </button>
              <button
                onClick={() => {
                  const l = selectedLead;
                  setSelectedLead(null);
                  setDeletingLead(l);
                }}
                className="px-4 py-2 bg-red-600 text-white rounded-xl text-xs font-bold hover:bg-red-700 transition-colors flex items-center space-x-1.5"
              >
                <Trash2 size={14} />
                <span>Delete Lead</span>
              </button>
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
                <MessageSquare size={16} className="text-[var(--brand-hover)]" />
                <span>Activities & Interaction Timeline</span>
              </h4>

              <form onSubmit={handleAddNote} className="flex gap-2">
                <input
                  type="text"
                  placeholder="Add a call note, meeting takeaway or update..."
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  className="flex-1 px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                />
                <button
                  type="submit"
                  disabled={savingNote || !newNote.trim()}
                  className="px-5 py-2.5 bg-[var(--brand-hover)] text-white rounded-xl text-sm font-bold hover:bg-[#14501C] disabled:opacity-50 flex items-center space-x-1.5"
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
        </PortalModal>
      )}

      {/* Convert Lead Confirmation Modal */}
      {showConvertModal && selectedLead && (
        <PortalModal onClose={() => setShowConvertModal(false)}>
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
                className="flex-1 py-2.5 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary)] text-white rounded-xl text-sm font-bold shadow-md"
              >
                Confirm Conversion
              </button>
            </div>
          </div>
        </PortalModal>
      )}

      {/* Add Lead Modal */}
      {showAddModal && (
        <PortalModal onClose={() => setShowAddModal(false)}>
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
                    fieldErrors.full_name ? 'border-red-400 bg-red-50/30 focus:ring-red-300' : 'border-gray-200 focus:ring-[var(--brand-hover)]/30'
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
                      fieldErrors.phone ? 'border-red-400 bg-red-50/30 focus:ring-red-300' : 'border-gray-200 focus:ring-[var(--brand-hover)]/30'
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
                      fieldErrors.email ? 'border-red-400 bg-red-50/30 focus:ring-red-300' : 'border-gray-200 focus:ring-[var(--brand-hover)]/30'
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
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Lead Source</label>
                  <select
                    value={newLeadForm.source}
                    onChange={(e) => setNewLeadForm({ ...newLeadForm, source: e.target.value })}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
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
                      fieldErrors.expected_monthly_shipments ? 'border-red-400 bg-red-50/30 focus:ring-red-300' : 'border-gray-200 focus:ring-[var(--brand-hover)]/30'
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
                      fieldErrors.estimated_monthly_value ? 'border-red-400 bg-red-50/30 focus:ring-red-300' : 'border-gray-200 focus:ring-[var(--brand-hover)]/30'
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
                  className="flex-1 py-2.5 bg-[var(--brand-hover)] hover:bg-[#14501C] text-white rounded-xl text-sm font-bold shadow-md disabled:opacity-50"
                >
                  {submittingLead ? 'Saving...' : 'Create Lead'}
                </button>
              </div>
            </form>
          </div>
        </PortalModal>
      )}

      {/* Edit Lead Modal */}
      {editingLead && (
        <PortalModal onClose={() => setEditingLead(null)}>
          <div className="bg-white rounded-2xl max-w-xl w-full p-8 shadow-2xl space-y-6 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-3 border-b border-gray-100">
              <div>
                <h3 className="text-xl font-black text-[#171A17]">Edit Lead</h3>
                <p className="text-xs text-gray-500 mt-0.5">Update details for {editingLead.full_name}</p>
              </div>
              <button onClick={() => setEditingLead(null)} className="text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>

            {editFormError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl flex items-center space-x-2 text-xs font-semibold text-red-700">
                <AlertCircle size={14} className="shrink-0" />
                <span>{editFormError}</span>
              </div>
            )}

            <form onSubmit={handleUpdateLead} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Contact Full Name *</label>
                <input
                  type="text"
                  required
                  value={editLeadForm.full_name}
                  onChange={(e) => {
                    setEditLeadForm({ ...editLeadForm, full_name: e.target.value });
                    if (editFieldErrors.full_name) setEditFieldErrors(fe => { const c = { ...fe }; delete c.full_name; return c; });
                  }}
                  className={`w-full px-4 py-2.5 bg-gray-50 border rounded-xl text-sm focus:outline-none focus:ring-2 ${
                    editFieldErrors.full_name ? 'border-red-400 bg-red-50/30 focus:ring-red-300' : 'border-gray-200 focus:ring-[var(--brand-hover)]/30'
                  }`}
                />
                {editFieldErrors.full_name && (
                  <p className="text-xs text-red-600 font-semibold mt-1 flex items-center gap-1">
                    <AlertCircle size={12} /> {editFieldErrors.full_name}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Phone Number *</label>
                  <input
                    type="text"
                    required
                    value={editLeadForm.phone}
                    onChange={(e) => {
                      setEditLeadForm({ ...editLeadForm, phone: e.target.value });
                      if (editFieldErrors.phone) setEditFieldErrors(fe => { const c = { ...fe }; delete c.phone; return c; });
                    }}
                    className={`w-full px-4 py-2.5 bg-gray-50 border rounded-xl text-sm focus:outline-none focus:ring-2 ${
                      editFieldErrors.phone ? 'border-red-400 bg-red-50/30 focus:ring-red-300' : 'border-gray-200 focus:ring-[var(--brand-hover)]/30'
                    }`}
                  />
                  {editFieldErrors.phone && (
                    <p className="text-xs text-red-600 font-semibold mt-1 flex items-center gap-1">
                      <AlertCircle size={12} /> {editFieldErrors.phone}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    value={editLeadForm.email}
                    onChange={(e) => {
                      setEditLeadForm({ ...editLeadForm, email: e.target.value });
                      if (editFieldErrors.email) setEditFieldErrors(fe => { const c = { ...fe }; delete c.email; return c; });
                    }}
                    className={`w-full px-4 py-2.5 bg-gray-50 border rounded-xl text-sm focus:outline-none focus:ring-2 ${
                      editFieldErrors.email ? 'border-red-400 bg-red-50/30 focus:ring-red-300' : 'border-gray-200 focus:ring-[var(--brand-hover)]/30'
                    }`}
                  />
                  {editFieldErrors.email && (
                    <p className="text-xs text-red-600 font-semibold mt-1 flex items-center gap-1">
                      <AlertCircle size={12} /> {editFieldErrors.email}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Company Name</label>
                  <input
                    type="text"
                    value={editLeadForm.company_name}
                    onChange={(e) => setEditLeadForm({ ...editLeadForm, company_name: e.target.value })}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Lead Source</label>
                  <select
                    value={editLeadForm.source}
                    onChange={(e) => setEditLeadForm({ ...editLeadForm, source: e.target.value })}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  >
                    {SOURCES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Pipeline Stage</label>
                  <select
                    value={editLeadForm.pipeline_stage}
                    onChange={(e) => setEditLeadForm({ ...editLeadForm, pipeline_stage: e.target.value })}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  >
                    {STAGES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Priority</label>
                  <select
                    value={editLeadForm.priority}
                    onChange={(e) => setEditLeadForm({ ...editLeadForm, priority: e.target.value })}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Est. Monthly Shipments</label>
                  <input
                    type="number"
                    min={0}
                    value={editLeadForm.expected_monthly_shipments}
                    onChange={(e) => setEditLeadForm({ ...editLeadForm, expected_monthly_shipments: Number(e.target.value) })}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Est. Monthly Value (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={editLeadForm.estimated_monthly_value}
                    onChange={(e) => setEditLeadForm({ ...editLeadForm, estimated_monthly_value: Number(e.target.value) })}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Preferred Destination Countries</label>
                <input
                  type="text"
                  value={editLeadForm.preferred_destination_countries}
                  onChange={(e) => setEditLeadForm({ ...editLeadForm, preferred_destination_countries: e.target.value })}
                  placeholder="e.g. USA, UK, UAE, Australia"
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Notes / Requirements</label>
                <textarea
                  rows={2}
                  value={editLeadForm.notes}
                  onChange={(e) => setEditLeadForm({ ...editLeadForm, notes: e.target.value })}
                  placeholder="Additional notes about this lead..."
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30 resize-none"
                />
              </div>

              <div className="flex space-x-3 pt-3">
                <button
                  type="button"
                  onClick={() => setEditingLead(null)}
                  className="flex-1 py-2.5 border border-gray-200 text-gray-700 rounded-xl text-sm font-semibold hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingEditLead}
                  className="flex-1 py-2.5 bg-[var(--brand-hover)] hover:bg-[#14501C] text-white rounded-xl text-sm font-bold shadow-md disabled:opacity-50"
                >
                  {submittingEditLead ? 'Saving Changes...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </PortalModal>
      )}

      {/* Delete Confirmation Modal */}
      {deletingLead && (
        <PortalModal onClose={() => setDeletingLead(null)}>
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center space-x-3 text-red-600">
              <div className="p-3 bg-red-100 rounded-xl">
                <Trash2 size={24} />
              </div>
              <div>
                <h3 className="text-lg font-bold text-gray-900">Delete Lead</h3>
                <p className="text-xs text-gray-500">This action cannot be undone.</p>
              </div>
            </div>

            <p className="text-xs text-gray-600 leading-relaxed">
              Are you sure you want to permanently delete lead <strong className="text-gray-900">{deletingLead.full_name}</strong> ({deletingLead.phone})? All associated notes, tasks, and follow-ups will also be removed.
            </p>

            <div className="flex space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setDeletingLead(null)}
                className="flex-1 py-2.5 border border-gray-200 text-gray-700 rounded-xl text-xs font-bold hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteLead}
                disabled={deletingLoading}
                className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold shadow-md disabled:opacity-50"
              >
                {deletingLoading ? 'Deleting...' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        </PortalModal>
      )}
    </div>
  );
}
