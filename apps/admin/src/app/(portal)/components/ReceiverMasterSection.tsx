'use client';

import React, { useState, useEffect } from 'react';
import { adminApi, addressesApi, SavedAddress } from '@/lib/api';
import { Search, Loader2, MapPin, UserCheck, Plus, X, AlertCircle } from 'lucide-react';
import { validateFullName, validatePhone, validateRequiredText, validatePostalCode } from '@/lib/validation';
import PageIntro from './PageIntro';

export default function ReceiverMasterSection() {
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [adding, setAdding] = useState(false);
  const [formData, setFormData] = useState({
    full_name: '',
    phone: '',
    address_line1: '',
    address_line2: '',
    city: '',
    state: '',
    country: '',
    postal_code: '',
  });

  const [error, setError] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const clearFieldError = (field: string) => {
    setFormErrors(prev => {
      if (!prev[field]) return prev;
      const updated = { ...prev };
      delete updated[field];
      return updated;
    });
  };

  const fetchAddresses = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await adminApi.getAddresses();
      setAddresses((data || []).filter((a: any) => a.label === 'Receiver'));
    } catch (err: any) {
      setError(err?.message || 'Unable to connect to server. Please check your network connection or try again.');
      setAddresses([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAddresses();
  }, [fetchAddresses]);

  const filtered = addresses.filter(a => 
    a.full_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (a.phone && a.phone.toLowerCase().includes(searchTerm.toLowerCase())) ||
    a.country.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const validateForm = () => {
    const errors: Record<string, string> = {};

    const nameCheck = validateFullName(formData.full_name, 'Receiver Full Name', true);
    if (!nameCheck.valid) errors.full_name = nameCheck.message!;

    const phoneCheck = validatePhone(formData.phone, true);
    if (!phoneCheck.valid) errors.phone = phoneCheck.message!;

    const addrCheck = validateRequiredText(formData.address_line1, 'Address Line 1', 3);
    if (!addrCheck.valid) errors.address_line1 = addrCheck.message!;

    const cityCheck = validateRequiredText(formData.city, 'City', 2);
    if (!cityCheck.valid) errors.city = cityCheck.message!;

    const stateCheck = validateRequiredText(formData.state, 'State / Province', 2);
    if (!stateCheck.valid) errors.state = stateCheck.message!;

    const countryCheck = validateRequiredText(formData.country, 'Destination Country', 2);
    if (!countryCheck.valid) errors.country = countryCheck.message!;

    const pinCheck = validatePostalCode(formData.postal_code, formData.country);
    if (!pinCheck.valid) errors.postal_code = pinCheck.message!;

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) {
      return;
    }

    setAdding(true);
    setError(null);
    try {
      await addressesApi.create({ ...formData, label: 'Receiver' });
      setShowModal(false);
      setFormData({
        full_name: '',
        phone: '',
        address_line1: '',
        address_line2: '',
        city: '',
        state: '',
        country: '',
        postal_code: '',
      });
      fetchAddresses();
    } catch (err: any) {
      setError(err.message || 'Failed to add receiver');
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageIntro
        icon={UserCheck}
        title="Receiver Master"
        description="Maintain the shared directory of international consignee/receiver addresses that users can pick from when booking a shipment, instead of retyping them each time."
        stat={`${addresses.length} saved receivers`}
      />

      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Receiver Master</h2>
          <p className="text-sm text-gray-500 mt-1">Manage global receiver addresses across all users</p>
        </div>
        <button onClick={() => { setShowModal(true); setFormErrors({}); }} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold flex items-center gap-2 transition-colors">
          <Plus size={16} /> Add Receiver
        </button>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200">
        <div className="p-4 border-b border-gray-200">
          <div className="relative max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
            <input 
              type="text" 
              placeholder="Search by name, phone, country..." 
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {error && (
          <div className="p-4 m-4 bg-red-50 border border-red-200 text-red-700 rounded-lg flex items-center justify-between">
            <span className="text-sm font-medium">{error}</span>
            <button onClick={fetchAddresses} className="px-3 py-1 bg-red-600 hover:bg-red-700 text-white rounded-xs font-bold text-xs">
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="p-8 flex justify-center text-gray-400"><Loader2 className="animate-spin" /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-gray-600">
              <thead className="text-xs font-bold text-gray-500 uppercase bg-gray-50">
                <tr>
                  <th className="px-6 py-4">Full Name</th>
                  <th className="px-6 py-4">Phone</th>
                  <th className="px-6 py-4">Address</th>
                  <th className="px-6 py-4">Location</th>
                  <th className="px-6 py-4">User ID</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filtered.map(a => (
                  <tr key={a.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 font-bold text-gray-900 flex items-center gap-2">
                      <UserCheck size={16} className="text-gray-400" /> {a.full_name}
                    </td>
                    <td className="px-6 py-4">{a.phone || '—'}</td>
                    <td className="px-6 py-4 truncate max-w-[200px]">{a.address_line1}</td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-1">
                        <MapPin size={14} className="text-gray-400" />
                        {a.city}, {a.country}
                      </div>
                    </td>
                    <td className="px-6 py-4 font-mono text-xs text-gray-500">#{a.user_id}</td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-gray-500">No addresses found</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-5 pb-3 border-b border-gray-100">
              <div>
                <h3 className="text-lg font-bold text-gray-900">Add New Receiver</h3>
                <p className="text-xs text-gray-500">Add a global international consignee address profile.</p>
              </div>
              <button onClick={() => setShowModal(false)} className="text-gray-400 hover:text-gray-600 p-1">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleAdd} noValidate className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    Full Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    placeholder="e.g. John Doe"
                    value={formData.full_name}
                    onChange={e => {
                      setFormData(f => ({ ...f, full_name: e.target.value }));
                      clearFieldError('full_name');
                    }}
                    className={`w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-2 transition-colors ${
                      formErrors.full_name
                        ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20'
                        : 'border-gray-200 focus:border-blue-500 focus:ring-blue-500/20'
                    }`}
                  />
                  {formErrors.full_name && (
                    <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                      <AlertCircle size={12} className="shrink-0" />
                      <span>{formErrors.full_name}</span>
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    Phone Number <span className="text-red-500">*</span>
                  </label>
                  <input
                    placeholder="e.g. +1 415 555 2671"
                    value={formData.phone}
                    onChange={e => {
                      setFormData(f => ({ ...f, phone: e.target.value }));
                      clearFieldError('phone');
                    }}
                    className={`w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-2 transition-colors ${
                      formErrors.phone
                        ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20'
                        : 'border-gray-200 focus:border-blue-500 focus:ring-blue-500/20'
                    }`}
                  />
                  {formErrors.phone && (
                    <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                      <AlertCircle size={12} className="shrink-0" />
                      <span>{formErrors.phone}</span>
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  Address Line 1 <span className="text-red-500">*</span>
                </label>
                <input
                  placeholder="Street address, apartment, suite, unit"
                  value={formData.address_line1}
                  onChange={e => {
                    setFormData(f => ({ ...f, address_line1: e.target.value }));
                    clearFieldError('address_line1');
                  }}
                  className={`w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-2 transition-colors ${
                    formErrors.address_line1
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20'
                      : 'border-gray-200 focus:border-blue-500 focus:ring-blue-500/20'
                  }`}
                />
                {formErrors.address_line1 && (
                  <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                    <AlertCircle size={12} className="shrink-0" />
                    <span>{formErrors.address_line1}</span>
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    Destination Country <span className="text-red-500">*</span>
                  </label>
                  <input
                    placeholder="e.g. United States, UK, Canada"
                    value={formData.country}
                    onChange={e => {
                      setFormData(f => ({ ...f, country: e.target.value }));
                      clearFieldError('country');
                      if (formData.postal_code) {
                        const check = validatePostalCode(formData.postal_code, e.target.value);
                        if (!check.valid) {
                          setFormErrors(prev => ({ ...prev, postal_code: check.message! }));
                        } else {
                          clearFieldError('postal_code');
                        }
                      }
                    }}
                    className={`w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-2 transition-colors ${
                      formErrors.country
                        ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20'
                        : 'border-gray-200 focus:border-blue-500 focus:ring-blue-500/20'
                    }`}
                  />
                  {formErrors.country && (
                    <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                      <AlertCircle size={12} className="shrink-0" />
                      <span>{formErrors.country}</span>
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    Postal / ZIP Code <span className="text-red-500">*</span>
                  </label>
                  <input
                    placeholder="e.g. 90210, SW1A 1AA"
                    value={formData.postal_code}
                    onChange={e => {
                      setFormData(f => ({ ...f, postal_code: e.target.value }));
                      clearFieldError('postal_code');
                    }}
                    className={`w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-2 transition-colors ${
                      formErrors.postal_code
                        ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20'
                        : 'border-gray-200 focus:border-blue-500 focus:ring-blue-500/20'
                    }`}
                  />
                  {formErrors.postal_code && (
                    <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                      <AlertCircle size={12} className="shrink-0" />
                      <span>{formErrors.postal_code}</span>
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    City <span className="text-red-500">*</span>
                  </label>
                  <input
                    placeholder="City"
                    value={formData.city}
                    onChange={e => {
                      setFormData(f => ({ ...f, city: e.target.value }));
                      clearFieldError('city');
                    }}
                    className={`w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-2 transition-colors ${
                      formErrors.city
                        ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20'
                        : 'border-gray-200 focus:border-blue-500 focus:ring-blue-500/20'
                    }`}
                  />
                  {formErrors.city && (
                    <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                      <AlertCircle size={12} className="shrink-0" />
                      <span>{formErrors.city}</span>
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">
                    State / Province <span className="text-red-500">*</span>
                  </label>
                  <input
                    placeholder="State or Province"
                    value={formData.state}
                    onChange={e => {
                      setFormData(f => ({ ...f, state: e.target.value }));
                      clearFieldError('state');
                    }}
                    className={`w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-2 transition-colors ${
                      formErrors.state
                        ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50/20'
                        : 'border-gray-200 focus:border-blue-500 focus:ring-blue-500/20'
                    }`}
                  />
                  {formErrors.state && (
                    <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                      <AlertCircle size={12} className="shrink-0" />
                      <span>{formErrors.state}</span>
                    </p>
                  )}
                </div>
              </div>

              <div className="flex gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="flex-1 border border-gray-200 text-gray-600 hover:bg-gray-50 py-2.5 rounded-xl text-sm font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adding}
                  className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold py-2.5 rounded-xl text-sm transition-colors flex items-center justify-center gap-2"
                >
                  {adding ? <Loader2 size={16} className="animate-spin" /> : null}
                  <span>{adding ? 'Saving...' : 'Save Receiver'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

