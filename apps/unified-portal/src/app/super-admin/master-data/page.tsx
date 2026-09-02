'use client';

import { useEffect, useState, useCallback } from 'react';
import { superadminApi, MasterDataItem } from '@/lib/api';
import { Database, Plus, RefreshCw, X } from 'lucide-react';

export default function MasterDataPage() {
  const [data, setData] = useState<MasterDataItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [form, setForm] = useState({
    category: 'destination_country',
    code: '',
    name: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await superadminApi.listMasterData(categoryFilter || undefined);
      setData(res || []);
    } catch (e) {
      setData([]);
    } finally {
      setLoading(false);
    }
  }, [categoryFilter]);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      setLoading(true);
      try {
        const res = await superadminApi.listMasterData(categoryFilter || undefined);
        if (isMounted) {
          setData(res || []);
        }
      } catch (e) {
        if (isMounted) {
          setData([]);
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
  }, [categoryFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await superadminApi.createMasterData(form);
      setShowAddModal(false);
      setForm({ category: 'destination_country', code: '', name: '' });
      loadData();
    } catch (err: any) {
      alert(err.message || 'Failed to add master data');
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto text-gray-200">
      <div className="bg-[#0E131B] p-6 rounded-3xl border border-gray-800/80 shadow-xl flex justify-between items-center">
        <div>
          <h2 className="text-xl font-bold text-white">Global Master Data</h2>
          <p className="text-xs text-gray-400 mt-0.5">Platform-wide standard lookup dictionaries for destinations, currencies and categories.</p>
        </div>
        <div className="flex gap-3">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 bg-[#121824] border border-gray-800 rounded-xl text-xs text-gray-300 focus:outline-none"
          >
            <option value="">All Categories</option>
            <option value="destination_country">Destination Countries</option>
            <option value="currency">Currencies</option>
            <option value="shipment_category">Shipment Categories</option>
          </select>
          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center space-x-2 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-[#090C10] rounded-xl font-black text-xs shadow-md transition-all"
          >
            <Plus size={16} />
            <span>Add Entry</span>
          </button>
        </div>
      </div>

      <div className="bg-[#0E131B] rounded-3xl border border-gray-800/80 shadow-xl overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#121824] text-gray-400 uppercase text-[10px] font-black tracking-wider border-b border-gray-800">
            <tr>
              <th className="px-6 py-4">Category</th>
              <th className="px-6 py-4">Code</th>
              <th className="px-6 py-4">Standard Name</th>
              <th className="px-6 py-4 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800/60 text-gray-300">
            {loading ? (
              <tr>
                <td colSpan={4} className="px-6 py-12 text-center text-gray-500">
                  <RefreshCw className="animate-spin mx-auto text-amber-400 mb-2" size={20} />
                  <span>Loading standard master entries...</span>
                </td>
              </tr>
            ) : data.length > 0 ? (
              data.map((item) => (
                <tr key={item.id} className="hover:bg-gray-800/30">
                  <td className="px-6 py-4 font-mono text-amber-400 uppercase text-[11px] font-bold">{item.category}</td>
                  <td className="px-6 py-4 font-mono font-bold text-white">{item.code}</td>
                  <td className="px-6 py-4 font-bold text-gray-200">{item.name}</td>
                  <td className="px-6 py-4 text-right">
                    <span className="px-2 py-0.5 bg-emerald-500/10 text-emerald-400 rounded text-[10px] font-black uppercase">
                      Active
                    </span>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={4} className="px-6 py-12 text-center text-gray-500">
                  No records in this master category.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
          <div className="bg-[#0E131B] border border-gray-800 rounded-3xl max-w-md w-full p-8 shadow-2xl space-y-6">
            <div className="flex justify-between items-center pb-3 border-b border-gray-800">
              <h3 className="text-xl font-bold text-white">Add Master Data Entry</h3>
              <button onClick={() => setShowAddModal(false)} className="text-gray-400 hover:text-white">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-400 mb-1">Category</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="w-full px-4 py-2 bg-[#121824] border border-gray-800 rounded-xl text-sm text-white focus:outline-none focus:border-amber-500"
                >
                  <option value="destination_country">Destination Country</option>
                  <option value="currency">Currency</option>
                  <option value="shipment_category">Shipment Category</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-400 mb-1">Code *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. US, AED, DOC"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                  className="w-full px-4 py-2 bg-[#121824] border border-gray-800 rounded-xl text-sm text-white font-mono focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-400 mb-1">Standard Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. United States"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-4 py-2 bg-[#121824] border border-gray-800 rounded-xl text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex space-x-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="flex-1 py-2.5 border border-gray-800 text-gray-400 rounded-xl text-sm font-semibold hover:bg-gray-800/40"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-400 text-[#090C10] rounded-xl text-sm font-black shadow-md"
                >
                  Save Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
