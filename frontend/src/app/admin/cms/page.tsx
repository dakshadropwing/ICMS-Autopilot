'use client';

import { useState, useEffect } from 'react';
import { LayoutDashboard, Save, Plus, Trash2, Edit } from 'lucide-react';
import { apiFetch } from '@/lib/apiFetch';

export default function CmsAdminPage() {
  const [banners, setBanners] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<any[]>('/api/cms/banners');
      setBanners(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-gray-900">CMS & Homepage Management</h2>
          <p className="text-xs text-gray-500 mt-1">Manage public facing homepage content and banners.</p>
        </div>
        <button className="bg-[#2C6E35] text-white px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 hover:bg-[#1A4A22]">
          <Plus size={16} /> Add Banner
        </button>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
        <h3 className="text-sm font-bold mb-4">Homepage Banners</h3>
        {loading ? (
          <div className="text-sm text-gray-500">Loading banners...</div>
        ) : (
          <div className="space-y-4">
            {banners.length === 0 ? (
              <div className="text-sm text-gray-500 text-center py-6">No banners configured yet.</div>
            ) : (
              banners.map(banner => (
                <div key={banner.id} className="border border-gray-100 p-4 rounded-xl flex items-center justify-between">
                  <div>
                    <div className="font-bold text-sm">{banner.title}</div>
                    <div className="text-xs text-gray-500 mt-1">{banner.subtitle}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button className="p-2 text-gray-500 hover:text-[#2C6E35] bg-gray-50 rounded-lg"><Edit size={14} /></button>
                    <button className="p-2 text-gray-500 hover:text-red-500 bg-gray-50 rounded-lg"><Trash2 size={14} /></button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
