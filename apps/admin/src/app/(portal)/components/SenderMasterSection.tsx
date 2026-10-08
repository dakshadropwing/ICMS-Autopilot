'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { adminApi, addressesApi, SavedAddress } from '@/lib/api';
import { Search, Loader2, MapPin, Users, Plus, X, AlertCircle, CheckCircle2, Trash2, ArrowUpDown, ArrowUp, ArrowDown, Filter } from 'lucide-react';
import { validateFullName, validatePhone, validateRequiredText, validatePostalCode } from '@/lib/validation';
import { lookupPincode, INDIAN_STATES } from '@/lib/pincode';
import PageIntro from './PageIntro';
import PortalModal from './PortalModal';

type SortKey = 'full_name' | 'phone' | 'address_line1' | 'city' | 'user_id';

export default function SenderMasterSection() {
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [loading, setLoading] = useState(true);
  const [globalSearch, setGlobalSearch] = useState('');
  const [colFilters, setColFilters] = useState({
    name: '',
    phone: '',
    address: '',
    location: '',
    user: '',
  });
  const [sortConfig, setSortConfig] = useState<{ key: SortKey; dir: 'asc' | 'desc' } | null>({ key: 'full_name', dir: 'asc' });

  const [showModal, setShowModal] = useState(false);
  const [adding, setAdding] = useState(false);
  const [pincodeLoading, setPincodeLoading] = useState(false);
  const [pincodeResolved, setPincodeResolved] = useState(false);
  const [formData, setFormData] = useState({
    full_name: '',
    phone: '',
    address_line1: '',
    address_line2: '',
    city: '',
    state: '',
    country: 'India',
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
      setAddresses((data || []).filter((a: any) => a.label === 'Sender'));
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

  // Handle live PIN code lookup for India
  const handlePincodeChange = async (val: string) => {
    setFormData(prev => ({ ...prev, postal_code: val }));
    clearFieldError('postal_code');
    setPincodeResolved(false);

    const clean = val.trim();
    if (clean.length === 6 && /^[1-8]\d{5}$/.test(clean)) {
      setPincodeLoading(true);
      try {
        const res = await lookupPincode(clean);
        if (res.valid) {
          setFormData(prev => ({
            ...prev,
            postal_code: clean,
            city: res.city || prev.city,
            state: res.state || prev.state,
          }));
          clearFieldError('city');
          clearFieldError('state');
          setPincodeResolved(true);
        } else {
          setFormErrors(prev => ({
            ...prev,
            postal_code: res.message || 'Invalid Indian PIN code.',
          }));
        }
      } catch {
        // Soft fail
      } finally {
        setPincodeLoading(false);
      }
    }
  };

  const filtered = useMemo(() => {
    return addresses.filter(a => {
      // Global search
      if (globalSearch.trim()) {
        const q = globalSearch.toLowerCase();
        const matchesGlobal =
          a.full_name.toLowerCase().includes(q) ||
          (a.phone && a.phone.toLowerCase().includes(q)) ||
          a.city.toLowerCase().includes(q) ||
          a.country.toLowerCase().includes(q) ||
          a.address_line1.toLowerCase().includes(q);
        if (!matchesGlobal) return false;
      }

      // Per Column
      if (colFilters.name && !a.full_name.toLowerCase().includes(colFilters.name.toLowerCase())) return false;
      if (colFilters.phone && !(a.phone || '').toLowerCase().includes(colFilters.phone.toLowerCase())) return false;
      if (colFilters.address && !a.address_line1.toLowerCase().includes(colFilters.address.toLowerCase())) return false;
      if (colFilters.location) {
        const loc = `${a.city}, ${a.country}`.toLowerCase();
        if (!loc.includes(colFilters.location.toLowerCase())) return false;
      }
      if (colFilters.user && !String(a.user_id).includes(colFilters.user)) return false;

      return true;
    });
  }, [addresses, globalSearch, colFilters]);

  const sorted = useMemo(() => {
    if (!sortConfig) return filtered;
    return [...filtered].sort((a, b) => {
      let valA: any = a[sortConfig.key];
      let valB: any = b[sortConfig.key];

      if (sortConfig.key === 'city') {
        valA = `${a.city}, ${a.country}`;
        valB = `${b.city}, ${b.country}`;
      }

      if (typeof valA === 'number' && typeof valB === 'number') {
        return sortConfig.dir === 'asc' ? valA - valB : valB - valA;
      }

      const strA = String(valA || '').toLowerCase();
      const strB = String(valB || '').toLowerCase();
      return sortConfig.dir === 'asc' ? strA.localeCompare(strB) : strB.localeCompare(strA);
    });
  }, [filtered, sortConfig]);

  const handleSort = (key: SortKey) => {
    setSortConfig(current => {
      if (!current || current.key !== key) return { key, dir: 'asc' };
      if (current.dir === 'asc') return { key, dir: 'desc' };
      return null;
    });
  };

  const activeFilterCount = useMemo(() => {
    let cnt = 0;
    if (globalSearch) cnt++;
    if (colFilters.name) cnt++;
    if (colFilters.phone) cnt++;
    if (colFilters.address) cnt++;
    if (colFilters.location) cnt++;
    if (colFilters.user) cnt++;
    return cnt;
  }, [globalSearch, colFilters]);

  const clearAllFilters = () => {
    setGlobalSearch('');
    setColFilters({ name: '', phone: '', address: '', location: '', user: '' });
  };

  const renderSortIcon = (key: SortKey) => {
    if (!sortConfig || sortConfig.key !== key) return <ArrowUpDown size={12} className="text-gray-400 dark:text-slate-500 opacity-60 group-hover:opacity-100" />;
    return sortConfig.dir === 'asc' ? <ArrowUp size={12} className="text-[var(--brand-hover)] font-bold" /> : <ArrowDown size={12} className="text-[var(--brand-hover)] font-bold" />;
  };

  const validateForm = () => {
    const errors: Record<string, string> = {};

    const nameCheck = validateFullName(formData.full_name, 'Sender Full Name', true);
    if (!nameCheck.valid) errors.full_name = nameCheck.message!;

    const phoneCheck = validatePhone(formData.phone, true);
    if (!phoneCheck.valid) errors.phone = phoneCheck.message!;

    const addrCheck = validateRequiredText(formData.address_line1, 'Address Line 1', 3);
    if (!addrCheck.valid) errors.address_line1 = addrCheck.message!;

    const cityCheck = validateRequiredText(formData.city, 'City', 2);
    if (!cityCheck.valid) errors.city = cityCheck.message!;

    const stateCheck = validateRequiredText(formData.state, 'State', 2);
    if (!stateCheck.valid) errors.state = stateCheck.message!;

    const countryCheck = validateRequiredText(formData.country, 'Country', 2);
    if (!countryCheck.valid) errors.country = countryCheck.message!;

    const pinCheck = validatePostalCode(formData.postal_code, formData.country || 'India');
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
      await addressesApi.create({ ...formData, label: 'Sender' });
      setShowModal(false);
      setFormData({
        full_name: '',
        phone: '',
        address_line1: '',
        address_line2: '',
        city: '',
        state: '',
        country: 'India',
        postal_code: '',
      });
      setPincodeResolved(false);
      fetchAddresses();
    } catch (err: any) {
      setError(err.message || 'Failed to add sender');
    } finally {
      setAdding(false);
    }
  };

  const handleDeleteAddress = async (id: number, name: string) => {
    if (!confirm(`Are you sure you want to remove address for "${name}"?`)) return;
    try {
      await addressesApi.delete(id);
      fetchAddresses();
    } catch (err: any) {
      setError(err.message || 'Failed to delete address');
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        icon={Users}
        title="Sender Master"
        description="Maintain the shared directory of pickup/sender addresses that users can pick from when booking a shipment, instead of retyping them each time."
        stat={`${addresses.length} saved senders`}
        actions={
          <button
            onClick={() => { setShowModal(true); setFormErrors({}); }}
            className="btn-primary"
          >
            <Plus size={15} /> Add Sender
          </button>
        }
      />

      <div className="premium-bezel overflow-hidden">
        <div className="p-4 border-b border-gray-200 dark:border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-500" size={16} />
            <input 
              type="text" 
              placeholder="Search by name, phone, city..." 
              value={globalSearch}
              onChange={e => setGlobalSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]"
            />
          </div>
        </div>

        {/* Active Filter Chips */}
        {activeFilterCount > 0 && (
          <div className="px-5 py-2.5 bg-gray-50 dark:bg-white/5 border-b border-gray-100 dark:border-white/10 flex items-center justify-between flex-wrap gap-2 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-gray-500 dark:text-slate-400 flex items-center gap-1">
                <Filter size={12} /> Active Filters ({activeFilterCount}):
              </span>
              {globalSearch && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                  Search: "{globalSearch}"
                  <button onClick={() => setGlobalSearch('')} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {colFilters.name && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                  Name: "{colFilters.name}"
                  <button onClick={() => setColFilters(f => ({ ...f, name: '' }))} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {colFilters.phone && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                  Phone: "{colFilters.phone}"
                  <button onClick={() => setColFilters(f => ({ ...f, phone: '' }))} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {colFilters.address && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                  Address: "{colFilters.address}"
                  <button onClick={() => setColFilters(f => ({ ...f, address: '' }))} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {colFilters.location && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                  Location: "{colFilters.location}"
                  <button onClick={() => setColFilters(f => ({ ...f, location: '' }))} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {colFilters.user && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                  User ID: "{colFilters.user}"
                  <button onClick={() => setColFilters(f => ({ ...f, user: '' }))} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
            </div>
            <button onClick={clearAllFilters} className="text-[var(--brand-hover)] hover:underline font-bold text-xs">
              Clear All
            </button>
          </div>
        )}

        {error && (
          <div className="p-4 m-4 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300 rounded-lg flex items-center justify-between">
            <span className="text-sm font-medium">{error}</span>
            <button onClick={fetchAddresses} className="px-3 py-1 bg-red-600 hover:bg-red-700 text-white rounded text-xs font-bold">
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="p-8 flex justify-center text-gray-400 dark:text-slate-500"><Loader2 className="animate-spin" /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-gray-600 dark:text-slate-400">
              <thead className="text-xs font-bold text-gray-500 dark:text-slate-400 uppercase bg-gray-50 dark:bg-white/5 border-b border-gray-200 dark:border-white/10">
                <tr>
                  <th onClick={() => handleSort('full_name')} className="px-6 py-4 cursor-pointer group select-none">
                    <div className="flex items-center gap-1.5">
                      <span>Full Name</span>
                      {renderSortIcon('full_name')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('phone')} className="px-6 py-4 cursor-pointer group select-none">
                    <div className="flex items-center gap-1.5">
                      <span>Phone</span>
                      {renderSortIcon('phone')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('address_line1')} className="px-6 py-4 cursor-pointer group select-none">
                    <div className="flex items-center gap-1.5">
                      <span>Address</span>
                      {renderSortIcon('address_line1')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('city')} className="px-6 py-4 cursor-pointer group select-none">
                    <div className="flex items-center gap-1.5">
                      <span>Location</span>
                      {renderSortIcon('city')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('user_id')} className="px-6 py-4 cursor-pointer group select-none">
                    <div className="flex items-center gap-1.5">
                      <span>User ID</span>
                      {renderSortIcon('user_id')}
                    </div>
                  </th>
                  <th className="px-6 py-4 text-right">Action</th>
                </tr>
                {/* Per column search row */}
                <tr className="bg-gray-50 dark:bg-white/5 border-t border-b border-gray-200 dark:border-white/10">
                  <td className="px-4 py-1.5">
                    <input 
                      type="text" 
                      placeholder="Filter name..." 
                      value={colFilters.name}
                      onChange={e => setColFilters(f => ({ ...f, name: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-slate-300 dark:border-white/15 rounded-md text-xs font-semibold text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white dark:bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                  <td className="px-4 py-1.5">
                    <input 
                      type="text" 
                      placeholder="Filter phone..." 
                      value={colFilters.phone}
                      onChange={e => setColFilters(f => ({ ...f, phone: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-slate-300 dark:border-white/15 rounded-md text-xs font-semibold text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white dark:bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                  <td className="px-4 py-1.5">
                    <input 
                      type="text" 
                      placeholder="Filter address..." 
                      value={colFilters.address}
                      onChange={e => setColFilters(f => ({ ...f, address: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-slate-300 dark:border-white/15 rounded-md text-xs font-semibold text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white dark:bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                  <td className="px-4 py-1.5">
                    <input 
                      type="text" 
                      placeholder="Filter location..." 
                      value={colFilters.location}
                      onChange={e => setColFilters(f => ({ ...f, location: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-slate-300 dark:border-white/15 rounded-md text-xs font-semibold text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white dark:bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                  <td className="px-4 py-1.5">
                    <input 
                      type="text" 
                      placeholder="Filter user..." 
                      value={colFilters.user}
                      onChange={e => setColFilters(f => ({ ...f, user: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-slate-300 dark:border-white/15 rounded-md text-xs font-semibold text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white dark:bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                  <td className="px-4 py-1.5"></td>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-white/10">
                {sorted.map(a => (
                  <tr key={a.id} className="hover:bg-gray-50/5 dark:hover:bg-white">
                    <td className="px-6 py-4 font-bold text-gray-900 dark:text-white flex items-center gap-2">
                      <Users size={16} className="text-gray-400 dark:text-slate-500" /> {a.full_name}
                    </td>
                    <td className="px-6 py-4">{a.phone || '—'}</td>
                    <td className="px-6 py-4 truncate max-w-[200px]">{a.address_line1}</td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-1">
                        <MapPin size={14} className="text-gray-400 dark:text-slate-500" />
                        {a.city}, {a.country}
                      </div>
                    </td>
                    <td className="px-6 py-4 font-mono text-xs text-gray-500 dark:text-slate-400">#{a.user_id}</td>
                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={() => handleDeleteAddress(a.id, a.full_name)}
                        className="text-gray-400 dark:text-slate-500 hover:text-red-600 p-1 transition-colors"
                        title="Delete address"
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
                {sorted.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-gray-500 dark:text-slate-400">No sender addresses match criteria</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {!loading && sorted.length > 0 && (
          <div className="px-6 py-3 bg-gray-50 dark:bg-white/5 border-t border-gray-100 dark:border-white/10 flex justify-between items-center text-xs font-semibold text-gray-500 dark:text-slate-400">
            <span>Showing {sorted.length} of {addresses.length} saved senders</span>
          </div>
        )}
      </div>


      {showModal && (
        <PortalModal onClose={() => setShowModal(false)}>
          <div className="bg-white dark:bg-[var(--bg-card)] rounded-2xl shadow-2xl w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-5 pb-3 border-b border-gray-100 dark:border-white/10">
              <div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-white">Add New Sender</h3>
                <p className="text-xs text-gray-500 dark:text-slate-400">Add a global pickup / sender profile for fast bookings.</p>
              </div>
              <button onClick={() => setShowModal(false)} className="text-gray-400 dark:text-slate-500 hover:text-gray-600 p-1">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleAdd} noValidate className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-slate-400 mb-1">
                    Full Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    placeholder="e.g. Rahul Sharma"
                    value={formData.full_name}
                    onChange={e => {
                      setFormData(f => ({ ...f, full_name: e.target.value }));
                      clearFieldError('full_name');
                    }}
                    className={`w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-2 transition-colors ${
                      formErrors.full_name
                        ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50 dark:bg-red-500/10'
                        : 'border-gray-200 dark:border-white/10 focus:border-[var(--brand-hover)] focus:ring-[var(--brand-hover)]/20'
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
                  <label className="block text-xs font-semibold text-gray-600 dark:text-slate-400 mb-1">
                    Phone Number <span className="text-red-500">*</span>
                  </label>
                  <input
                    placeholder="+91 98765 43210"
                    value={formData.phone}
                    onChange={e => {
                      setFormData(f => ({ ...f, phone: e.target.value }));
                      clearFieldError('phone');
                    }}
                    className={`w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-2 transition-colors ${
                      formErrors.phone
                        ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50 dark:bg-red-500/10'
                        : 'border-gray-200 dark:border-white/10 focus:border-[var(--brand-hover)] focus:ring-[var(--brand-hover)]/20'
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
                <label className="block text-xs font-semibold text-gray-600 dark:text-slate-400 mb-1">
                  Address Line 1 <span className="text-red-500">*</span>
                </label>
                <input
                  placeholder="Street address, building, floor, room"
                  value={formData.address_line1}
                  onChange={e => {
                    setFormData(f => ({ ...f, address_line1: e.target.value }));
                    clearFieldError('address_line1');
                  }}
                  className={`w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-2 transition-colors ${
                    formErrors.address_line1
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50 dark:bg-red-500/10'
                      : 'border-gray-200 dark:border-white/10 focus:border-[var(--brand-hover)] focus:ring-[var(--brand-hover)]/20'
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
                  <label className="block text-xs font-semibold text-gray-600 dark:text-slate-400 mb-1">
                    Country
                  </label>
                  <input
                    value="India"
                    disabled
                    title="UniEx pickup is always from India — this is fixed."
                    className="w-full px-3 py-2 border border-gray-200 dark:border-white/10 rounded-xl text-sm bg-gray-50 dark:bg-white/5 text-gray-500 dark:text-slate-400 cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-slate-400 mb-1">
                    Postal / PIN Code <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      placeholder="e.g. 600001"
                      value={formData.postal_code}
                      onChange={e => handlePincodeChange(e.target.value)}
                      className={`w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-2 transition-colors ${
                        formErrors.postal_code
                          ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50 dark:bg-red-500/10'
                          : 'border-gray-200 dark:border-white/10 focus:border-[var(--brand-hover)] focus:ring-[var(--brand-hover)]/20'
                      }`}
                    />
                    {pincodeLoading && (
                      <Loader2 size={14} className="animate-spin text-[var(--brand-hover)] absolute right-3 top-3" />
                    )}
                    {pincodeResolved && (
                      <CheckCircle2 size={14} className="text-green-600 absolute right-3 top-3" />
                    )}
                  </div>
                  {formErrors.postal_code ? (
                    <p className="text-red-500 text-xs mt-1 flex items-center gap-1 font-medium">
                      <AlertCircle size={12} className="shrink-0" />
                      <span>{formErrors.postal_code}</span>
                    </p>
                  ) : pincodeResolved ? (
                    <p className="text-green-600 text-[11px] mt-1 font-medium flex items-center gap-1">
                      <CheckCircle2 size={11} /> City & State auto-resolved
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-slate-400 mb-1">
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
                        ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50 dark:bg-red-500/10'
                        : 'border-gray-200 dark:border-white/10 focus:border-[var(--brand-hover)] focus:ring-[var(--brand-hover)]/20'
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
                  <label className="block text-xs font-semibold text-gray-600 dark:text-slate-400 mb-1">
                    State <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={formData.state}
                    onChange={e => {
                      setFormData(f => ({ ...f, state: e.target.value }));
                      clearFieldError('state');
                    }}
                    className={`w-full px-3 py-2 border rounded-xl text-sm focus:outline-none focus:ring-2 transition-colors bg-white dark:bg-[var(--bg-card)] ${
                      formErrors.state
                        ? 'border-red-400 focus:border-red-500 focus:ring-red-400/20 bg-red-50 dark:bg-red-500/10'
                        : 'border-gray-200 dark:border-white/10 focus:border-[var(--brand-hover)] focus:ring-[var(--brand-hover)]/20'
                    }`}
                  >
                    <option value="">Select State</option>
                    {INDIAN_STATES.map(s => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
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
                  className="flex-1 border border-gray-200 dark:border-white/10 text-gray-600 dark:text-slate-400 hover:bg-gray-50/5 dark:hover:bg-white py-2.5 rounded-xl text-sm font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adding}
                  className="flex-1 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary)] disabled:opacity-50 text-white font-bold py-2.5 rounded-xl text-sm transition-colors flex items-center justify-center gap-2"
                >
                  {adding ? <Loader2 size={16} className="animate-spin" /> : null}
                  <span>{adding ? 'Saving...' : 'Save Sender'}</span>
                </button>
              </div>
            </form>
          </div>
        </PortalModal>
      )}
    </div>
  );
}

