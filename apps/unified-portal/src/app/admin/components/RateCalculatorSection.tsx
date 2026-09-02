'use client';

import React, { useState } from 'react';
import { pricingApi, CourierOption } from '@/lib/api';
import { Loader2, Calculator, Search } from 'lucide-react';

export default function RateCalculatorSection() {
  const [formData, setFormData] = useState({
    destination_country: 'United Kingdom',
    actual_weight: '1',
    category: 'documents',
  });
  const [options, setOptions] = useState<CourierOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleCalculate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setOptions([]);
    try {
      const res = await pricingApi.calculate({
        destination_country: formData.destination_country,
        actual_weight: Number(formData.actual_weight),
        category: formData.category
      });
      setOptions(res.options);
      if (res.options.length === 0) {
        setError('No rates available for this route.');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to calculate rates');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Rate Calculator</h2>
          <p className="text-sm text-gray-500 mt-1">Check current pricing for all supported couriers</p>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <form onSubmit={handleCalculate} className="p-6 bg-gray-50 border-b border-gray-200">
          <div className="grid grid-cols-4 gap-4 items-end">
            <div>
              <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">Destination</label>
              <input 
                type="text" 
                required 
                value={formData.destination_country} 
                onChange={e => setFormData({...formData, destination_country: e.target.value})} 
                className="w-full px-4 py-2 border rounded-lg" 
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">Weight (kg)</label>
              <input 
                type="number" 
                step="0.1"
                required 
                value={formData.actual_weight} 
                onChange={e => setFormData({...formData, actual_weight: e.target.value})} 
                className="w-full px-4 py-2 border rounded-lg" 
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">Category</label>
              <select 
                value={formData.category} 
                onChange={e => setFormData({...formData, category: e.target.value})} 
                className="w-full px-4 py-2 border rounded-lg"
              >
                <option value="documents">Documents</option>
                <option value="parcel">Parcel / Box</option>
              </select>
            </div>
            <button 
              type="submit" 
              disabled={loading} 
              className="px-6 py-2 h-[42px] bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg transition-colors flex items-center justify-center gap-2"
            >
              {loading ? <Loader2 size={18} className="animate-spin" /> : <Calculator size={18} />}
              Calculate
            </button>
          </div>
        </form>

        <div className="p-6">
          {error && <div className="text-red-500 font-bold mb-4">{error}</div>}
          
          {options.length > 0 && (
            <div className="space-y-4">
              <h3 className="font-bold text-gray-700 mb-2">Available Couriers</h3>
              {options.map((opt, i) => (
                <div key={i} className="p-4 border rounded-xl flex items-center justify-between hover:bg-gray-50 transition-colors">
                  <div>
                    <div className="font-bold text-lg text-gray-900">{opt.courier_name}</div>
                    <div className="text-sm text-gray-500">Service: {opt.service_name} • Est. Delivery: {opt.estimated_days}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-2xl text-blue-600">₹{opt.total.toFixed(0)}</div>
                    <div className="text-xs text-gray-400">Chargeable: {opt.chargeable_weight}kg • Base: ₹{opt.base_rate}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
          
          {!loading && options.length === 0 && !error && (
            <div className="text-center py-12 text-gray-400">
              <Search size={48} className="mx-auto mb-4 opacity-50" />
              <p>Enter destination and weight to calculate rates</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
