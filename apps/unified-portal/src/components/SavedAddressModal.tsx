'use client';

/**
 * Shared "add a saved address" form — used both by the account dashboard's
 * Address Book (a standalone add flow) and by the booking flow's "Save to
 * Address Book" action (opened pre-filled with whatever the customer just
 * typed for sender/receiver). One component, one validation path, one
 * addressesApi.create() call site, instead of two separately-maintained
 * copies of the same form.
 */

import { useEffect, useState, type FormEvent } from 'react';
import { Globe, Loader2, User, X, Lock, CheckCircle2 } from 'lucide-react';
import { addressesApi, SavedAddress, SavedAddressCreate } from '@/lib/api';
import { lookupIndianPincode, lookupGlobalPostalCode } from '@/lib/pincode';

type AddressType = 'sender' | 'receiver';

export interface SavedAddressInitial {
  address_type?: AddressType;
  label?: string;
  full_name?: string;
  phone?: string;
  address_line1?: string;
  city?: string;
  state?: string;
  pincode?: string;
  country?: string;
}

interface SavedAddressModalProps {
  initial?: SavedAddressInitial;
  onClose: () => void;
  onSaved: (address: SavedAddress) => void;
}

function blankForm(initial?: SavedAddressInitial): SavedAddressCreate & { address_type: AddressType } {
  const type = initial?.address_type ?? 'sender';
  return {
    label: initial?.label ?? (type === 'receiver' ? 'Recipient' : 'Home'),
    full_name: initial?.full_name ?? '',
    phone: initial?.phone ?? '',
    address_line1: initial?.address_line1 ?? '',
    city: initial?.city ?? '',
    state: initial?.state ?? '',
    pincode: initial?.pincode ?? '',
    country: initial?.country ?? (type === 'receiver' ? 'United States' : 'India'),
    is_default: false,
    address_type: type,
  };
}

