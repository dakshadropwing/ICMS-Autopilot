'use client';

import React, { useState, useEffect } from 'react';
import { adminApi, addressesApi, SavedAddress } from '@/lib/api';
import { Search, Loader2, MapPin, UserCheck, Plus, X } from 'lucide-react';

export default function ReceiverMasterSection() {
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [adding, setAdding] = useState(false);
  const [formData, setFormData] = useState({
    full_name: '', phone: '', address_line1: '', address_line2: '',
    city: '', state: '', country: '', postal_code: ''
  });

  const [error, setError] = useState<string | null>(null);

  const fetchAddresses = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await adminApi.getAddresses();
      setAddresses(data || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to connect to server. Please check your network connection or try again.');
      setAddresses([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await adminApi.getAddresses();
        if (isMounted) {
          setAddresses(data || []);
        }
      } catch (err: any) {
        if (isMounted) {
          setError(err?.message || 'Unable to connect to server. Please check your network connection or try again.');
          setAddresses([]);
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
  }, []);

  const filtered = addresses.filter(a => 
    a.full_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (a.phone && a.phone.toLowerCase().includes(searchTerm.toLowerCase())) ||
    a.country.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdding(true);
    try {
      await addressesApi.create({ ...formData, label: 'Receiver' });
      setShowModal(false);
      setFormData({ full_name: '', phone: '', address_line1: '', address_line2: '', city: '', state: '', country: '', postal_code: '' });
      fetchAddresses();
    } catch (err: any) {
      alert(err.message || 'Failed to add receiver');
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Receiver Master</h2>
          <p className="text-sm text-gray-500 mt-1">Manage global receiver addresses across all users</p>
        </div>
        <button onClick={() => setShowModal(true)} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold flex items-center gap-2">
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
            <span className="text-sm">{error}</span>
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
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg p-6">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-gray-900">Add New Receiver</h3>
              <button onClick={() => setShowModal(false)} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
            </div>
            <form onSubmit={handleAdd} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <input required placeholder="Full Name" value={formData.full_name} onChange={e => setFormData({...formData, full_name: e.target.value})} className="px-4 py-2 border rounded-lg" />
                <input required placeholder="Phone" value={formData.phone} onChange={e => setFormData({...formData, phone: e.target.value})} className="px-4 py-2 border rounded-lg" />
              </div>
              <input required placeholder="Address Line 1" value={formData.address_line1} onChange={e => setFormData({...formData, address_line1: e.target.value})} className="w-full px-4 py-2 border rounded-lg" />
              <div className="grid grid-cols-2 gap-4">
                <input required placeholder="City" value={formData.city} onChange={e => setFormData({...formData, city: e.target.value})} className="px-4 py-2 border rounded-lg" />
                <input required placeholder="State" value={formData.state} onChange={e => setFormData({...formData, state: e.target.value})} className="px-4 py-2 border rounded-lg" />
                <input required placeholder="Country" value={formData.country} onChange={e => setFormData({...formData, country: e.target.value})} className="px-4 py-2 border rounded-lg" />
                <input required placeholder="Postal Code" value={formData.postal_code} onChange={e => setFormData({...formData, postal_code: e.target.value})} className="px-4 py-2 border rounded-lg" />
              </div>
              <button type="submit" disabled={adding} className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg mt-4 disabled:opacity-50">
                {adding ? 'Saving...' : 'Save Receiver'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
