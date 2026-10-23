'use client';

import React, { useState, useEffect, useRef } from 'react';
import { adminApi } from '@/lib/api';
import { Package, Plus, Edit2, Trash2, CheckCircle2, AlertCircle, Search, X } from 'lucide-react';
import PageIntro from './PageIntro';
import PortalModal from './PortalModal';

export default function PackageCategoriesSection() {
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const requestSeq = useRef(0);
  const [showModal, setShowModal] = useState(false);
  const [editingCat, setEditingCat] = useState<any>(null);
  
  const [formData, setFormData] = useState({
    code: '',
    label: '',
    description: '',
    is_med: false,
    is_elec: false,
    is_active: true
  });

  const fetchCategories = async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await adminApi.getPackageCategories(false);
      if (seq !== requestSeq.current) return;
      setCategories(Array.isArray(data) ? data : []);
    } catch (err: any) {
      if (seq !== requestSeq.current) return;
      console.error(err);
      setLoadError(err?.message || 'Failed to load package categories.');
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  const handleOpenModal = (cat: any = null) => {
    if (cat) {
      setEditingCat(cat);
      setFormData({
        code: cat.code,
        label: cat.label,
        description: cat.description || '',
        is_med: cat.is_med,
        is_elec: cat.is_elec,
        is_active: cat.is_active
      });
    } else {
      setEditingCat(null);
      setFormData({
        code: '',
        label: '',
        description: '',
        is_med: false,
        is_elec: false,
        is_active: true
      });
    }
    setShowModal(true);
  };

  const handleSave = async () => {
    try {
      if (editingCat) {
        await adminApi.updatePackageCategory(editingCat.id, formData);
      } else {
        await adminApi.createPackageCategory(formData);
      }
      setShowModal(false);
      fetchCategories();
    } catch (err) {
      alert("Failed to save category");
    }
  };

  return (
    <div className="crm-smooth flex flex-col gap-5">
      <PageIntro
        icon={Package}
        title="Package Categories"
        description="Manage the list of package categories available to customers and staff during booking."
        actions={
          <button onClick={() => handleOpenModal()} className="btn-primary py-2 px-4 text-sm flex items-center gap-2">
            <Plus size={16} /> Add Category
          </button>
        }
      />
      
      <div className="table-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Code / Label</th>
                <th>Description</th>
                <th>Flags</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-gray-400 dark:text-slate-500">Loading categories...</td>
                </tr>
              ) : loadError ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center">
                    <p className="text-sm font-semibold text-rose-600 flex items-center justify-center gap-1.5"><AlertCircle size={14} /> {loadError}</p>
                    <button type="button" onClick={fetchCategories} className="btn-primary mt-3 py-1.5 px-3 text-xs">Retry</button>
                  </td>
                </tr>
              ) : categories.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-gray-400 dark:text-slate-500">No categories found. Add one above.</td>
                </tr>
              ) : categories.map((cat) => (
                <tr key={cat.id}>
                  <td className="px-6 py-4">
                    <div className="font-semibold text-gray-900 dark:text-white">{cat.label}</div>
                    <div className="text-xs text-gray-500 dark:text-slate-400 font-mono mt-0.5">{cat.code}</div>
                  </td>
                  <td className="px-6 py-4 text-gray-600 dark:text-slate-400">{cat.description}</td>
                  <td className="px-6 py-4">
                    <div className="flex flex-wrap gap-2">
                      {cat.is_med && <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 dark:bg-rose-500/15 text-rose-700">MEDICINE</span>}
                      {cat.is_elec && <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 dark:bg-amber-500/15 text-amber-700">ELECTRONICS</span>}
                      {!cat.is_med && !cat.is_elec && <span className="text-gray-400 dark:text-slate-500 text-xs">Standard</span>}
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    {cat.is_active ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 dark:bg-emerald-500/15 px-2 py-1 rounded-full border border-emerald-200/60">
                        <CheckCircle2 size={12} /> Active
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-gray-500 dark:text-slate-400 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 px-2 py-1 rounded-full border border-gray-200 dark:border-white/10">
                        <AlertCircle size={12} /> Inactive
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4 text-right">
                    <button onClick={() => handleOpenModal(cat)} className="text-gray-400 dark:text-slate-500 hover:text-[var(--brand-primary)] p-1.5 rounded-md hover:bg-blue-50 dark:bg-blue-500/15 transition-colors">
                      <Edit2 size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <PortalModal title={editingCat ? "Edit Category" : "Add Category"} onClose={() => setShowModal(false)}>
          <div className="space-y-4 text-sm">
            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-slate-300 mb-1">Code (Backend ID) <span className="text-red-500">*</span></label>
              <input type="text" value={formData.code} onChange={e => setFormData({...formData, code: e.target.value})} className="input w-full" placeholder="e.g. Apparel & Textiles" />
              <p className="text-[10px] text-gray-500 dark:text-slate-400 mt-1">Changing the code may affect existing shipments that used the old code.</p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-slate-300 mb-1">Display Label <span className="text-red-500">*</span></label>
              <input type="text" value={formData.label} onChange={e => setFormData({...formData, label: e.target.value})} className="input w-full" placeholder="e.g. Apparel & Garments" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-slate-300 mb-1">Description</label>
              <input type="text" value={formData.description} onChange={e => setFormData({...formData, description: e.target.value})} className="input w-full" placeholder="e.g. Fabrics, clothing, fashion wear" />
            </div>
            <div className="flex items-center gap-6 pt-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={formData.is_med} onChange={e => setFormData({...formData, is_med: e.target.checked})} className="rounded border-gray-300 dark:border-white/15 text-[var(--brand-primary)] focus:ring-[var(--brand-primary)]" />
                <span className="font-medium text-gray-700 dark:text-slate-300">Is Medicine?</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={formData.is_elec} onChange={e => setFormData({...formData, is_elec: e.target.checked})} className="rounded border-gray-300 dark:border-white/15 text-[var(--brand-primary)] focus:ring-[var(--brand-primary)]" />
                <span className="font-medium text-gray-700 dark:text-slate-300">Is Electronics? (Surcharge)</span>
              </label>
            </div>
            <div className="pt-2 border-t border-gray-100 dark:border-white/10">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={formData.is_active} onChange={e => setFormData({...formData, is_active: e.target.checked})} className="rounded border-gray-300 dark:border-white/15 text-[var(--brand-primary)] focus:ring-[var(--brand-primary)]" />
                <span className="font-medium text-gray-700 dark:text-slate-300">Active (Visible in dropdowns)</span>
              </label>
            </div>
          </div>
          <div className="mt-6 flex justify-end gap-3">
            <button onClick={() => setShowModal(false)} className="px-4 py-2 text-sm font-semibold text-gray-600 dark:text-slate-400 hover:text-gray-900">Cancel</button>
            <button onClick={handleSave} className="btn-primary py-2 px-6 text-sm">Save Category</button>
          </div>
        </PortalModal>
      )}
    </div>
  );
}
