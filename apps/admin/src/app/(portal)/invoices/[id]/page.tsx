'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { 
  adminInvoiceApi, 
  AdminInvoice, 
  AdminInvoiceUpdatePayload, 
  InvoiceItem 
} from '@/lib/api';
import { 
  ArrowLeft, 
  CheckCircle2, 
  Clock, 
  AlertCircle, 
  Lock, 
  Unlock, 
  Download, 
  Printer, 
  Plus, 
  Trash2, 
  RefreshCw, 
  Check, 
  User, 
  Building2, 
  Coins, 
  AlertTriangle,
  FileText
} from 'lucide-react';

// Self-service Performa Invoice declared-goods-value cap — mirrors
// MAX_PERFORMA_INVOICE_VALUE in backend/app/api/admin_invoices.py.
const MAX_PERFORMA_INVOICE_VALUE = 25000;

export default function InvoiceEditorPage() {
  const params = useParams();
  const router = useRouter();
  const invoiceIdOrShipmentId = params.id as string;

  const [invoice, setInvoice] = useState<AdminInvoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'unsaved' | 'error'>('saved');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'error' | 'info' } | null>(null);

  // Debounce save timer reference
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastSavedRef = useRef<AdminInvoice | null>(null);

  const showToast = (text: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 4500);
  };

  const fetchInvoice = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data: any = await adminInvoiceApi.get(Number(invoiceIdOrShipmentId));
      const rawRows = data?.goods_rows || data?.items_json || [];
      const normalizedItems: InvoiceItem[] = Array.isArray(rawRows) && rawRows.length > 0
        ? rawRows.map((r: any, idx: number) => ({
            box_no: r.box_no || idx + 1,
            description: r.description || '',
            hsn_code: r.hsn_code || '',
            quantity: Number(r.quantity ?? r.qty ?? 1),
            unit: r.unit || 'NOS',
            unit_value: Number(r.unit_value ?? 0),
            total_value: Number(r.total_value ?? r.total ?? 0),
            igst_rate: Number(r.igst_rate ?? 0),
            igst_amount: Number(r.igst_amount ?? 0),
          }))
        : [{
            box_no: 1,
            description: '',
            hsn_code: '',
            quantity: 1,
            unit: 'NOS',
            unit_value: 0,
            total_value: 0,
            igst_rate: 0,
            igst_amount: 0,
          }];

      const normalized: AdminInvoice = {
        ...data,
        items_json: normalizedItems,
        subtotal: data?.subtotal || data?.grand_total || 0,
        tax_total: data?.tax_total || 0,
        grand_total: data?.grand_total || 0,
        declaration_text: data?.declaration_text || data?.declaration_statement || "I/We hereby declare that the information provided in this invoice is true and correct.",
      };

      setInvoice(normalized);
      lastSavedRef.current = JSON.parse(JSON.stringify(normalized));
      setSaveStatus('saved');
    } catch (err: any) {
      setError(err?.message || 'Failed to load performa invoice. Please check the shipment or invoice ID.');
    } finally {
      setLoading(false);
    }
  }, [invoiceIdOrShipmentId]);

  useEffect(() => {
    if (invoiceIdOrShipmentId) {
      fetchInvoice();
    }
  }, [fetchInvoice, invoiceIdOrShipmentId]);

  // Recalculate totals helper
  const calculateTotals = (items: InvoiceItem[]) => {
    let subtotal = 0;
    let taxTotal = 0;
    items.forEach(item => {
      const lineTotal = Number(item.quantity || 0) * Number(item.unit_value || 0);
      const lineTax = (lineTotal * Number(item.igst_rate || 0)) / 100;
      subtotal += lineTotal;
      taxTotal += lineTax;
    });
    return {
      subtotal: Math.round(subtotal * 100) / 100,
      tax_total: Math.round(taxTotal * 100) / 100,
      grand_total: Math.round((subtotal + taxTotal) * 100) / 100,
    };
  };

  // Debounced API Patch call
  const triggerAutoSave = (updatedData: AdminInvoice) => {
    if (updatedData.status === 'confirmed') return;

    setSaveStatus('unsaved');
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(async () => {
      setSaveStatus('saving');
      setSaveError(null);
      try {
        const payload: AdminInvoiceUpdatePayload = {
          shipper_name: updatedData.shipper_name,
          shipper_company: updatedData.shipper_company,
          shipper_address: updatedData.shipper_address,
          shipper_city: updatedData.shipper_city,
          shipper_state: updatedData.shipper_state,
          shipper_pincode: updatedData.shipper_pincode,
          shipper_country: updatedData.shipper_country,
          shipper_phone: updatedData.shipper_phone,
          shipper_email: updatedData.shipper_email,
          shipper_pan: updatedData.shipper_pan,
          shipper_gstin: updatedData.shipper_gstin,
          shipper_aadhaar: updatedData.shipper_aadhaar,
          shipper_iec: updatedData.shipper_iec,

          consignee_name: updatedData.consignee_name,
          consignee_company: updatedData.consignee_company,
          consignee_address: updatedData.consignee_address,
          consignee_city: updatedData.consignee_city,
          consignee_state: updatedData.consignee_state,
          consignee_pincode: updatedData.consignee_pincode,
          consignee_country: updatedData.consignee_country,
          consignee_phone: updatedData.consignee_phone,
          consignee_email: updatedData.consignee_email,
          consignee_tax_id: updatedData.consignee_tax_id,

          awb_number: updatedData.awb_number,
          invoice_date: updatedData.invoice_date,
          terms_of_invoice: updatedData.terms_of_invoice,
          destination_country: updatedData.destination_country,
          total_packages: updatedData.total_packages,
          actual_weight_kg: updatedData.actual_weight_kg,
          chargeable_weight_kg: updatedData.chargeable_weight_kg,
          currency: updatedData.currency,

          items_json: updatedData.items_json,
          subtotal: updatedData.subtotal,
          tax_total: updatedData.tax_total,
          grand_total: updatedData.grand_total,
          declaration_text: updatedData.declaration_text,
        };

        const result = await adminInvoiceApi.update(updatedData.id, payload);
        lastSavedRef.current = JSON.parse(JSON.stringify(result));
        setInvoice(result);
        setSaveStatus('saved');
      } catch (err: any) {
        setSaveStatus('error');
        setSaveError(err?.message || 'Failed to auto-save changes.');
      }
    }, 500);
  };

  // Immediate field update handler
  const handleFieldChange = (field: keyof AdminInvoice, value: any) => {
    if (!invoice || invoice.status === 'confirmed') return;

    const nextInvoice = { ...invoice, [field]: value };
    setInvoice(nextInvoice);
    triggerAutoSave(nextInvoice);
  };

  // Items table updates
  const handleItemChange = (index: number, key: keyof InvoiceItem, value: any) => {
    if (!invoice || invoice.status === 'confirmed') return;

    const items = [...(invoice.items_json || [])];
    const item = { ...items[index], [key]: value };

    if (key === 'quantity' || key === 'unit_value' || key === 'igst_rate') {
      const q = Number(key === 'quantity' ? value : item.quantity || 0);
      const u = Number(key === 'unit_value' ? value : item.unit_value || 0);
      const r = Number(key === 'igst_rate' ? value : item.igst_rate || 0);
      const lineTotal = Math.round(q * u * 100) / 100;
      item.total_value = lineTotal;
      item.igst_amount = Math.round(((lineTotal * r) / 100) * 100) / 100;
    }

    items[index] = item;
    const totals = calculateTotals(items);

    const nextInvoice: AdminInvoice = {
      ...invoice,
      items_json: items,
      ...totals,
    };
    setInvoice(nextInvoice);
    triggerAutoSave(nextInvoice);
  };

  const handleAddItem = () => {
    if (!invoice || invoice.status === 'confirmed') return;

    const currentItems = invoice.items_json || [];
    const newItem: InvoiceItem = {
      box_no: currentItems.length + 1,
      description: '',
      hsn_code: '',
      quantity: 1,
      unit: 'NOS',
      unit_value: 0,
      total_value: 0,
      igst_rate: 0,
      igst_amount: 0,
    };
    const items = [...currentItems, newItem];
    const totals = calculateTotals(items);

    const nextInvoice: AdminInvoice = {
      ...invoice,
      items_json: items,
      ...totals,
    };
    setInvoice(nextInvoice);
    triggerAutoSave(nextInvoice);
  };

  const handleRemoveItem = (index: number) => {
    if (!invoice || invoice.status === 'confirmed' || (invoice.items_json || []).length <= 1) return;

    const items = (invoice.items_json || []).filter((_, i) => i !== index);
    const totals = calculateTotals(items);

    const nextInvoice: AdminInvoice = {
      ...invoice,
      items_json: items,
      ...totals,
    };
    setInvoice(nextInvoice);
    triggerAutoSave(nextInvoice);
  };

  // Client validation - validate row fields except HSN
  const validateInvoice = (): string[] => {
    const errs: string[] = [];
    if (!invoice) return ['Invoice not loaded'];

    if (!invoice.shipper_name?.trim()) errs.push('Shipper Name is required');
    if (!invoice.shipper_address?.trim()) errs.push('Shipper Address is required');
    if (!invoice.consignee_name?.trim()) errs.push('Consignee Name is required');
    if (!invoice.consignee_address?.trim()) errs.push('Consignee Address is required');
    
    const items = invoice.items_json || [];
    if (items.length === 0) {
      errs.push('At least one item row is required');
    } else {
      items.forEach((it, idx) => {
        if (!it.description?.trim()) errs.push(`Row ${idx + 1}: Description is required`);
        if (Number(it.quantity) <= 0) errs.push(`Row ${idx + 1}: Quantity must be greater than 0`);
        if (Number(it.unit_value) <= 0) errs.push(`Row ${idx + 1}: Unit value must be greater than 0`);
      });
    }

    if (Number(invoice.grand_total) <= 0) {
      errs.push('Invoice Grand Total must be greater than 0');
    } else if (Number(invoice.grand_total) > MAX_PERFORMA_INVOICE_VALUE) {
      errs.push(`Declared goods value (₹${Number(invoice.grand_total).toLocaleString('en-IN')}) exceeds the ₹${MAX_PERFORMA_INVOICE_VALUE.toLocaleString('en-IN')} self-service Performa Invoice limit`);
    }
    return errs;
  };

  // Confirm action
  const handleConfirm = async () => {
    if (!invoice) return;
    const errors = validateInvoice();
    if (errors.length > 0) {
      setValidationErrors(errors);
      showToast(`Validation Failed: ${errors[0]}`, 'error');
      return;
    }
    setValidationErrors([]);
    setConfirming(true);

    try {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      // Save current latest state to database first
      await adminInvoiceApi.update(invoice.id, {
        shipper_name: invoice.shipper_name,
        shipper_company: invoice.shipper_company,
        shipper_address: invoice.shipper_address,
        shipper_city: invoice.shipper_city,
        shipper_state: invoice.shipper_state,
        shipper_pincode: invoice.shipper_pincode,
        shipper_country: invoice.shipper_country,
        shipper_phone: invoice.shipper_phone,
        shipper_email: invoice.shipper_email,
        shipper_pan: invoice.shipper_pan,
        shipper_gstin: invoice.shipper_gstin,
        shipper_aadhaar: invoice.shipper_aadhaar,
        shipper_iec: invoice.shipper_iec,

        consignee_name: invoice.consignee_name,
        consignee_company: invoice.consignee_company,
        consignee_address: invoice.consignee_address,
        consignee_city: invoice.consignee_city,
        consignee_state: invoice.consignee_state,
        consignee_pincode: invoice.consignee_pincode,
        consignee_country: invoice.consignee_country,
        consignee_phone: invoice.consignee_phone,
        consignee_email: invoice.consignee_email,
        consignee_tax_id: invoice.consignee_tax_id,

        awb_number: invoice.awb_number,
        invoice_date: invoice.invoice_date,
        terms_of_invoice: invoice.terms_of_invoice,
        destination_country: invoice.destination_country,
        total_packages: invoice.total_packages,
        actual_weight_kg: invoice.actual_weight_kg,
        chargeable_weight_kg: invoice.chargeable_weight_kg,
        currency: invoice.currency,

        items_json: invoice.items_json,
        subtotal: invoice.subtotal,
        tax_total: invoice.tax_total,
        grand_total: invoice.grand_total,
        declaration_text: invoice.declaration_text,
      });

      const res: any = await adminInvoiceApi.confirm(invoice.id);
      const updated = res?.invoice || res;
      setInvoice(updated);
      lastSavedRef.current = JSON.parse(JSON.stringify(updated));
      showToast(`Performa Invoice for ${updated.booking_number || updated.awb_number || updated.id} confirmed and locked! PDF download is now unlocked.`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to confirm invoice', 'error');
    } finally {
      setConfirming(false);
    }
  };

  // Reopen action
  const handleReopen = async () => {
    if (!invoice) return;
    if (!confirm('Are you sure you want to reopen this invoice for editing? PDF download will be gated until re-confirmed.')) {
      return;
    }
    setReopening(true);
    try {
      const res: any = await adminInvoiceApi.reopen(invoice.id);
      const updated = res?.invoice || res;
      setInvoice(updated);
      lastSavedRef.current = JSON.parse(JSON.stringify(updated));
      showToast('Invoice reopened as draft. You can now edit and re-confirm.', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Failed to reopen invoice', 'error');
    } finally {
      setReopening(false);
    }
  };

  // PDF download
  const handleDownloadPdf = async () => {
    if (!invoice) return;
    setDownloadingPdf(true);
    try {
      await adminInvoiceApi.downloadPdf(invoice.id, `Proforma_Invoice_${invoice.booking_number || invoice.id}.pdf`);
      showToast('Performa Invoice PDF downloaded successfully!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to download PDF', 'error');
    } finally {
      setDownloadingPdf(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center text-gray-500 gap-4">
        <RefreshCw className="animate-spin text-[var(--brand-primary)]" size={32} />
        <p className="text-xs font-semibold tracking-wide text-gray-600">Loading Performa Invoice Editor...</p>
      </div>
    );
  }

  if (error || !invoice) {
    return (
      <div className="min-h-screen bg-gray-50 p-8 flex flex-col items-center justify-center">
        <div className="bg-white border border-gray-200 rounded-2xl p-8 max-w-lg w-full text-center space-y-4 shadow-sm">
          <AlertCircle className="mx-auto text-rose-500" size={44} />
          <h2 className="text-lg font-bold text-gray-900">Invoice Not Found</h2>
          <p className="text-xs text-gray-500">{error || 'Could not locate invoice for this ID.'}</p>
          <div className="pt-3 flex justify-center gap-3">
            <Link href="/invoices" className="btn-outline text-xs">
              <ArrowLeft size={14} /> Back to Invoices
            </Link>
            <button onClick={fetchInvoice} className="btn-primary text-xs">
              <RefreshCw size={14} /> Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isConfirmed = invoice.status === 'confirmed';
  const isDraft = !isConfirmed;

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 pb-20">
      {/* Toast Notification */}
      {toastMessage && (
        <div 
          className={`fixed bottom-6 right-6 z-50 px-5 py-3 rounded-xl shadow-lg border flex items-center gap-3 text-xs font-bold transition-all transform animate-in fade-in slide-in-from-bottom-5 ${
            toastMessage.type === 'success' 
              ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-900 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/30' 
              : toastMessage.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-500/10 text-rose-900 dark:text-rose-300 border-rose-300'
              : 'bg-blue-50 text-blue-900 border-blue-300'
          }`}
        >
          {toastMessage.type === 'success' && <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />}
          {toastMessage.type === 'error' && <AlertCircle size={16} className="text-rose-600 dark:text-rose-400 shrink-0" />}
          {toastMessage.type === 'info' && <Clock size={16} className="text-blue-600 shrink-0" />}
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* Top Banner / Navigation Header */}
      <header className="sticky top-0 z-40 bg-white border-b border-gray-200 px-6 py-3.5 flex flex-wrap items-center justify-between gap-4 shadow-xs">
        <div className="flex items-center gap-3">
          <Link
            href="/invoices"
            className="p-2 rounded-xl border border-gray-200 hover:bg-gray-50 text-gray-600 hover:text-gray-900 transition-colors flex items-center gap-1.5 text-xs font-bold"
          >
            <ArrowLeft size={15} />
            <span>Invoices</span>
          </Link>

          <div>
            <div className="flex items-center gap-2.5">
              <span className="text-base font-black text-gray-900">Performa Invoice</span>
              <span className="font-mono text-xs font-bold text-[var(--brand-primary)]">#{invoice.invoice_number}</span>
              <span 
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                  isConfirmed 
                    ? 'bg-emerald-100 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/30' 
                    : 'bg-amber-100 text-amber-800 dark:text-amber-300 border border-amber-300'
                }`}
              >
                {isConfirmed ? <Lock size={12} /> : <Clock size={12} />}
                {isConfirmed ? 'Confirmed & Locked' : 'Draft — Needs Review'}
              </span>
            </div>
            <p className="text-xs text-gray-500 font-mono">
              Booking Ref: {invoice.booking_number} {invoice.awb_number ? `• AWB: ${invoice.awb_number}` : ''}
            </p>
          </div>
        </div>

        {/* Right Action Controls */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Autosave Pill */}
          {isDraft && (
            <div className="flex items-center gap-1.5 px-3 py-1 bg-gray-50 border border-gray-200 rounded-lg text-xs font-medium text-gray-600">
              {saveStatus === 'saved' && (
                <>
                  <Check size={13} className="text-emerald-600" />
                  <span>Saved</span>
                </>
              )}
              {saveStatus === 'saving' && (
                <>
                  <RefreshCw size={13} className="text-amber-600 dark:text-amber-400 animate-spin" />
                  <span className="text-amber-700 dark:text-amber-300">Saving...</span>
                </>
              )}
              {saveStatus === 'unsaved' && (
                <>
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                  <span>Unsaved</span>
                </>
              )}
              {saveStatus === 'error' && (
                <>
                  <AlertTriangle size={13} className="text-rose-600 dark:text-rose-400" />
                  <span className="text-rose-700 dark:text-rose-300">Save Error</span>
                </>
              )}
            </div>
          )}

          {/* Reopen Button */}
          {isConfirmed && (
            <button
              type="button"
              onClick={handleReopen}
              disabled={reopening}
              className="px-3.5 py-1.5 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-100 text-amber-900 dark:text-amber-300 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {reopening ? <RefreshCw size={13} className="animate-spin" /> : <Unlock size={13} />}
              Reopen for Edit
            </button>
          )}

          {/* Confirm & Lock Button */}
          {isDraft && (
            <button
              type="button"
              onClick={handleConfirm}
              disabled={confirming}
              className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer disabled:opacity-50"
            >
              {confirming ? <RefreshCw size={13} className="animate-spin" /> : <Lock size={13} />}
              Confirm & Lock Invoice
            </button>
          )}

          {/* PDF Download Button */}
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={isDraft || downloadingPdf}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
              isConfirmed
                ? 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer shadow-xs'
                : 'bg-gray-100 text-gray-400 border border-gray-200 cursor-not-allowed opacity-50'
            }`}
            title={isDraft ? 'Performa Invoice must be confirmed by admin to download PDF' : 'Download official Proforma Invoice PDF'}
          >
            {downloadingPdf ? <RefreshCw size={13} className="animate-spin" /> : <Printer size={13} />}
            Download PDF
          </button>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-6xl mx-auto mt-6 px-4 sm:px-6 space-y-6">
        {/* Dual Valuation Info Banner */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-300 dark:border-emerald-500/30 rounded-2xl p-4.5 shadow-2xs flex items-center justify-between">
            <div>
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-900 dark:text-emerald-300 block">Customer Product Value</span>
              <p className="text-xs text-emerald-800 dark:text-emerald-300 font-medium mt-0.5">Itemized goods valuation for customs performa declaration</p>
            </div>
            <div className="text-right">
              <span className="font-mono text-xl font-black text-emerald-800 dark:text-emerald-300">
                ₹{Number(invoice.grand_total || invoice.customer_product_value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4.5 shadow-2xs flex items-center justify-between">
            <div>
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 block">Courier Bill Amount</span>
              <p className="text-xs text-slate-600 font-medium mt-0.5">Shipping charges & tariffs billed for express booking</p>
            </div>
            <div className="text-right">
              <span className="font-mono text-xl font-black text-slate-900">
                {invoice.bill_amount != null || invoice.courier_total_price != null ? `₹${Number(invoice.bill_amount ?? invoice.courier_total_price).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}
              </span>
            </div>
          </div>
        </div>

        {/* Validation errors banner */}
        {validationErrors.length > 0 && (
          <div className="p-4 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-2xl text-xs text-rose-800 dark:text-rose-300 space-y-1">
            <div className="font-bold flex items-center gap-1.5 text-rose-900 dark:text-rose-300">
              <AlertTriangle size={15} /> Validation Required Before Confirmation:
            </div>
            <ul className="list-disc list-inside space-y-0.5 pl-1">
              {validationErrors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Shipper & Consignee Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Shipper Box */}
          <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-3 shadow-xs">
            <div className="flex items-center justify-between border-b border-gray-100 pb-2">
              <span className="text-xs font-extrabold text-[var(--brand-hover)] uppercase tracking-wider flex items-center gap-1.5">
                <User size={14} /> Shipper / Exporter
              </span>
              <span className="text-[10px] text-gray-400 font-bold">Origin (India)</span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-gray-600 mb-0.5">Shipper Name *</label>
                {isConfirmed ? (
                  <div className="font-bold text-gray-900">{invoice.shipper_name || '—'}</div>
                ) : (
                  <input
                    type="text"
                    value={invoice.shipper_name || ''}
                    onChange={e => handleFieldChange('shipper_name', e.target.value)}
                    className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs font-medium focus:ring-1 focus:ring-[var(--brand-primary)] outline-none"
                  />
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-600 mb-0.5">Street Address *</label>
                {isConfirmed ? (
                  <div className="text-gray-700 whitespace-pre-wrap">{invoice.shipper_address || '—'}</div>
                ) : (
                  <textarea
                    rows={2}
                    value={invoice.shipper_address || ''}
                    onChange={e => handleFieldChange('shipper_address', e.target.value)}
                    className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs font-medium focus:ring-1 focus:ring-[var(--brand-primary)] outline-none resize-none"
                  />
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 mb-0.5">City</label>
                  {isConfirmed ? (
                    <div className="text-gray-700">{invoice.shipper_city || '—'}</div>
                  ) : (
                    <input
                      type="text"
                      value={invoice.shipper_city || ''}
                      onChange={e => handleFieldChange('shipper_city', e.target.value)}
                      className="w-full border border-gray-200 rounded-lg px-2 py-1 text-xs outline-none"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 mb-0.5">State</label>
                  {isConfirmed ? (
                    <div className="text-gray-700">{invoice.shipper_state || '—'}</div>
                  ) : (
                    <input
                      type="text"
                      value={invoice.shipper_state || ''}
                      onChange={e => handleFieldChange('shipper_state', e.target.value)}
                      className="w-full border border-gray-200 rounded-lg px-2 py-1 text-xs outline-none"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 mb-0.5">Pincode</label>
                  {isConfirmed ? (
                    <div className="text-gray-700 font-mono">{invoice.shipper_pincode || '—'}</div>
                  ) : (
                    <input
                      type="text"
                      value={invoice.shipper_pincode || ''}
                      onChange={e => handleFieldChange('shipper_pincode', e.target.value)}
                      className="w-full border border-gray-200 rounded-lg px-2 py-1 text-xs font-mono outline-none"
                    />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-gray-100">
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 mb-0.5">PAN / Aadhaar</label>
                  {isConfirmed ? (
                    <div className="font-mono text-gray-800">{invoice.shipper_pan || invoice.shipper_aadhaar || '—'}</div>
                  ) : (
                    <input
                      type="text"
                      value={invoice.shipper_pan || invoice.shipper_aadhaar || ''}
                      onChange={e => handleFieldChange('shipper_pan', e.target.value)}
                      placeholder="PAN/Aadhaar"
                      className="w-full border border-gray-200 rounded-lg px-2 py-1 text-xs font-mono uppercase outline-none"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 mb-0.5">GSTIN / IEC</label>
                  {isConfirmed ? (
                    <div className="font-mono text-gray-800">{invoice.shipper_gstin || invoice.shipper_iec || '—'}</div>
                  ) : (
                    <input
                      type="text"
                      value={invoice.shipper_gstin || invoice.shipper_iec || ''}
                      onChange={e => handleFieldChange('shipper_gstin', e.target.value)}
                      placeholder="GSTIN/IEC"
                      className="w-full border border-gray-200 rounded-lg px-2 py-1 text-xs font-mono uppercase outline-none"
                    />
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Consignee Box */}
          <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-3 shadow-xs">
            <div className="flex items-center justify-between border-b border-gray-100 pb-2">
              <span className="text-xs font-extrabold text-blue-700 uppercase tracking-wider flex items-center gap-1.5">
                <Building2 size={14} /> Consignee / Receiver
              </span>
              <span className="text-[10px] text-gray-400 font-bold">Dest: {invoice.destination_country || 'International'}</span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-gray-600 mb-0.5">Consignee Name *</label>
                {isConfirmed ? (
                  <div className="font-bold text-gray-900">{invoice.consignee_name || '—'}</div>
                ) : (
                  <input
                    type="text"
                    value={invoice.consignee_name || ''}
                    onChange={e => handleFieldChange('consignee_name', e.target.value)}
                    className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs font-medium focus:ring-1 focus:ring-blue-500 outline-none"
                  />
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-600 mb-0.5">Delivery Address *</label>
                {isConfirmed ? (
                  <div className="text-gray-700 whitespace-pre-wrap">{invoice.consignee_address || '—'}</div>
                ) : (
                  <textarea
                    rows={2}
                    value={invoice.consignee_address || ''}
                    onChange={e => handleFieldChange('consignee_address', e.target.value)}
                    className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs font-medium focus:ring-1 focus:ring-blue-500 outline-none resize-none"
                  />
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 mb-0.5">City</label>
                  {isConfirmed ? (
                    <div className="text-gray-700">{invoice.consignee_city || '—'}</div>
                  ) : (
                    <input
                      type="text"
                      value={invoice.consignee_city || ''}
                      onChange={e => handleFieldChange('consignee_city', e.target.value)}
                      className="w-full border border-gray-200 rounded-lg px-2 py-1 text-xs outline-none"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 mb-0.5">Country</label>
                  {isConfirmed ? (
                    <div className="text-gray-900 font-bold">{invoice.consignee_country || '—'}</div>
                  ) : (
                    <input
                      type="text"
                      value={invoice.consignee_country || ''}
                      onChange={e => handleFieldChange('consignee_country', e.target.value)}
                      className="w-full border border-gray-200 rounded-lg px-2 py-1 text-xs font-bold outline-none"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 mb-0.5">Postal Code</label>
                  {isConfirmed ? (
                    <div className="text-gray-700 font-mono">{invoice.consignee_pincode || '—'}</div>
                  ) : (
                    <input
                      type="text"
                      value={invoice.consignee_pincode || ''}
                      onChange={e => handleFieldChange('consignee_pincode', e.target.value)}
                      className="w-full border border-gray-200 rounded-lg px-2 py-1 text-xs font-mono outline-none"
                    />
                  )}
                </div>
              </div>

              <div className="pt-1 border-t border-gray-100">
                <label className="block text-[10px] font-bold text-gray-500 mb-0.5">Consignee Tax ID / VAT / Passport</label>
                {isConfirmed ? (
                  <div className="font-mono text-gray-800">{invoice.consignee_tax_id || '—'}</div>
                ) : (
                  <input
                    type="text"
                    value={invoice.consignee_tax_id || ''}
                    onChange={e => handleFieldChange('consignee_tax_id', e.target.value)}
                    placeholder="VAT/Tax ID"
                    className="w-full border border-gray-200 rounded-lg px-2 py-1 text-xs font-mono outline-none"
                  />
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Goods Items Table */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-extrabold text-gray-900 uppercase tracking-wider flex items-center gap-1.5">
              <Coins size={14} className="text-amber-600 dark:text-amber-400" /> Itemized Goods & Valuation
            </h4>
            {isDraft && (
              <button
                type="button"
                onClick={handleAddItem}
                className="px-2.5 py-1 bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
              >
                <Plus size={13} /> Add Item Row
              </button>
            )}
          </div>

          <div className="overflow-x-auto border border-gray-200 rounded-xl bg-white shadow-xs">
            <table className="w-full text-xs text-left">
              <thead className="bg-gray-50 text-gray-600 font-bold border-b border-gray-200">
                <tr>
                  <th className="p-2.5 w-10 text-center">#</th>
                  <th className="p-2.5 min-w-[220px]">Description</th>
                  <th className="p-2.5 w-28">HSN Code</th>
                  <th className="p-2.5 w-16 text-center">Qty</th>
                  <th className="p-2.5 w-20">Unit</th>
                  <th className="p-2.5 w-24 text-right">Unit Val (₹)</th>
                  <th className="p-2.5 w-24 text-right">Total (₹)</th>
                  {isDraft && <th className="p-2.5 w-10 text-center"></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {(invoice?.items_json || []).map((it, idx) => {
                  const itemQty = Number(it.quantity ?? (it as any).qty ?? 1);
                  const itemUnitVal = Number(it.unit_value ?? 0);
                  const lineTotal = itemQty * itemUnitVal;
                  return (
                    <tr key={idx} className="hover:bg-gray-50/60">
                      <td className="p-2.5 text-center text-gray-400 font-mono">{idx + 1}</td>
                      <td className="p-2.5">
                        {isConfirmed ? (
                          <span className="font-semibold text-gray-800">{it.description}</span>
                        ) : (
                          <input
                            type="text"
                            value={it.description || ''}
                            onChange={e => handleItemChange(idx, 'description', e.target.value)}
                            placeholder="Enter item description"
                            className="w-full border border-gray-200 rounded px-2 py-1 text-xs outline-none"
                          />
                        )}
                      </td>
                      <td className="p-2.5">
                        {isConfirmed ? (
                          <span className="font-mono text-gray-700">{it.hsn_code || '—'}</span>
                        ) : (
                          <input
                            type="text"
                            value={it.hsn_code || ''}
                            onChange={e => handleItemChange(idx, 'hsn_code', e.target.value)}
                            placeholder="Optional"
                            className="w-full border border-gray-200 rounded px-2 py-1 font-mono text-xs outline-none"
                          />
                        )}
                      </td>
                      <td className="p-2.5 text-center">
                        {isConfirmed ? (
                          <span className="font-mono font-bold text-gray-800">{itemQty}</span>
                        ) : (
                          <input
                            type="number"
                            min="1"
                            value={it.quantity ?? (it as any).qty ?? ''}
                            onChange={e => handleItemChange(idx, 'quantity', Number(e.target.value))}
                            className="w-full text-center border border-gray-200 rounded px-1 py-1 font-mono text-xs outline-none"
                          />
                        )}
                      </td>
                      <td className="p-2.5">
                        {isConfirmed ? (
                          <span className="text-gray-700 uppercase">{it.unit || 'NOS'}</span>
                        ) : (
                          <input
                            type="text"
                            value={it.unit || 'NOS'}
                            onChange={e => handleItemChange(idx, 'unit', e.target.value)}
                            className="w-full border border-gray-200 rounded px-2 py-1 text-xs uppercase outline-none"
                          />
                        )}
                      </td>
                      <td className="p-2.5 text-right">
                        {isConfirmed ? (
                          <span className="font-mono text-gray-800">₹{itemUnitVal.toLocaleString()}</span>
                        ) : (
                          <input
                            type="number"
                            min="0"
                            step="10"
                            value={it.unit_value || ''}
                            onChange={e => handleItemChange(idx, 'unit_value', Number(e.target.value))}
                            className="w-full text-right border border-gray-200 rounded px-2 py-1 font-mono text-xs outline-none"
                          />
                        )}
                      </td>
                      <td className="p-2.5 text-right font-mono font-bold text-emerald-700 dark:text-emerald-300">
                        ₹{lineTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      {isDraft && (
                        <td className="p-2.5 text-center">
                          {(invoice.items_json || []).length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(idx)}
                              className="text-gray-400 hover:text-rose-600 p-1"
                              title="Delete row"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Summary Bar */}
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-white border border-gray-200 p-4 rounded-xl shadow-xs">
            <div className="text-xs text-gray-600">
              <span className="font-bold text-gray-700 block">Amount in Words:</span>
              <span className="italic text-amber-800 dark:text-amber-300 font-medium">{invoice.amount_in_words || 'Calculated upon confirmation'}</span>
            </div>
            <div className="text-xs text-right space-y-1 w-full sm:w-auto">
              <div className="text-gray-500">Declared Subtotal: <b className="font-mono text-gray-900">₹{Number(invoice.subtotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</b></div>
              <div className="text-sm font-extrabold text-gray-900 pt-1 border-t border-gray-200">
                Customer Product Value: <span className={`font-mono text-base ${Number(invoice.grand_total || 0) > MAX_PERFORMA_INVOICE_VALUE ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'}`}>₹{Number(invoice.grand_total || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>
              {Number(invoice.grand_total || 0) > MAX_PERFORMA_INVOICE_VALUE && (
                <div className="text-[11px] font-bold text-rose-700 dark:text-rose-300 flex items-center justify-end gap-1">
                  <AlertCircle size={12} />
                  Exceeds ₹{MAX_PERFORMA_INVOICE_VALUE.toLocaleString('en-IN')} self-service limit
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Customs Declaration Block */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-1.5 shadow-xs">
          <label className="text-xs font-bold text-gray-700 uppercase tracking-wider block">Customs Declaration Statement</label>
          {isConfirmed ? (
            <p className="text-xs text-gray-600 leading-relaxed italic">{invoice.declaration_text}</p>
          ) : (
            <textarea
              rows={2}
              value={invoice.declaration_text || ''}
              onChange={e => handleFieldChange('declaration_text', e.target.value)}
              className="w-full border border-gray-200 rounded-lg p-2 text-xs text-gray-800 outline-none leading-relaxed resize-none"
            />
          )}
        </div>
      </main>
    </div>
  );
}
