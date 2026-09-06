'use client';

import { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { crmApi, CRMQuotation, CRMLead } from '@/lib/api';
import {
  FileText, Plus, Search, RefreshCw, CheckCircle2,
  AlertCircle, DollarSign, X, ArrowRight, Package, Truck
} from 'lucide-react';
import {
  validateFullName, validatePhone, validatePositiveNumber, validateRequiredText, validatePincode
} from '@/lib/validation';
import PageIntro from '../PageIntro';

interface QuotationsSectionProps {
  initialLead?: CRMLead | null;
}

const COUNTRIES = [
  'United States', 'United Kingdom', 'United Arab Emirates', 'Canada',
  'Australia', 'Germany', 'Singapore', 'Malaysia', 'Saudi Arabia',
  'France', 'New Zealand', 'Kuwait', 'Qatar', 'Oman'
];

export default function QuotationsSection({ initialLead }: QuotationsSectionProps) {
  const searchParams = useSearchParams();
  const [quotes, setQuotes] = useState<CRMQuotation[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showAcceptModal, setShowAcceptModal] = useState<CRMQuotation | null>(null);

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
    notes: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [formFieldErrors, setFormFieldErrors] = useState<Record<string, string>>({});
  const [bookError, setBookError] = useState('');
  const [bookFieldErrors, setBookFieldErrors] = useState<Record<string, string>>({});
  const [successMsg, setSuccessMsg] = useState('');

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
    payment_mode: 'online',
  });
  const [bookingLoading, setBookingLoading] = useState(false);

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
        notes: form.notes,
      });
      setQuotes([q, ...quotes]);
      setShowCreateModal(false);
      setSuccessMsg(`Quote #${q.quote_number} generated successfully! Total: ₹${q.final_total}`);
    } catch (err: any) {
      setFormError(err.message || 'Failed to calculate quote using rate engine');
    } finally {
      setSubmitting(false);
    }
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

    const rPhone = validatePhone(bookForm.receiver_phone, true);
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
      setSuccessMsg(`Booking #${res.booking_number} created successfully.`);
      setShowAcceptModal(null);
      loadQuotes();
    } catch (err: any) {
      setBookError(err.message || 'Failed to accept quote and book');
    } finally {
      setBookingLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageIntro
        icon={FileText}
        title="Quotations"
        description="Generate live international shipping rate quotes from the pricing engine, then convert accepted quotes directly into bookings."
        stat={`${quotes.length} quotations`}
      />
      {/* Header */}
      <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#171A17]">Quotation Management</h2>
          <p className="text-xs text-gray-500 mt-0.5">Real-time international tariff quotes connected to linehaul pricing engine.</p>
        </div>

        {successMsg && (
          <div className="flex items-center gap-2 mt-3 sm:mt-0 px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-semibold text-emerald-700">
            <CheckCircle2 size={14} /> {successMsg}
            <button onClick={() => setSuccessMsg('')} className="ml-1 text-emerald-500 hover:text-emerald-700"><X size={12} /></button>
          </div>
        )}
        <button
          onClick={() => setShowCreateModal(true)}
          className="flex items-center space-x-2 px-5 py-2.5 bg-[#1d4ed8] hover:bg-[#1e40af] text-white rounded-lg font-bold text-sm shadow-md transition-all hover:scale-105"
        >
          <Plus size={18} />
          <span>New Quotation</span>
        </button>
      </div>

      {/* Quotation List */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden divide-y divide-gray-100">
        {quotes.length > 0 ? (
          quotes.map((q) => (
            <div key={q.id} className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-gray-50/60 transition-colors">
              <div>
                <div className="flex items-center space-x-3">
                  <span className="font-black text-[#171A17] text-base">#{q.quote_number}</span>
                  <span className="px-2.5 py-0.5 bg-emerald-50 text-emerald-700 rounded-md text-xs font-bold uppercase">
                    {q.status}
                  </span>
                  <span className="px-2.5 py-0.5 bg-gray-100 text-gray-700 rounded-md text-xs font-semibold">
                    {q.courier_name} {q.service_name}
                  </span>
                </div>
                <div className="text-xs text-gray-500 mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span>Destination: <strong>{q.destination_country}</strong></span>
                  <span>Weight: <strong>{q.actual_weight} kg</strong> (Chg: {q.chargeable_weight} kg)</span>
                  <span>Base: ₹{q.base_rate} · Fuel: ₹{q.fuel_surcharge} · GST: ₹{q.gst_amount}</span>
                  {q.discount_amount > 0 && <span className="text-emerald-600 font-bold">Discount: -₹{q.discount_amount}</span>}
                </div>
              </div>

              <div className="flex items-center space-x-4 self-end md:self-center">
                <div className="text-right">
                  <div className="text-xs text-gray-400 uppercase font-bold">Final Total</div>
                  <div className="text-xl font-black text-[#1d4ed8]">₹{q.final_total?.toLocaleString()}</div>
                </div>

                {q.status !== 'accepted' && (
                  <button
                    onClick={() => {
                      setBookForm({ ...bookForm, receiver_country: q.destination_country });
                      setBookError('');
                      setShowAcceptModal(q);
                    }}
                    className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-md transition-colors flex items-center space-x-1.5"
                  >
                    <CheckCircle2 size={14} />
                    <span>Accept & Book</span>
                  </button>
                )}
              </div>
            </div>
          ))
        ) : (
          <div className="p-16 text-center text-gray-400">
            <FileText size={36} className="mx-auto text-gray-300 mb-2" />
            <p className="font-semibold text-gray-600">No quotations generated yet</p>
            <p className="text-xs text-gray-400 mt-1">Click "New Quotation" to calculate quotes with the live rate matrix.</p>
          </div>
        )}
      </div>

      {/* Generate Quote Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <div className="bg-white rounded-xl max-w-lg w-full p-8 shadow-2xl space-y-6">
            <div className="flex justify-between items-center pb-3 border-b border-gray-100">
              <h3 className="text-xl font-bold text-[#171A17]">Generate Quotation</h3>
              <button onClick={() => setShowCreateModal(false)} className="text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>

            {formError && (
              <div className="p-3 bg-red-50 text-red-600 rounded-xl text-xs flex items-center space-x-2">
                <AlertCircle size={14} />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleCreateQuote} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Destination Country *</label>
                <select
                  value={form.destination_country}
                  onChange={(e) => setForm({ ...form, destination_country: e.target.value })}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30 font-semibold text-gray-800"
                >
                  {COUNTRIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Actual Weight (kg) *</label>
                  <input
                    type="number"
                    step="0.5"
                    required
                    value={form.actual_weight}
                    onChange={(e) => setForm({ ...form, actual_weight: Number(e.target.value) })}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Preferred Linehaul</label>
                  <select
                    value={form.courier_name}
                    onChange={(e) => setForm({ ...form, courier_name: e.target.value })}
                    className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30"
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
                  <label className="block text-[11px] font-bold text-gray-500 mb-1">Length (cm)</label>
                  <input
                    type="number"
                    value={form.length}
                    onChange={(e) => setForm({ ...form, length: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 mb-1">Width (cm)</label>
                  <input
                    type="number"
                    value={form.width}
                    onChange={(e) => setForm({ ...form, width: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-500 mb-1">Height (cm)</label>
                  <input
                    type="number"
                    value={form.height}
                    onChange={(e) => setForm({ ...form, height: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Negotiated Discount (₹)</label>
                <input
                  type="number"
                  value={form.discount_amount}
                  onChange={(e) => setForm({ ...form, discount_amount: Number(e.target.value) })}
                  placeholder="0"
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30"
                />
              </div>

              <div className="flex space-x-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="flex-1 py-2.5 border border-gray-200 text-gray-700 rounded-xl text-sm font-semibold hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 bg-[#1d4ed8] hover:bg-[#1e40af] text-white rounded-xl text-sm font-bold shadow-md disabled:opacity-50"
                >
                  {submitting ? 'Calculating...' : 'Generate Quote'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Accept Quote & Convert to Booking Modal */}
      {showAcceptModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <div className="bg-white rounded-xl max-w-lg w-full p-8 shadow-2xl space-y-6 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-3 border-b border-gray-100">
              <div>
                <h3 className="text-xl font-bold text-[#171A17]">Confirm & Book Shipment</h3>
                <p className="text-xs text-gray-500 mt-0.5">Quote #{showAcceptModal.quote_number} · Total: ₹{showAcceptModal.final_total}</p>
              </div>
              <button onClick={() => setShowAcceptModal(null)} className="text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>

            {bookError && (
                <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-700">
                  <AlertCircle size={14} /> {bookError}
                </div>
              )}
            <form onSubmit={handleAcceptAndBook} className="space-y-4">
              <h4 className="text-xs font-bold uppercase text-gray-400 tracking-wider">Receiver Information</h4>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Receiver Full Name *</label>
                <input
                  type="text"
                  required
                  value={bookForm.receiver_name}
                  onChange={(e) => setBookForm({ ...bookForm, receiver_name: e.target.value })}
                  className="w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Receiver Phone *</label>
                  <input
                    type="text"
                    required
                    value={bookForm.receiver_phone}
                    onChange={(e) => setBookForm({ ...bookForm, receiver_phone: e.target.value })}
                    className="w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Destination City *</label>
                  <input
                    type="text"
                    required
                    value={bookForm.receiver_city}
                    onChange={(e) => setBookForm({ ...bookForm, receiver_city: e.target.value })}
                    className="w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Receiver Full Address *</label>
                <textarea
                  rows={2}
                  required
                  value={bookForm.receiver_address}
                  onChange={(e) => setBookForm({ ...bookForm, receiver_address: e.target.value })}
                  className="w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/30"
                />
              </div>

              <div className="flex space-x-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAcceptModal(null)}
                  className="flex-1 py-2.5 border border-gray-200 text-gray-700 rounded-xl text-sm font-semibold hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={bookingLoading}
                  className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-bold shadow-md disabled:opacity-50"
                >
                  {bookingLoading ? 'Booking...' : 'Create Booking'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
