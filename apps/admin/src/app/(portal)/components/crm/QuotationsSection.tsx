'use client';

import { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { crmApi, CRMQuotation, CRMLead, QuotationBreakdown } from '@/lib/api';
import {
  FileText, Plus, Search, RefreshCw, CheckCircle2,
  AlertCircle, DollarSign, X, ArrowRight, Package, Truck, ShieldAlert,
  ShieldCheck, Calculator, Info, Send, XCircle, ChevronRight, Eye, Pencil, Trash2,
  Clock, Zap, Download, GitBranch, ChevronLeft
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  validateFullName, validatePhone, validatePositiveNumber, validateRequiredText, validatePincode
} from '@/lib/validation';
import PageIntro from '../PageIntro';
import PortalModal from '../PortalModal';
import SectionCrmAIAssistant from '@/components/sales-crm/SectionCrmAIAssistant';

interface QuotationsSectionProps {
  initialLead?: CRMLead | null;
}

const COUNTRIES = [
  'United States', 'United Kingdom', 'United Arab Emirates', 'Canada',
  'Australia', 'Germany', 'Singapore', 'Malaysia', 'Saudi Arabia',
  'France', 'New Zealand', 'Kuwait', 'Qatar', 'Oman'
];

type QuoteStatusFilter =
  | 'all'
  | 'draft'
  | 'pending_verification'
  | 'requires_correction'
  | 'pending_approval'
  | 'low_margin'
  | 'approved'
  | 'sent'
  | 'accepted'
  | 'rejected'
  | 'expired';

export default function QuotationsSection({ initialLead }: QuotationsSectionProps) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin' || user?.role === 'superadmin';
  const searchParams = useSearchParams();
  const [quotes, setQuotes] = useState<CRMQuotation[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<QuoteStatusFilter>('all');
  const [courierFilter, setCourierFilter] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'margin_asc' | 'value_desc'>('newest');
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  
  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showAcceptModal, setShowAcceptModal] = useState<CRMQuotation | null>(null);
  const [verifyQuote, setVerifyQuote] = useState<CRMQuotation | null>(null);
  const [breakdown, setBreakdown] = useState<QuotationBreakdown | null>(null);
  const [quoteVersions, setQuoteVersions] = useState<CRMQuotation[]>([]);
  const [loadingBreakdown, setLoadingBreakdown] = useState(false);
  const [recalculatingQuote, setRecalculatingQuote] = useState(false);

  // Edit & Delete state
  const [editingQuote, setEditingQuote] = useState<CRMQuotation | null>(null);
  const [editQuoteForm, setEditQuoteForm] = useState({
    destination_country: 'United States',
    actual_weight: 2.5,
    length: 20.0,
    width: 15.0,
    height: 10.0,
    category: 'Document & Parcels',
    courier_name: 'DHL',
    discount_amount: 0.0,
    status: 'requested',
    notes: '',
  });
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editFormError, setEditFormError] = useState('');
  const [deletingQuote, setDeletingQuote] = useState<CRMQuotation | null>(null);
  const [deletingLoading, setDeletingLoading] = useState(false);

  useEffect(() => {
    if (searchParams?.get('action') === 'new') {
      setShowCreateModal(true);
    }
  }, [searchParams]);

  // Quote form state
  const [form, setForm] = useState({
    destination_country: 'United States',
    actual_weight: 2.5,
    length: 20.0,
    width: 15.0,
    height: 10.0,
    category: 'Document & Parcels',
    courier_name: 'DHL',
    discount_amount: 0.0,
    status: 'draft',
    valid_days: 14,
    shipment_frequency: 'Monthly',
    expected_monthly_volume: 10,
    commercial_terms: '',
    notes: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [formFieldErrors, setFormFieldErrors] = useState<Record<string, string>>({});
  const [bookError, setBookError] = useState('');
  const [bookFieldErrors, setBookFieldErrors] = useState<Record<string, string>>({});
  const [successMsg, setSuccessMsg] = useState('');

  // Verification & Status update form state
  const [verifyDiscount, setVerifyDiscount] = useState<number>(0);
  const [verifyNotes, setVerifyNotes] = useState<string>('');
  const [opsCosts, setOpsCosts] = useState({ handling: 0, warehousing: 0, packaging: 0, labour: 0 });
  const [overrideReason, setOverrideReason] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [verifyError, setVerifyError] = useState('');

  // Accept & Book Form
  const [bookForm, setBookForm] = useState({
    sender_name: 'UniEx Sender Desk',
    sender_phone: '+91 98765 43210',
    sender_address: '12 Anna Salai, Guindy',
    sender_city: 'Chennai',
    sender_state: 'Tamil Nadu',
    sender_pincode: '600032',
    receiver_name: 'John Doe',
    receiver_phone: '+1 415 555 2671',
    receiver_address: '742 Evergreen Terrace',
    receiver_city: 'Springfield',
    receiver_country: 'United States',
    // No online prepayment step exists in this "accept & book" flow — the
    // customer pays cash on pickup, same as any other staff-booked
    // shipment. A non-"cash_on_pickup" payment_mode leaves the backend
    // status stuck at "payment_pending", where it's invisible to pickup
    // assignment and the pickup-executive run sheet.
    payment_mode: 'cash_on_pickup',
  });
  const [bookingLoading, setBookingLoading] = useState(false);
  const [triggeringDrip, setTriggeringDrip] = useState(false);

  const handleTriggerDrip = async () => {
    setTriggeringDrip(true);
    setSuccessMsg('');
    try {
      const res = await crmApi.triggerAutoDrip();
      setSuccessMsg(res.message);
      loadQuotes();
    } catch (err: any) {
      setFormError(err.message || 'Failed to trigger automated quotation drip');
    } finally {
      setTriggeringDrip(false);
    }
  };

  const loadQuotes = useCallback(async () => {
    setLoading(true);
    try {
      const data = await crmApi.listQuotes(initialLead?.id);
      setQuotes(data || []);
    } catch (e: any) {
      setQuotes([]);
    } finally {
      setLoading(false);
    }
  }, [initialLead?.id]);

  useEffect(() => {
    loadQuotes();
  }, [loadQuotes]);

  // Load Breakdown + Version History when verifying quote
  useEffect(() => {
    if (!verifyQuote) {
      setBreakdown(null);
      setQuoteVersions([]);
      return;
    }
    const fetchBreakdown = async () => {
      setLoadingBreakdown(true);
      setVerifyError('');
      setOverrideReason('');
      setOpsCosts({ handling: 0, warehousing: 0, packaging: 0, labour: 0 });
      try {
        const [bd, vers] = await Promise.all([
          crmApi.getQuoteBreakdown(verifyQuote.id),
          crmApi.getQuoteVersions(verifyQuote.id).catch(() => []),
        ]);
        setBreakdown(bd);
        setQuoteVersions(vers);
        setVerifyDiscount(bd.discount_amount || 0);
        setVerifyNotes((bd as any).notes || verifyQuote.notes || '');
      } catch (err: any) {
        setVerifyError(err.message || 'Failed to fetch cost and margin breakdown.');
      } finally {
        setLoadingBreakdown(false);
      }
    };
    fetchBreakdown();
  }, [verifyQuote]);

  const handleCreateQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};

    const weightCheck = validatePositiveNumber(form.actual_weight, 'Actual Weight', 0.1, 500);
    if (!weightCheck.valid) errors.actual_weight = weightCheck.message!;

    const lengthCheck = validatePositiveNumber(form.length, 'Length', 1, 300);
    if (!lengthCheck.valid) errors.length = lengthCheck.message!;

    const widthCheck = validatePositiveNumber(form.width, 'Width', 1, 300);
    if (!widthCheck.valid) errors.width = widthCheck.message!;

    const heightCheck = validatePositiveNumber(form.height, 'Height', 1, 300);
    if (!heightCheck.valid) errors.height = heightCheck.message!;

    const discountCheck = validatePositiveNumber(form.discount_amount, 'Discount Amount', 0);
    if (!discountCheck.valid) errors.discount_amount = discountCheck.message!;

    if (Object.keys(errors).length > 0) {
      setFormFieldErrors(errors);
      setFormError('Please resolve the highlighted errors.');
      return;
    }

    setSubmitting(true);
    setFormError('');
    setFormFieldErrors({});
    try {
      const q = await crmApi.createQuote({
        lead_id: initialLead?.id || undefined,
        destination_country: form.destination_country,
        actual_weight: Number(form.actual_weight),
        length: Number(form.length),
        width: Number(form.width),
        height: Number(form.height),
        category: form.category,
        courier_name: form.courier_name,
        discount_amount: Number(form.discount_amount),
        status: form.status,
        valid_days: Number(form.valid_days) || 14,
        shipment_frequency: form.shipment_frequency,
        expected_monthly_volume: Number(form.expected_monthly_volume) || undefined,
        commercial_terms: form.commercial_terms || undefined,
        notes: form.notes,
      });
      setQuotes([q, ...quotes]);
      setShowCreateModal(false);
      setSuccessMsg(`Quote #${q.quote_number} generated successfully! Total: ₹${q.final_total?.toLocaleString()}`);
    } catch (err: any) {
      setFormError(err.message || 'Failed to calculate quote using rate engine');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusUpdate = async (status: 'sent' | 'accepted' | 'rejected') => {
    if (!verifyQuote) return;
    setUpdatingStatus(true);
    setVerifyError('');
    try {
      const updated = await crmApi.updateQuoteStatus(verifyQuote.id, {
        status,
        discount_amount: verifyDiscount,
        notes: verifyNotes,
      });
      setSuccessMsg(`Quotation #${updated.quote_number} status updated to ${status.toUpperCase()}.`);
      setVerifyQuote(null);
      loadQuotes();

      if (status === 'accepted') {
        setBookForm({ ...bookForm, receiver_country: updated.destination_country });
        setBookError('');
        setShowAcceptModal(updated);
      }
    } catch (err: any) {
      setVerifyError(err.message || `Failed to update status to ${status}`);
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleRecalculateQuoteRates = async () => {
    if (!verifyQuote) return;
    setRecalculatingQuote(true);
    setVerifyError('');
    try {
      const updated = await crmApi.updateQuote(verifyQuote.id, { recalculate: true });
      setVerifyQuote(updated);
      setQuotes(quotes.map(q => q.id === updated.id ? updated : q));
      const bd = await crmApi.getQuoteBreakdown(updated.id);
      setBreakdown(bd);
      setVerifyDiscount(bd.discount_amount || 0);
      setSuccessMsg(`Quotation #${updated.quote_number} recalculated with latest partner rate slabs and tariffs!`);
    } catch (err: any) {
      setVerifyError(err.message || 'Failed to recalculate quote rates.');
    } finally {
      setRecalculatingQuote(false);
    }
  };

  const handlePersistMarginVerification = async (action: 'verify' | 'request_correction' | 'reject' = 'verify') => {
    if (!verifyQuote) return;
    setUpdatingStatus(true);
    setVerifyError('');
    try {
      const bd = await crmApi.verifyQuoteMargin(verifyQuote.id, {
        discount_amount: verifyDiscount,
        handling_cost: opsCosts.handling || undefined,
        warehousing_cost: opsCosts.warehousing || undefined,
        packaging_cost: opsCosts.packaging || undefined,
        labour_operational_cost: opsCosts.labour || undefined,
        action,
        notes: verifyNotes,
      });
      setBreakdown(bd);
      setSuccessMsg(`Verification (${bd.verification_status}) saved for #${verifyQuote.quote_number} (${bd.gross_margin_percentage}% margin).`);
      void loadQuotes();
    } catch (err: any) {
      setVerifyError(err.message || 'Failed to verify and persist margin.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleApproveOrOverride = async (decision: 'approve' | 'override' | 'reject') => {
    if (!verifyQuote) return;
    setUpdatingStatus(true);
    setVerifyError('');
    try {
      const updated = await crmApi.approveQuote(verifyQuote.id, {
        decision,
        override_reason: overrideReason || verifyNotes,
        notes: verifyNotes,
      });
      setVerifyQuote(updated);
      setSuccessMsg(`Quote #${updated.quote_number} approval updated (${updated.approval_status}).`);
      void loadQuotes();
    } catch (err: any) {
      setVerifyError(err.message || 'Approval/override failed.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleReviseQuote = async (quote: CRMQuotation) => {
    try {
      const rev = await crmApi.reviseQuote(quote.id, {});
      setQuotes([rev, ...quotes]);
      setSuccessMsg(`Created draft revision #${rev.quote_number} (v${rev.version}).`);
    } catch (err: any) {
      setFormError(err.message || 'Failed to create quote revision.');
    }
  };

  const handleDownloadPdf = (quote: CRMQuotation) => {
    window.open(crmApi.getQuotePdfUrl(quote.id), '_blank', 'noopener,noreferrer');
  };

  const handleAcceptAndBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showAcceptModal) return;

    const errors: Record<string, string> = {};

    const sName = validateFullName(bookForm.sender_name, 'Sender Name');
    if (!sName.valid) errors.sender_name = sName.message!;

    const sPhone = validatePhone(bookForm.sender_phone, true);
    if (!sPhone.valid) errors.sender_phone = sPhone.message!;

    const sPincode = validatePincode(bookForm.sender_pincode, true);
    if (!sPincode.valid) errors.sender_pincode = sPincode.message!;

    const sAddress = validateRequiredText(bookForm.sender_address, 'Sender Address', 5);
    if (!sAddress.valid) errors.sender_address = sAddress.message!;

    const rName = validateFullName(bookForm.receiver_name, 'Receiver Name');
    if (!rName.valid) errors.receiver_name = rName.message!;

    const rPhone = validatePhone(bookForm.receiver_phone, true, showAcceptModal?.destination_country);
    if (!rPhone.valid) errors.receiver_phone = rPhone.message!;

    const rAddress = validateRequiredText(bookForm.receiver_address, 'Receiver Address', 5);
    if (!rAddress.valid) errors.receiver_address = rAddress.message!;

    const rCity = validateRequiredText(bookForm.receiver_city, 'Receiver City', 2);
    if (!rCity.valid) errors.receiver_city = rCity.message!;

    if (Object.keys(errors).length > 0) {
      setBookFieldErrors(errors);
      setBookError('Please correct the highlighted recipient/sender fields.');
      return;
    }

    setBookingLoading(true);
    setBookError('');
    setBookFieldErrors({});
    try {
      const res = await crmApi.acceptQuote(showAcceptModal.id, {
        ...bookForm,
        receiver_country: showAcceptModal.destination_country,
      });
      setSuccessMsg(`Booking #${res.booking_number} created successfully from Quote #${showAcceptModal.quote_number}.`);
      setShowAcceptModal(null);
      loadQuotes();
    } catch (err: any) {
      setBookError(err.message || 'Failed to accept quote and book');
    } finally {
      setBookingLoading(false);
    }
  };

  const handleOpenEditQuote = (quote: CRMQuotation) => {
    setEditingQuote(quote);
    setEditQuoteForm({
      destination_country: quote.destination_country || 'United States',
      actual_weight: quote.actual_weight || 2.5,
      length: quote.length || 20.0,
      width: quote.width || 15.0,
      height: quote.height || 10.0,
      category: quote.category || 'Document & Parcels',
      courier_name: quote.courier_name || 'DHL',
      discount_amount: quote.discount_amount || 0.0,
      status: quote.status || 'requested',
      notes: quote.notes || '',
    });
    setEditFormError('');
  };

  const handleUpdateQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingQuote) return;
    setEditSubmitting(true);
    setEditFormError('');
    try {
      await crmApi.updateQuote(editingQuote.id, {
        destination_country: editQuoteForm.destination_country,
        actual_weight: Number(editQuoteForm.actual_weight),
        length: Number(editQuoteForm.length),
        width: Number(editQuoteForm.width),
        height: Number(editQuoteForm.height),
        category: editQuoteForm.category,
        courier_name: editQuoteForm.courier_name,
        discount_amount: Number(editQuoteForm.discount_amount),
        status: editQuoteForm.status,
        notes: editQuoteForm.notes,
      });
      setEditingQuote(null);
      setSuccessMsg(`Quote #${editingQuote.quote_number} updated successfully.`);
      loadQuotes();
    } catch (err: any) {
      setEditFormError(err.message || 'Failed to update quotation');
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleDeleteQuote = async () => {
    if (!deletingQuote) return;
    setDeletingLoading(true);
    try {
      await crmApi.deleteQuote(deletingQuote.id);
      setDeletingQuote(null);
      setSuccessMsg(`Quote #${deletingQuote.quote_number} deleted successfully.`);
      loadQuotes();
    } catch (err: any) {
      setFormError(err.message || 'Failed to delete quotation');
    } finally {
      setDeletingLoading(false);
    }
  };

  const countBucket = (key: QuoteStatusFilter) => {
    if (key === 'all') return quotes.length;
    if (key === 'pending_verification') {
      return quotes.filter((q) => (q.verification_status || 'pending_verification') === 'pending_verification' || q.status.toLowerCase() === 'requested' || q.status.toLowerCase() === 'pending_verification').length;
    }
    if (key === 'requires_correction') {
      return quotes.filter((q) => q.verification_status === 'requires_correction' || q.status.toLowerCase() === 'requires_correction').length;
    }
    if (key === 'pending_approval') {
      return quotes.filter((q) => q.approval_status === 'pending_approval' || q.status.toLowerCase() === 'pending_approval').length;
    }
    if (key === 'low_margin') {
      return quotes.filter((q) => Boolean(q.requires_margin_approval)).length;
    }
    return quotes.filter((q) => q.status.toLowerCase() === key).length;
  };

  // Filtered + sorted quotes logic
  const filteredQuotes = quotes
    .filter((q) => {
      const st = q.status.toLowerCase();
      let matchesFilter = true;
      if (statusFilter === 'pending_verification') {
        matchesFilter = (q.verification_status || 'pending_verification') === 'pending_verification' || st === 'requested' || st === 'pending_verification';
      } else if (statusFilter === 'requires_correction') {
        matchesFilter = q.verification_status === 'requires_correction' || st === 'requires_correction';
      } else if (statusFilter === 'pending_approval') {
        matchesFilter = q.approval_status === 'pending_approval' || st === 'pending_approval';
      } else if (statusFilter === 'low_margin') {
        matchesFilter = Boolean(q.requires_margin_approval);
      } else if (statusFilter !== 'all') {
        matchesFilter = st === statusFilter;
      }
      const matchesCourier = !courierFilter || (q.courier_name || '').toLowerCase() === courierFilter.toLowerCase();
      const qStr = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !qStr ||
        q.quote_number.toLowerCase().includes(qStr) ||
        q.destination_country.toLowerCase().includes(qStr) ||
        (q.lead_name || '').toLowerCase().includes(qStr) ||
        (q.customer_name || '').toLowerCase().includes(qStr) ||
        (q.courier_name || '').toLowerCase().includes(qStr);
      return matchesFilter && matchesCourier && matchesSearch;
    })
    .sort((a, b) => {
      if (sortBy === 'oldest') return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      if (sortBy === 'margin_asc') return (a.gross_margin_pct ?? 999) - (b.gross_margin_pct ?? 999);
      if (sortBy === 'value_desc') return (b.final_total || 0) - (a.final_total || 0);
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(filteredQuotes.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedQuotes = filteredQuotes.slice((safePage - 1) * pageSize, safePage * pageSize);

  const getStatusBadge = (status: string) => {
    switch (status.toLowerCase()) {
      case 'draft':
        return <span className="px-2 py-0.5 bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-300 rounded-md text-[10px] font-bold uppercase">Draft</span>;
      case 'requested':
      case 'pending_verification':
        return <span className="px-2 py-0.5 bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 rounded-md text-[10px] font-bold uppercase inline-flex items-center gap-1"><AlertCircle size={11} /> Pending Verif</span>;
      case 'verified':
        return <span className="px-2 py-0.5 bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 rounded-md text-[10px] font-bold uppercase">Verified</span>;
      case 'requires_correction':
        return <span className="px-2 py-0.5 bg-orange-50 dark:bg-orange-500/15 text-orange-700 dark:text-orange-300 rounded-md text-[10px] font-bold uppercase">Needs Correction</span>;
      case 'pending_approval':
        return <span className="px-2 py-0.5 bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 rounded-md text-[10px] font-bold uppercase">Pending Approval</span>;
      case 'approved':
        return <span className="px-2 py-0.5 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 rounded-md text-[10px] font-bold uppercase">Approved</span>;
      case 'sent':
        return <span className="px-2 py-0.5 bg-[var(--brand-light)] text-[var(--brand-hover)] border border-[var(--brand-hover)] rounded-md text-[10px] font-bold uppercase inline-flex items-center gap-1"><Send size={11} /> Sent</span>;
      case 'accepted':
        return <span className="px-2 py-0.5 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 border border-emerald-200 rounded-md text-[10px] font-bold uppercase inline-flex items-center gap-1"><CheckCircle2 size={11} /> Accepted</span>;
      case 'rejected':
        return <span className="px-2 py-0.5 bg-red-50 dark:bg-red-500/15 text-red-700 border border-red-200 rounded-md text-[10px] font-bold uppercase inline-flex items-center gap-1"><XCircle size={11} /> Rejected</span>;
      case 'expired':
        return <span className="px-2 py-0.5 bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] border border-[var(--border-default)] rounded-md text-[10px] font-bold uppercase inline-flex items-center gap-1"><Clock size={11} /> Expired</span>;
      default:
        return <span className="px-2 py-0.5 bg-[var(--bg-surface-hover)] text-[var(--text-primary)] rounded-md text-[10px] font-semibold uppercase">{status}</span>;
    }
  };

  return (
    <div className="crm-smooth flex flex-col gap-6">
      <PageIntro
        icon={FileText}
        title="Quotations, Generation & Cost/Margin Verification"
        description="Generate itemized carrier quotations, maintain version drafts, verify itemized operational costs and minimum margin thresholds, and download customer PDFs."
        stat={`${quotes.length} total quotes`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {successMsg && (
              <div className="flex items-center gap-2 px-3 py-1.5 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 rounded-lg text-xs font-semibold text-emerald-700">
                <CheckCircle2 size={13} /> {successMsg}
                <button onClick={() => setSuccessMsg('')} className="ml-1 text-emerald-500 hover:text-emerald-700"><X size={12} /></button>
              </div>
            )}
            <button
              onClick={handleTriggerDrip}
              disabled={triggeringDrip}
              className="px-3.5 py-2 rounded-lg text-xs font-bold border border-[var(--brand-hover)]/30 text-[var(--brand-hover)] bg-[var(--brand-light)] hover:bg-[var(--brand-hover)]/10 transition-colors flex items-center gap-1.5"
              title="Auto-scan active quotes: auto-expire overdue quotes and generate follow-up tasks for quotes older than 24h"
            >
              <Zap size={14} className={triggeringDrip ? 'animate-spin' : 'text-amber-500'} />
              <span>{triggeringDrip ? 'Running Drip...' : 'Run Auto-Drip'}</span>
            </button>
            <button
              onClick={() => setShowCreateModal(true)}
              className="btn-primary"
            >
              <Plus size={15} />
              <span>Generate Quote</span>
            </button>
          </div>
        }
      />

      {/* Part A KPI Summary Strip (8 Lifecycle Buckets) */}
      <div data-testid="quotes-kpi-strip" className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5 text-xs">
        {([
          ['all', 'Total Quotes'],
          ['draft', 'Draft'],
          ['pending_verification', 'Pending Verif.'],
          ['pending_approval', 'Pending Appr.'],
          ['sent', 'Sent'],
          ['accepted', 'Accepted'],
          ['rejected', 'Rejected'],
          ['expired', 'Expired'],
        ] as Array<[QuoteStatusFilter, string]>).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setStatusFilter(key);
              setPage(1);
            }}
            className={`rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer ${
              statusFilter === key
                ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)]/10'
                : 'border-[var(--border-default)] bg-[var(--bg-card)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <span className="block text-[10px] font-semibold uppercase text-[var(--text-muted)] truncate">{label}</span>
            <strong className="mt-1 block text-lg font-black text-[var(--text-primary)] tabular-nums">{countBucket(key)}</strong>
          </button>
        ))}
      </div>

      {/* Part B & C: Two Separate, Clearly Identifiable Agent Workspaces */}
      <div data-testid="quote-workspaces-grid" className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div data-testid="quote-generation-workspace" className="space-y-2 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">Quote Generation Workspace</h2>
              <p className="text-[11px] text-[var(--text-muted)]">Generate draft quotations, multi-carrier comparisons &amp; revisions (v+1)</p>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="rounded-lg border border-[var(--brand-primary)] px-2.5 py-1 text-xs font-bold text-[var(--brand-primary)] hover:bg-[var(--brand-primary)]/10 cursor-pointer shrink-0"
            >
              + Draft Quote
            </button>
          </div>
          <SectionCrmAIAssistant
            section="quotations"
            contextId={editingQuote?.id}
            onActionCompleted={() => void loadQuotes()}
          />
        </div>

        <div data-testid="cost-verification-workspace" className="space-y-2 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">Cost &amp; Margin Verification Desk</h2>
              <p className="text-[11px] text-[var(--text-muted)]">Inspect freight, fuel, handling &amp; tax costs, low margins &amp; admin overrides</p>
            </div>
            <div className="flex flex-wrap gap-1 text-[10px]">
              {([
                ['pending_verification', 'Awaiting'],
                ['requires_correction', 'Needs Fix'],
                ['low_margin', 'Low Margin'],
                ['pending_approval', 'Appr. Req'],
              ] as Array<[QuoteStatusFilter, string]>).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setStatusFilter(k);
                    setPage(1);
                  }}
                  className={`rounded-md px-2 py-0.5 font-bold cursor-pointer ${
                    statusFilter === k
                      ? 'bg-rose-600 text-white'
                      : 'bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {lbl} ({countBucket(k)})
                </button>
              ))}
            </div>
          </div>
          <SectionCrmAIAssistant
            section="quotations_verify"
            contextId={verifyQuote?.id}
            onActionCompleted={() => void loadQuotes()}
          />
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="premium-bezel flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap gap-1.5">
          {([
            ['all', 'All'],
            ['draft', 'Draft'],
            ['pending_verification', 'Pending Verif'],
            ['requires_correction', 'Correction'],
            ['pending_approval', 'Pending Appr'],
            ['approved', 'Approved'],
            ['sent', 'Sent'],
            ['accepted', 'Accepted'],
            ['rejected', 'Rejected'],
            ['expired', 'Expired'],
          ] as Array<[QuoteStatusFilter, string]>).map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setStatusFilter(tab);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer ${
                statusFilter === tab
                  ? 'bg-[var(--brand-hover)] text-white shadow-sm'
                  : 'bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span>{label}</span>
              <span className={`px-1.5 rounded-full text-[10px] ${statusFilter === tab ? 'bg-white/20 text-white' : 'bg-[var(--border-default)] text-[var(--text-secondary)]'}`}>
                {countBucket(tab)}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-56">
            <Search size={14} className="absolute left-3 top-2.5 text-[var(--text-muted)]" />
            <input
              type="text"
              placeholder="Search quote #, lead, lane..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-[var(--bg-surface-hover)] border border-[var(--border-default)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30 font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </div>
          <select
            aria-label="Filter by carrier"
            value={courierFilter}
            onChange={(e) => {
              setCourierFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 text-xs bg-[var(--bg-surface-hover)] border border-[var(--border-default)] rounded-lg font-medium text-[var(--text-primary)]"
          >
            <option value="">All Carriers</option>
            {[...new Set(quotes.map((q) => q.courier_name).filter(Boolean))].map((c) => (
              <option key={String(c)} value={String(c)}>{c}</option>
            ))}
          </select>
          <select
            aria-label="Sort quotations"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="px-3 py-1.5 text-xs bg-[var(--bg-surface-hover)] border border-[var(--border-default)] rounded-lg font-medium text-[var(--text-primary)]"
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="margin_asc">Lowest Margin First</option>
            <option value="value_desc">Highest Selling Price</option>
          </select>
        </div>
      </div>

      {/* Quotation Register Table */}
      <div className="premium-bezel overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-[var(--text-muted)]">
            <RefreshCw size={24} className="mx-auto animate-spin mb-2 text-[var(--brand-hover)]" />
            <p className="text-xs font-medium">Loading quotations list...</p>
          </div>
        ) : pagedQuotes.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[78rem] text-left text-xs">
                <thead className="border-b border-[var(--border-default)] bg-[var(--bg-surface-hover)] text-[11px] font-bold uppercase text-[var(--text-muted)]">
                  <tr>
                    <th className="px-3 py-3">Quote ID</th>
                    <th className="px-3 py-3">Lead / Customer</th>
                    <th className="px-3 py-3">Service Type</th>
                    <th className="px-3 py-3">Origin → Dest</th>
                    <th className="px-3 py-3">Volume</th>
                    <th className="px-3 py-3 text-right">Est. Cost</th>
                    <th className="px-3 py-3 text-right">Selling Price</th>
                    <th className="px-3 py-3 text-right">Gross Profit / %</th>
                    <th className="px-3 py-3">Verif / Approval</th>
                    <th className="px-3 py-3">Validity / Created</th>
                    <th className="px-3 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {pagedQuotes.map((q) => {
                    const grossProfit = q.gross_margin_amount ?? (q.vendor_cost_estimate != null ? q.final_total - q.vendor_cost_estimate : null);
                    return (
                      <tr key={q.id} className="hover:bg-[var(--bg-surface-hover)] transition-colors">
                        <td className="px-3 py-3 whitespace-nowrap">
                          <div className="font-bold text-[var(--text-primary)]">#{q.quote_number}</div>
                          <div className="flex items-center gap-1 mt-1">
                            {getStatusBadge(q.status)}
                            <span className="rounded bg-[var(--bg-hover)] px-1.5 py-0.5 text-[10px] font-mono text-[var(--text-muted)]">v{q.version ?? 1}</span>
                          </div>
                        </td>
                        <td className="px-3 py-3 max-w-[11rem]">
                          <div className="truncate font-semibold text-[var(--text-primary)]">
                            {q.lead_name || q.customer_name || (q.lead_id ? `Lead #${q.lead_id}` : q.customer_id ? `Customer #${q.customer_id}` : 'Standalone')}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">{q.shipment_frequency || 'Ad-hoc'}</div>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <div className="font-semibold text-[var(--text-primary)]">{q.courier_name || 'Standard'}</div>
                          <div className="text-[11px] text-[var(--text-muted)]">{q.service_name}</div>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <span>{q.origin_country || 'India'}</span> → <strong>{q.destination_country}</strong>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap tabular-nums">
                          <div>{q.actual_weight} kg (chg {q.chargeable_weight} kg)</div>
                          {q.expected_monthly_volume && <div className="text-[11px] text-[var(--text-muted)]">{q.expected_monthly_volume}/mo</div>}
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap font-mono tabular-nums">
                          {q.vendor_cost_estimate != null ? `₹${Number(q.vendor_cost_estimate).toLocaleString()}` : '—'}
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap font-mono font-bold text-[var(--brand-hover)] tabular-nums">
                          ₹{Number(q.final_total || 0).toLocaleString()}
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
                          {q.gross_margin_pct != null ? (
                            <span className={`inline-block rounded px-2 py-0.5 text-[11px] font-bold ${q.requires_margin_approval ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300' : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'}`}>
                              ₹{Number(grossProfit ?? 0).toLocaleString()} ({q.gross_margin_pct}%)
                            </span>
                          ) : '—'}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap text-[11px]">
                          <div className="font-semibold text-[var(--text-primary)]">{q.verification_status || 'pending_verification'}</div>
                          <div className="text-[var(--text-muted)]">{q.approval_status || 'not_required'}</div>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap text-[11px] text-[var(--text-subtle)]">
                          <div>Valid: {q.valid_until ? q.valid_until.slice(0, 10) : '—'}</div>
                          <div>Created: {q.created_at ? q.created_at.slice(0, 10) : '—'}</div>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => setVerifyQuote(q)}
                              className="px-2.5 py-1.5 bg-[var(--text-primary)] hover:opacity-80 text-[var(--bg-card)] rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Calculator size={12} />
                              <span>Verify Cost</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleReviseQuote(q)}
                              title="Create new draft revision (v+1)"
                              className="p-1.5 text-[var(--text-muted)] hover:text-[var(--brand-hover)] rounded-lg cursor-pointer"
                            >
                              <GitBranch size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadPdf(q)}
                              title="Download Quotation PDF"
                              className="p-1.5 text-[var(--text-muted)] hover:text-[var(--brand-hover)] rounded-lg cursor-pointer"
                            >
                              <Download size={14} />
                            </button>
                            {q.status !== 'accepted' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setBookForm({ ...bookForm, receiver_country: q.destination_country });
                                  setBookError('');
                                  setShowAcceptModal(q);
                                }}
                                className="px-2 py-1 bg-[var(--brand-primary)] text-white rounded-lg text-[11px] font-bold cursor-pointer"
                              >
                                Book
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenEditQuote(q)}
                              className="p-1.5 text-[var(--text-muted)] hover:text-[var(--brand-hover)] rounded-lg cursor-pointer"
                              title="Edit Quotation"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingQuote(q)}
                              className="p-1.5 text-[var(--text-muted)] hover:text-red-600 rounded-lg cursor-pointer"
                              title="Delete Quotation"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-[var(--border-default)] px-4 py-3 text-xs text-[var(--text-muted)]">
              <span>
                Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filteredQuotes.length)} of {filteredQuotes.length} quotations
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded border border-[var(--border-default)] disabled:opacity-40 cursor-pointer inline-flex items-center gap-1"
                >
                  <ChevronLeft size={13} /> Prev
                </button>
                <span className="font-semibold px-1">Page {safePage} / {totalPages}</span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1 rounded border border-[var(--border-default)] disabled:opacity-40 cursor-pointer inline-flex items-center gap-1"
                >
                  Next <ChevronRight size={13} />
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="p-16 text-center text-[var(--text-muted)]">
            <FileText size={36} className="mx-auto text-[var(--text-muted)] opacity-40 mb-2" />
            <p className="font-semibold text-[var(--text-secondary)]">No matching quotations found</p>
            <p className="text-xs text-[var(--text-muted)] mt-1">Try adjusting filters or click &quot;Generate Quote&quot;.</p>
          </div>
        )}
      </div>

      {/* Verify Vendor Cost & Margin Modal */}
      {verifyQuote && (
        <PortalModal onClose={() => setVerifyQuote(null)}>
          <div className="bg-[var(--bg-card)] rounded-2xl max-w-2xl w-full p-4 sm:p-6 sm:p-8 shadow-2xl space-y-6 max-h-[90dvh] overflow-y-auto">
            <div className="flex justify-between items-center pb-4 border-b border-[var(--border-default)]">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-xl font-bold text-[var(--text-primary)]">Verify Cost & Margin</h3>
                  <span className="text-xs font-bold text-[var(--brand-hover)] bg-[var(--brand-light)] px-2.5 py-0.5 rounded-md border border-[var(--brand-hover)]">
                    #{verifyQuote.quote_number}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-subtle)] mt-1">
                  Destination: <strong className="text-[var(--text-primary)]">{verifyQuote.destination_country}</strong> · Weight: <strong className="text-[var(--text-primary)]">{verifyQuote.actual_weight} kg</strong> (Chargeable: {verifyQuote.chargeable_weight} kg)
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={recalculatingQuote || loadingBreakdown}
                  onClick={handleRecalculateQuoteRates}
                  className="btn-outline text-xs px-2.5 py-1.5 flex items-center gap-1.5 font-bold"
                  title="Recalculate tariffs and margins using latest partner rate slabs and country overrides"
                >
                  <RefreshCw size={13} className={recalculatingQuote ? 'animate-spin' : ''} />
                  <span>{recalculatingQuote ? 'Recalculating...' : 'Refresh Latest Rates'}</span>
                </button>
                <button onClick={() => setVerifyQuote(null)} className="text-[var(--text-muted)] hover:text-[var(--text-secondary)] p-1">
                  <X size={20} />
                </button>
              </div>
            </div>

            {verifyError && (
              <div className="p-3 bg-red-50 dark:bg-red-500/15 border border-red-200 text-red-700 rounded-xl text-xs flex items-center space-x-2">
                <AlertCircle size={15} />
                <span>{verifyError}</span>
              </div>
            )}

            {loadingBreakdown ? (
              <div className="py-12 text-center text-gray-400 dark:text-slate-500">
                <RefreshCw size={24} className="mx-auto animate-spin mb-2 text-[var(--brand-hover)]" />
                <p className="text-xs font-semibold">Calculating vendor tariffs & margin protection...</p>
              </div>
            ) : breakdown ? (
              <div className="space-y-6">

                {/* Vendor Base Cost Breakdown Box */}
                <div className="bg-slate-50 dark:bg-slate-500/15 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-2xl p-5 space-y-3">
                  <div className="flex justify-between items-center pb-2 border-b border-slate-200 dark:border-white/10">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Truck size={14} className="text-[var(--brand-hover)]" /> Itemized Cost Audit ({breakdown.courier_name} {breakdown.service_name})
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDownloadPdf(verifyQuote)}
                      className="text-[11px] font-bold text-[var(--brand-primary)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Download size={12} /> Download PDF
                    </button>
                  </div>

                  {breakdown.itemized_costs && breakdown.itemized_costs.length > 0 && (
                    <div className="space-y-1.5 text-xs">
                      {breakdown.itemized_costs.map((c) => (
                        <div key={c.component} className="flex items-center justify-between gap-2">
                          <span className="text-slate-600 dark:text-slate-300">
                            {c.component}{' '}
                            <span className="rounded bg-slate-200/70 dark:bg-white/10 px-1.5 py-0.5 text-[9px] uppercase font-bold">
                              {c.source}
                            </span>
                          </span>
                          <span className="font-mono font-semibold text-slate-900 dark:text-white">₹{Number(c.amount || 0).toLocaleString()}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {breakdown.warnings && breakdown.warnings.length > 0 && (
                    <div className="rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 p-3 text-xs text-amber-900 dark:text-amber-300 space-y-1">
                      <div className="font-bold">Verification Warnings:</div>
                      {breakdown.warnings.map((w, i) => <div key={i}>• {w}</div>)}
                    </div>
                  )}

                  {quoteVersions.length > 1 && (
                    <div className="rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 p-3 text-xs space-y-1">
                      <div className="font-bold text-slate-700 dark:text-slate-200">Version History ({quoteVersions.length})</div>
                      <div className="flex flex-wrap gap-1.5">
                        {quoteVersions.map((ver) => (
                          <button
                            key={ver.id}
                            type="button"
                            onClick={() => setVerifyQuote(ver)}
                            className={`rounded-md px-2 py-0.5 text-[11px] font-mono cursor-pointer ${
                              ver.id === verifyQuote.id ? 'bg-[var(--brand-primary)] text-white font-bold' : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            v{ver.version ?? 1} · {ver.status} · ₹{Number(ver.final_total || 0).toLocaleString()}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex justify-between items-center pt-2 text-sm font-black text-slate-900 dark:text-white bg-slate-200/60 dark:bg-white/10 p-3 rounded-xl">
                    <span>Total Audited Cost:</span>
                    <span className="text-base text-slate-900 dark:text-white">₹{breakdown.total_vendor_cost?.toLocaleString()}</span>
                  </div>
                </div>

                {/* Operational Cost Inputs */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-600 dark:text-slate-400 mb-1">Handling Cost (₹)</label>
                    <input type="number" min={0} value={opsCosts.handling} onChange={(e) => setOpsCosts({ ...opsCosts, handling: Number(e.target.value) })} className="w-full px-2.5 py-1.5 bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-600 dark:text-slate-400 mb-1">Warehousing (₹)</label>
                    <input type="number" min={0} value={opsCosts.warehousing} onChange={(e) => setOpsCosts({ ...opsCosts, warehousing: Number(e.target.value) })} className="w-full px-2.5 py-1.5 bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-600 dark:text-slate-400 mb-1">Packaging (₹)</label>
                    <input type="number" min={0} value={opsCosts.packaging} onChange={(e) => setOpsCosts({ ...opsCosts, packaging: Number(e.target.value) })} className="w-full px-2.5 py-1.5 bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-lg" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-600 dark:text-slate-400 mb-1">Labour / Ops (₹)</label>
                    <input type="number" min={0} value={opsCosts.labour} onChange={(e) => setOpsCosts({ ...opsCosts, labour: Number(e.target.value) })} className="w-full px-2.5 py-1.5 bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-lg" />
                  </div>
                </div>

                {/* External Market Reference Rates */}
                {breakdown.reference_rates && breakdown.reference_rates.length > 0 && (
                  <div className="premium-bezel p-5 space-y-3">
                    <div className="flex justify-between items-center pb-2 border-b border-gray-100 dark:border-white/10">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-gray-700 dark:text-slate-300 flex items-center gap-1.5">
                        <Info size={14} className="text-[var(--brand-hover)]" /> Live Market Reference Rates
                      </span>
                    </div>
                    <div className="space-y-2 pt-1">
                      {breakdown.reference_rates.map((ref, idx) => (
                        <div key={idx} className="flex justify-between items-center py-2 px-3 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 rounded-lg text-xs">
                          <div className="flex flex-col">
                            <span className="font-bold text-gray-800 dark:text-slate-200">{ref.provider}</span>
                            <span className="text-gray-500 dark:text-slate-400 font-medium">{ref.estimated_days}</span>
                          </div>
                          <span className={`font-black text-sm ${ref.rate < (breakdown.total_vendor_cost || 0) ? 'text-red-600' : 'text-emerald-600'}`}>
                            ₹{ref.rate.toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Margin & Floor Protection Banner */}
                <div className={`p-4 rounded-2xl border ${
                  !breakdown.requires_ceo_approval
                    ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 dark:bg-red-500/15 border-red-200 text-red-900'
                }`}>
                  <div className="flex items-start gap-3">
                    {!breakdown.requires_ceo_approval ? (
                      <ShieldCheck size={22} className="text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <ShieldAlert size={22} className="text-red-600 shrink-0 mt-0.5" />
                    )}
                    <div className="flex-1">
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-black uppercase tracking-wider">
                          Gross Margin: {breakdown.gross_margin_percentage}% (₹{breakdown.gross_margin_amount?.toLocaleString()})
                        </span>
                        <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase ${
                          !breakdown.requires_ceo_approval
                            ? 'bg-emerald-200/80 text-emerald-900'
                            : 'bg-red-200/80 text-red-900'
                        }`}>
                          {!breakdown.requires_ceo_approval ? '3% Safety Floor Passed' : 'Floor Protection Triggered'}
                        </span>
                      </div>
                      <p className="text-xs mt-1.5 opacity-90 leading-relaxed">
                        {!breakdown.requires_ceo_approval
                          ? `This quotation retains a safe profit margin above the mandatory minimum protection floor.`
                          : `WARNING: The effective margin is below the mandatory floor protection limit! Manager override or pricing adjustment required.`}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Pickup Executive Payout */}
                <div className="flex justify-between items-center p-3.5 bg-[var(--brand-light)]/60 border border-[var(--brand-hover)] rounded-xl text-xs text-[var(--brand-hover)] font-medium">
                  <span className="flex items-center gap-1.5 font-bold">
                    <Package size={14} className="text-[var(--brand-hover)]" /> Doorstep Pickup Executive Payout Allowance:
                  </span>
                  <span className="font-extrabold text-[var(--brand-hover)] text-sm">₹{(breakdown.pickup_executive_payout ?? 0).toLocaleString()}</span>
                </div>

                {/* Customer Price & Discount Adjustments */}
                <div className="border-t border-gray-100 dark:border-white/10 pt-4 space-y-4">
                  <h4 className="text-xs font-bold uppercase text-gray-400 dark:text-slate-500 tracking-wider">Customer Final Pricing & Adjustments</h4>
                  
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">Negotiated Discount (₹)</label>
                      <input
                        type="number"
                        value={verifyDiscount}
                        onChange={(e) => setVerifyDiscount(Number(e.target.value))}
                        placeholder="0"
                        className="w-full px-4 py-2.5 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-sm font-semibold text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                      />
                    </div>

                    <div className="bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 p-3 rounded-xl border border-gray-200 dark:border-white/10 text-right flex flex-col justify-center">
                      <span className="text-[11px] font-bold text-gray-500 dark:text-slate-400 uppercase">Calculated Customer Total</span>
                      <span className="text-2xl font-black text-[var(--brand-hover)]">
                        ₹{Math.max(0, ((breakdown.final_customer_price ?? 0) + (breakdown.discount_amount || 0)) - verifyDiscount).toLocaleString()}
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">Staff Verification Notes</label>
                    <textarea
                      rows={2}
                      value={verifyNotes}
                      onChange={(e) => setVerifyNotes(e.target.value)}
                      placeholder="Add staff notes regarding margin approval, special rates, or customer negotiations..."
                      className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                    />
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap gap-2 pt-3 border-t border-gray-100 dark:border-white/10">
                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() => handleStatusUpdate('rejected')}
                    className="px-4 py-2.5 bg-red-50 dark:bg-red-500/15 hover:bg-red-100 dark:bg-red-500/15 text-red-700 border border-red-200 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <XCircle size={14} />
                    <span>Reject Request</span>
                  </button>

                  <div className="flex-1 flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => handlePersistMarginVerification('request_correction')}
                      className="px-3 py-2.5 border border-amber-300 bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      Flag Correction
                    </button>

                    <button
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => handlePersistMarginVerification('verify')}
                      className="px-4 py-2.5 border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <ShieldCheck size={14} className="text-emerald-600" />
                      <span>Audit &amp; Save Margin</span>
                    </button>

                    {isAdmin && (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={overrideReason}
                          onChange={(e) => setOverrideReason(e.target.value)}
                          placeholder="Override reason..."
                          className="px-2.5 py-2 text-xs bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl w-36"
                        />
                        <button
                          type="button"
                          disabled={updatingStatus || (breakdown.requires_ceo_approval && overrideReason.trim().length < 5)}
                          onClick={() => handleApproveOrOverride(breakdown.requires_ceo_approval ? 'override' : 'approve')}
                          className="px-3.5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold disabled:opacity-40 cursor-pointer"
                        >
                          {breakdown.requires_ceo_approval ? 'Override & Approve' : 'Approve'}
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => handleStatusUpdate('sent')}
                      className="px-5 py-2.5 bg-[var(--brand-hover)] hover:bg-[#14501C] text-white rounded-xl text-xs font-bold shadow-md transition-colors flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Send size={14} />
                      <span>{updatingStatus ? 'Updating...' : 'Approve & Send Quote'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => handleStatusUpdate('accepted')}
                      className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md transition-colors flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <CheckCircle2 size={14} />
                      <span>Accept & Book Now</span>
                    </button>
                  </div>
                </div>

              </div>
            ) : null}

          </div>
        </PortalModal>
      )}

      {/* Generate Quote Modal */}
      {showCreateModal && (
        <PortalModal onClose={() => setShowCreateModal(false)}>
          <div className="bg-white dark:bg-[var(--bg-card)] rounded-xl max-w-lg w-full p-8 shadow-2xl space-y-6">
            <div className="flex justify-between items-center pb-3 border-b border-gray-100 dark:border-white/10">
              <h3 className="text-xl font-bold text-[var(--text-primary)]">Generate Quotation</h3>
              <button onClick={() => setShowCreateModal(false)} className="text-gray-400 hover:text-gray-600 dark:text-slate-400">
                <X size={20} />
              </button>
            </div>

            {formError && (
              <div className="p-3 bg-red-50 dark:bg-red-500/15 text-red-600 rounded-xl text-xs flex items-center space-x-2">
                <AlertCircle size={14} />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleCreateQuote} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">Destination Country *</label>
                <select
                  value={form.destination_country}
                  onChange={(e) => setForm({ ...form, destination_country: e.target.value })}
                  className="w-full px-4 py-2.5 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30 font-semibold text-gray-800 dark:text-slate-200"
                >
                  {COUNTRIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">Actual Weight (kg) *</label>
                  <input
                    type="number"
                    step="0.5"
                    required
                    value={form.actual_weight}
                    onChange={(e) => setForm({ ...form, actual_weight: Number(e.target.value) })}
                    className="w-full px-4 py-2.5 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">Preferred Linehaul</label>
                  <select
                    value={form.courier_name}
                    onChange={(e) => setForm({ ...form, courier_name: e.target.value })}
                    className="w-full px-4 py-2.5 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  >
                    <option value="DHL">DHL Express</option>
                    <option value="FedEx">FedEx International</option>
                    <option value="UPS">UPS Worldwide</option>
                    <option value="Aramex">Aramex Express</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 dark:text-slate-400 mb-1">Length (cm)</label>
                  <input
                    type="number"
                    value={form.length}
                    onChange={(e) => setForm({ ...form, length: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 dark:text-slate-400 mb-1">Width (cm)</label>
                  <input
                    type="number"
                    value={form.width}
                    onChange={(e) => setForm({ ...form, width: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 dark:text-slate-400 mb-1">Height (cm)</label>
                  <input
                    type="number"
                    value={form.height}
                    onChange={(e) => setForm({ ...form, height: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">Negotiated Discount (₹)</label>
                  <input
                    type="number"
                    value={form.discount_amount}
                    onChange={(e) => setForm({ ...form, discount_amount: Number(e.target.value) })}
                    placeholder="0"
                    className="w-full px-4 py-2 bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">Initial Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-sm"
                  >
                    <option value="draft">Draft (Recommended)</option>
                    <option value="pending_verification">Submit for Verification</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 dark:text-slate-400 mb-1">Validity (Days)</label>
                  <input type="number" min={1} max={90} value={form.valid_days} onChange={(e) => setForm({ ...form, valid_days: Number(e.target.value) })} className="w-full px-3 py-2 bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-xs" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 dark:text-slate-400 mb-1">Frequency</label>
                  <select value={form.shipment_frequency} onChange={(e) => setForm({ ...form, shipment_frequency: e.target.value })} className="w-full px-3 py-2 bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-xs">
                    <option value="Daily">Daily</option>
                    <option value="Weekly">Weekly</option>
                    <option value="Monthly">Monthly</option>
                    <option value="Ad-hoc">Ad-hoc</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 dark:text-slate-400 mb-1">Est. Volume/mo</label>
                  <input type="number" min={0} value={form.expected_monthly_volume} onChange={(e) => setForm({ ...form, expected_monthly_volume: Number(e.target.value) })} className="w-full px-3 py-2 bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-xs" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">Commercial Terms</label>
                <input
                  type="text"
                  value={form.commercial_terms}
                  onChange={(e) => setForm({ ...form, commercial_terms: e.target.value })}
                  placeholder="e.g. Net 15 days, DAP terms, minimum monthly commitment"
                  className="w-full px-3 py-2 bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-xs"
                />
              </div>

              <div className="flex space-x-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="flex-1 py-2.5 border border-gray-200 dark:border-white/10 text-gray-700 dark:text-slate-300 rounded-xl text-sm font-semibold hover:bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 bg-[var(--brand-hover)] hover:bg-[#14501C] text-white rounded-xl text-sm font-bold shadow-md disabled:opacity-50"
                >
                  {submitting ? 'Calculating...' : 'Generate Quote'}
                </button>
              </div>
            </form>
          </div>
        </PortalModal>
      )}

      {/* Accept Quote & Convert to Booking Modal */}
      {showAcceptModal && (
        <PortalModal onClose={() => setShowAcceptModal(null)}>
          <div className="bg-white dark:bg-[var(--bg-card)] rounded-xl max-w-lg w-full p-5 sm:p-8 shadow-2xl space-y-6 max-h-[90dvh] overflow-y-auto">
            <div className="flex justify-between items-center pb-3 border-b border-gray-100 dark:border-white/10">
              <div>
                <h3 className="text-xl font-bold text-[var(--text-primary)]">Confirm & Book Shipment</h3>
                <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">Quote #{showAcceptModal.quote_number} · Total: ₹{showAcceptModal.final_total}</p>
              </div>
              <button onClick={() => setShowAcceptModal(null)} className="text-gray-400 hover:text-gray-600 dark:text-slate-400">
                <X size={20} />
              </button>
            </div>

            {bookError && (
              <div className="flex items-center gap-2 p-3 bg-red-50 dark:bg-red-500/15 border border-red-200 rounded-xl text-xs font-semibold text-red-700">
                <AlertCircle size={14} /> {bookError}
              </div>
            )}
            <form onSubmit={handleAcceptAndBook} className="space-y-4">
              <h4 className="text-xs font-bold uppercase text-gray-400 dark:text-slate-500 tracking-wider">Receiver Information</h4>
              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">Receiver Full Name *</label>
                <input
                  type="text"
                  required
                  value={bookForm.receiver_name}
                  onChange={(e) => setBookForm({ ...bookForm, receiver_name: e.target.value })}
                  className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">Receiver Phone *</label>
                  <input
                    type="text"
                    required
                    value={bookForm.receiver_phone}
                    onChange={(e) => setBookForm({ ...bookForm, receiver_phone: e.target.value })}
                    className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">Destination City *</label>
                  <input
                    type="text"
                    required
                    value={bookForm.receiver_city}
                    onChange={(e) => setBookForm({ ...bookForm, receiver_city: e.target.value })}
                    className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">Receiver Full Address *</label>
                <textarea
                  rows={2}
                  required
                  value={bookForm.receiver_address}
                  onChange={(e) => setBookForm({ ...bookForm, receiver_address: e.target.value })}
                  className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                />
              </div>

              <div className="flex space-x-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAcceptModal(null)}
                  className="flex-1 py-2.5 border border-gray-200 dark:border-white/10 text-gray-700 dark:text-slate-300 rounded-xl text-sm font-semibold hover:bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={bookingLoading}
                  className="flex-1 py-2.5 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary)] text-white rounded-xl text-sm font-bold shadow-md disabled:opacity-50"
                >
                  {bookingLoading ? 'Booking...' : 'Create Booking'}
                </button>
              </div>
            </form>
          </div>
        </PortalModal>
      )}

      {/* Edit Quotation Modal */}
      {editingQuote && (
        <PortalModal onClose={() => setEditingQuote(null)}>
          <div className="bg-white dark:bg-[var(--bg-card)] rounded-xl max-w-lg w-full p-5 sm:p-8 shadow-2xl space-y-6 max-h-[90dvh] overflow-y-auto">
            <div className="flex justify-between items-center pb-3 border-b border-gray-100 dark:border-white/10">
              <div>
                <h3 className="text-xl font-bold text-[var(--text-primary)]">Edit Quotation</h3>
                <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">#{editingQuote.quote_number}</p>
              </div>
              <button onClick={() => setEditingQuote(null)} className="text-gray-400 hover:text-gray-600 dark:text-slate-400">
                <X size={20} />
              </button>
            </div>

            {editFormError && (
              <div className="flex items-center gap-2 p-3 bg-red-50 dark:bg-red-500/15 border border-red-200 rounded-xl text-xs font-semibold text-red-700">
                <AlertCircle size={14} /> {editFormError}
              </div>
            )}

            <form onSubmit={handleUpdateQuote} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">Destination Country *</label>
                <select
                  value={editQuoteForm.destination_country}
                  onChange={(e) => setEditQuoteForm({ ...editQuoteForm, destination_country: e.target.value })}
                  className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                >
                  {COUNTRIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">Actual Weight (kg) *</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    required
                    value={editQuoteForm.actual_weight}
                    onChange={(e) => setEditQuoteForm({ ...editQuoteForm, actual_weight: parseFloat(e.target.value) || 0 })}
                    className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">Status</label>
                  <select
                    value={editQuoteForm.status}
                    onChange={(e) => setEditQuoteForm({ ...editQuoteForm, status: e.target.value })}
                    className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  >
                    <option value="requested">Requested</option>
                    <option value="sent">Approved & Sent</option>
                    <option value="accepted">Accepted & Booked</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 dark:text-slate-400 mb-1">Length (cm)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    value={editQuoteForm.length}
                    onChange={(e) => setEditQuoteForm({ ...editQuoteForm, length: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 dark:text-slate-400 mb-1">Width (cm)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    value={editQuoteForm.width}
                    onChange={(e) => setEditQuoteForm({ ...editQuoteForm, width: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 dark:text-slate-400 mb-1">Height (cm)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    value={editQuoteForm.height}
                    onChange={(e) => setEditQuoteForm({ ...editQuoteForm, height: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">Category</label>
                  <select
                    value={editQuoteForm.category}
                    onChange={(e) => setEditQuoteForm({ ...editQuoteForm, category: e.target.value })}
                    className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  >
                    <option value="Document & Parcels">Document & Parcels</option>
                    <option value="Food Items & Medicine">Food Items & Medicine</option>
                    <option value="Commercial Goods">Commercial Goods</option>
                    <option value="Baggage & Relocation">Baggage & Relocation</option>
                    <option value="Luxury & Electronics">Luxury & Electronics</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">Courier Partner</label>
                  <select
                    value={editQuoteForm.courier_name}
                    onChange={(e) => setEditQuoteForm({ ...editQuoteForm, courier_name: e.target.value })}
                    className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                  >
                    <option value="DHL">DHL Express</option>
                    <option value="FedEx">FedEx International</option>
                    <option value="UPS">UPS Worldwide</option>
                    <option value="Aramex">Aramex Priority</option>
                    <option value="Self Network">UniEx Global Direct</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">Discount Amount (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="50"
                  value={editQuoteForm.discount_amount}
                  onChange={(e) => setEditQuoteForm({ ...editQuoteForm, discount_amount: parseFloat(e.target.value) || 0 })}
                  className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">Notes / Instructions</label>
                <textarea
                  rows={2}
                  value={editQuoteForm.notes}
                  onChange={(e) => setEditQuoteForm({ ...editQuoteForm, notes: e.target.value })}
                  className="w-full px-4 py-2 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/30"
                />
              </div>

              <div className="flex space-x-3 pt-3">
                <button
                  type="button"
                  onClick={() => setEditingQuote(null)}
                  className="flex-1 py-2.5 border border-gray-200 dark:border-white/10 text-gray-700 dark:text-slate-300 rounded-xl text-sm font-semibold hover:bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSubmitting}
                  className="flex-1 py-2.5 bg-[var(--brand-hover)] hover:bg-[#14501C] text-white rounded-xl text-sm font-bold shadow-md disabled:opacity-50"
                >
                  {editSubmitting ? 'Recalculating & Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </PortalModal>
      )}

      {/* Delete Quotation Modal */}
      {deletingQuote && (
        <PortalModal onClose={() => setDeletingQuote(null)}>
          <div className="bg-white dark:bg-[var(--bg-card)] rounded-xl max-w-sm w-full p-6 shadow-2xl space-y-4">
            <div className="w-12 h-12 rounded-full bg-red-50 dark:bg-red-500/15 text-red-600 flex items-center justify-center mx-auto">
              <Trash2 size={24} />
            </div>
            <div className="text-center">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">Delete Quotation</h3>
              <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">
                Are you sure you want to delete quote <span className="font-semibold text-gray-800 dark:text-slate-200">#{deletingQuote.quote_number}</span> to <span className="font-semibold text-gray-800 dark:text-slate-200">{deletingQuote.destination_country}</span>? This action cannot be undone.
              </p>
            </div>
            <div className="flex space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setDeletingQuote(null)}
                className="flex-1 py-2 border border-gray-200 dark:border-white/10 text-gray-700 dark:text-slate-300 rounded-xl text-xs font-semibold hover:bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteQuote}
                disabled={deletingLoading}
                className="flex-1 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold shadow-md disabled:opacity-50"
              >
                {deletingLoading ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </PortalModal>
      )}
    </div>
  );
}