export default function SavedAddressModal({ initial, onClose, onSaved }: SavedAddressModalProps) {
  const [form, setForm] = useState(() => blankForm(initial));
  const [pincodeLoading, setPincodeLoading] = useState(false);
  const [pincodeResolvedMsg, setPincodeResolvedMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Re-seed the form if the caller opens the modal again with different
  // prefill values (e.g. switching from the sender section to the receiver
  // section in booking without unmounting the modal component).
  useEffect(() => {
    setForm(blankForm(initial));
    setError('');
    setPincodeResolvedMsg('');
    if (initial?.pincode && initial?.city && initial?.state) {
      setPincodeResolvedMsg(`✓ Verified: ${initial.city}, ${initial.state}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  const handlePincodeChange = async (rawPincode: string) => {
    const isIndia = (form.country || '').toLowerCase() === 'india' || form.address_type === 'sender';
    const clean = isIndia ? rawPincode.replace(/\D/g, '').slice(0, 6) : rawPincode.slice(0, 12);
    setForm(f => ({ ...f, pincode: clean }));

    if (isIndia && clean.length === 6) {
      setPincodeLoading(true);
      try {
        const res = await lookupIndianPincode(clean);
        if (res.valid) {
          setForm(f => ({ ...f, city: res.city, state: res.state }));
          setPincodeResolvedMsg(`✓ Verified: ${res.city}, ${res.state}`);
          setError('');
        } else {
          setPincodeResolvedMsg('');
          setError('Invalid or unserviceable Indian PIN code.');
        }
      } catch {
        setPincodeResolvedMsg('');
      } finally {
        setPincodeLoading(false);
      }
    } else if (!isIndia && clean.length >= 3 && form.country) {
      try {
        const res = await lookupGlobalPostalCode(clean, form.country);
        if (res.valid && (res.city || res.state)) {
          setForm(f => ({ ...f, city: res.city || f.city, state: res.state || f.state }));
          setPincodeResolvedMsg(`✓ Found: ${[res.city, res.state].filter(Boolean).join(', ')}`);
        }
      } catch {}
    } else {
      setPincodeResolvedMsg('');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.full_name?.trim() || !form.address_line1?.trim() || !form.city?.trim() || !form.state?.trim() || !form.pincode?.trim()) {
      setError('Please fill in all required fields: Name, Address, City, State, and Pincode.');
      return;
    }
    if (form.country?.toLowerCase() === 'india' && !/^[1-9]\d{5}$/.test(form.pincode.trim())) {
      setError('Please enter a valid 6-digit Indian PIN code.');
      return;
    }
    if (form.phone && form.phone.trim()) {
      const cleanPhone = form.phone.replace(/[\s-]/g, '');
      if (form.country?.toLowerCase() === 'india' && !/^[6-9]\d{9}$/.test(cleanPhone) && !/^\+?91[6-9]\d{9}$/.test(cleanPhone)) {
        setError('Please enter a valid 10-digit mobile number.');
        return;
      }
    }
    setSubmitting(true);
    setError('');
    try {
      const created = await addressesApi.create(form as SavedAddressCreate);
      onSaved(created);
    } catch (err: any) {
      setError(err.message || 'Failed to save address.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-3xl p-6 w-full max-w-lg shadow-2xl relative max-h-[90vh] overflow-y-auto">
        <button
          onClick={onClose}
          aria-label="Close"
          className="absolute top-2 right-2 flex h-10 w-10 items-center justify-center rounded-full text-gray-400 hover:text-gray-600"
        >
          <X size={18} />
        </button>
        <h3 className="text-lg sm:text-xl font-bold text-ink mb-1">
          Save {form.address_type === 'receiver' ? 'Receiver Address (Delivery)' : 'Sender Address (Pickup)'}
        </h3>
        <p className="text-xs sm:text-sm text-ink-soft font-semibold mb-4">Save address details for 1-click booking autofill.</p>

        {/* Address Type Toggle */}
        <div className="grid grid-cols-2 gap-2 p-1.5 bg-gray-100 rounded-2xl mb-4">
          <button
            type="button"
            onClick={() => setForm(f => ({ ...f, address_type: 'sender', country: 'India', label: f.label === 'Recipient' ? 'Home' : f.label }))}
            className={`py-2 px-3 rounded-md text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              form.address_type === 'sender' ? 'bg-white text-emerald-800 shadow-xs' : 'text-gray-600 hover:text-ink'
            }`}
          >
            <User size={15} /> Sender (Pickup in India)
          </button>
          <button
            type="button"
            onClick={() => setForm(f => ({ ...f, address_type: 'receiver', country: f.country === 'India' ? 'United States' : f.country, label: f.label === 'Home' ? 'Recipient' : f.label }))}
            className={`py-2 px-3 rounded-md text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              form.address_type === 'receiver' ? 'bg-white text-blue-800 shadow-xs' : 'text-gray-600 hover:text-ink'
            }`}
          >
            <Globe size={15} /> Receiver (Destination)
          </button>
        </div>

        {error && (
          <div className="p-3 mb-3 rounded-md text-xs sm:text-sm font-semibold bg-red-50 text-red-700 border border-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs sm:text-sm font-bold text-ink mb-1">Label</label>
            <input
              type="text"
              placeholder={form.address_type === 'receiver' ? 'e.g. London Office, Client HQ, Relative Home' : 'e.g. Home, Office, Chennai Warehouse'}
              value={form.label}
              onChange={e => setForm({ ...form, label: e.target.value })}
              className="w-full border-2 border-hairline rounded-md px-4 py-2 text-sm sm:text-base font-semibold text-ink"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs sm:text-sm font-bold text-ink mb-1">
                {form.address_type === 'receiver' ? 'Receiver Full Name *' : 'Sender Full Name *'}
              </label>
              <input
                type="text"
                required
                value={form.full_name}
                onChange={e => setForm({ ...form, full_name: e.target.value })}
                className="w-full border-2 border-hairline rounded-md px-4 py-2 text-sm sm:text-base font-semibold text-ink"
              />
            </div>
            <div>
              <label className="block text-xs sm:text-sm font-bold text-ink mb-1">Phone Number</label>
              <input
                type="text"
                value={form.phone || ''}
                onChange={e => setForm({ ...form, phone: e.target.value })}
                placeholder={form.address_type === 'receiver' ? '+1 415 555 2671' : '9876543210'}
                className="w-full border-2 border-hairline rounded-md px-4 py-2 text-sm sm:text-base font-semibold text-ink"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs sm:text-sm font-bold text-ink mb-1">Address Line 1 *</label>
            <input
              type="text"
              required
              placeholder="Street address, apartment, suite"
              value={form.address_line1}
              onChange={e => setForm({ ...form, address_line1: e.target.value })}
              className="w-full border-2 border-hairline rounded-md px-4 py-2 text-sm sm:text-base font-semibold text-ink"
            />
          </div>

          <div className="grid sm:grid-cols-3 gap-2.5">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-ink uppercase tracking-wider">
                  {form.address_type === 'receiver' ? 'Postal / ZIP Code *' : 'Pincode *'}
                </label>
                {pincodeLoading && <Loader2 size={12} className="animate-spin text-brand" />}
              </div>
              <input
                type="text"
                required
                maxLength={12}
                placeholder={form.address_type === 'receiver' ? 'e.g. 10001' : 'e.g. 600032'}
                value={form.pincode || ''}
                onChange={e => handlePincodeChange(e.target.value)}
                className="w-full border-2 border-hairline rounded-md px-4 py-2 text-sm sm:text-base font-semibold text-ink"
              />
              {pincodeResolvedMsg && (
                <p className="text-xs text-emerald-800 font-bold mt-1 flex items-center gap-1">
                  <CheckCircle2 size={12} /> {pincodeResolvedMsg}
                </p>
              )}
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-ink uppercase tracking-wider">City *</label>
                {Boolean(pincodeResolvedMsg && form.city) && (
                  <span className="text-xs text-gray-500 font-medium flex items-center gap-0.5">
                    <Lock size={11} /> Locked
                  </span>
                )}
              </div>
              <div className="relative">
                <input
                  type="text"
                  required
                  readOnly={Boolean(pincodeResolvedMsg && form.city && form.address_type === 'sender')}
                  placeholder={form.address_type === 'receiver' ? 'e.g. New York' : 'e.g. Chennai'}
                  value={form.city}
                  onChange={e => setForm({ ...form, city: e.target.value })}
                  className={`w-full border-2 border-hairline rounded-md px-4 py-2 text-sm sm:text-base font-semibold text-ink ${
                    pincodeResolvedMsg && form.city && form.address_type === 'sender' ? 'bg-gray-50 text-gray-700 cursor-not-allowed pr-8' : ''
                  }`}
                />
                {Boolean(pincodeResolvedMsg && form.city && form.address_type === 'sender') && (
                  <Lock size={13} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                )}
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-ink uppercase tracking-wider">State *</label>
                {Boolean(pincodeResolvedMsg && form.state) && (
                  <span className="text-xs text-gray-500 font-medium flex items-center gap-0.5">
                    <Lock size={11} /> Locked
                  </span>
                )}
              </div>
              <div className="relative">
                <input
                  type="text"
                  required
                  readOnly={Boolean(pincodeResolvedMsg && form.state && form.address_type === 'sender')}
                  placeholder={form.address_type === 'receiver' ? 'e.g. NY' : 'e.g. Tamil Nadu'}
                  value={form.state || ''}
                  onChange={e => setForm({ ...form, state: e.target.value })}
                  className={`w-full border-2 border-hairline rounded-md px-4 py-2 text-sm sm:text-base font-semibold text-ink ${
                    pincodeResolvedMsg && form.state && form.address_type === 'sender' ? 'bg-gray-50 text-gray-700 cursor-not-allowed pr-8' : ''
                  }`}
                />
                {Boolean(pincodeResolvedMsg && form.state && form.address_type === 'sender') && (
                  <Lock size={13} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                )}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs sm:text-sm font-bold text-ink mb-1">Country</label>
            <input
              type="text"
              value={form.country}
              onChange={e => setForm({ ...form, country: e.target.value })}
              placeholder={form.address_type === 'receiver' ? 'e.g. United States, United Kingdom' : 'India'}
              className="w-full border-2 border-hairline rounded-md px-4 py-2 text-sm sm:text-base font-semibold text-ink"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              id="save_addr_is_default"
              checked={form.is_default || false}
              onChange={e => setForm({ ...form, is_default: e.target.checked })}
              className="w-4 h-4 text-brand rounded accent-brand"
            />
            <label htmlFor="save_addr_is_default" className="text-xs sm:text-sm font-bold text-ink">Set as default address</label>
          </div>

          <div className="pt-3 flex gap-2">
            <button type="submit" disabled={submitting} className="flex-1 btn-primary py-2.5 text-sm sm:text-base font-bold cursor-pointer">
              {submitting ? <Loader2 size={16} className="animate-spin" /> : 'Save Address'}
            </button>
            <button type="button" onClick={onClose} className="btn-secondary py-2.5 text-sm sm:text-base font-bold cursor-pointer">
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
