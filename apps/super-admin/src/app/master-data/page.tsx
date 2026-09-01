'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import { superadminApi, type MasterDataItem } from '@uniex/api-client';
import {
  Database, RefreshCw, AlertCircle, Plus, Trash2
} from 'lucide-react';

export default function MasterDataPage() {
  const { user, loading, isLoggedIn } = useAuth();
  const router = useRouter();
  const [items, setItems] = useState<MasterDataItem[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState('countries');

  const categories = ['countries', 'states', 'service_types', 'shipment_categories'];

  useEffect(() => {
    if (loading) return;
    if (!isLoggedIn || user?.role !== 'superadmin') {
      router.replace('/login');
      return;
    }

    loadMasterData();
  }, [loading, isLoggedIn, user, router, selectedCategory]);

  const loadMasterData = async () => {
    setDataLoading(true);
    try {
      const data = await superadminApi.listMasterData(selectedCategory);
      setItems(data);
    } catch (err) {
      console.error('Failed to load master data:', err);
    } finally {
      setDataLoading(false);
    }
  };

  if (loading || !isLoggedIn || user?.role !== 'superadmin') {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <RefreshCw className="animate-spin text-amber-400" size={32} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white flex items-center gap-2">
            <Database className="w-7 h-7 text-amber-400" />
            Master Data
          </h1>
          <p className="text-gray-400 text-xs mt-1">Manage system-wide lookup data</p>
        </div>
        <button className="px-4 py-2.5 rounded-lg bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-[#0E131B] font-bold text-sm flex items-center gap-2 transition-all">
          <Plus className="w-4 h-4" />
          Add Item
        </button>
      </div>

      {/* Category Tabs */}
      <div className="flex gap-2 flex-wrap">
        {categories.map((category) => (
          <button
            key={category}
            onClick={() => setSelectedCategory(category)}
            className={`px-4 py-2.5 rounded-lg text-sm font-bold transition-all ${
              selectedCategory === category
                ? 'bg-amber-500 text-[#0E131B]'
                : 'bg-gray-800/30 text-gray-400 hover:text-white border border-gray-700'
            }`}
          >
            {category.replace(/_/g, ' ')}
          </button>
        ))}
      </div>

      {/* Items Table */}
      {dataLoading ? (
        <div className="space-y-3">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-12 bg-gray-800/30 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="text-center py-12 p-6 rounded-lg border border-gray-800 bg-gray-800/30">
          <Database className="w-12 h-12 text-gray-600 mx-auto mb-3" />
          <p className="text-gray-400 mb-4">No items in {selectedCategory}</p>
          <button className="px-4 py-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-lg text-sm font-bold">
            <Plus className="w-4 h-4 inline mr-2" />
            Add First Item
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-800">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-800 bg-gray-800/30">
                <th className="px-6 py-3 text-left font-bold text-white">Code</th>
                <th className="px-6 py-3 text-left font-bold text-white">Name</th>
                <th className="px-6 py-3 text-left font-bold text-white">Status</th>
                <th className="px-6 py-3 text-right font-bold text-white">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr
                  key={item.id}
                  className="border-b border-gray-800 hover:bg-gray-800/20 transition-colors"
                >
                  <td className="px-6 py-3 text-white font-mono text-xs">{item.code}</td>
                  <td className="px-6 py-3 text-white">{item.name}</td>
                  <td className="px-6 py-3">
                    <span
                      className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        item.is_active
                          ? 'bg-emerald-500/10 text-emerald-300'
                          : 'bg-gray-500/10 text-gray-300'
                      }`}
                    >
                      {item.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-6 py-3 text-right">
                    <button className="p-2 text-gray-400 hover:text-rose-400 hover:bg-gray-800/30 rounded-lg transition-colors">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Info */}
      <div className="p-4 bg-blue-500/10 border border-blue-500/30 rounded-lg flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-blue-400 mt-0.5 flex-shrink-0" />
        <p className="text-sm text-blue-200">
          Master data includes countries, states, service types, and shipment categories. These are used system-wide for dropdowns and validations.
        </p>
      </div>
    </div>
  );
}
