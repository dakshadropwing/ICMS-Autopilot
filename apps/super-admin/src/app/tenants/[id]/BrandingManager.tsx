'use client';

import { useState, useEffect } from 'react';
import { superadminApi } from '@uniex/api-client';
import { RefreshCw, Save, Palette, AlertCircle } from 'lucide-react';

export function TenantBrandingManager({ tenantId }: { tenantId: number }) {
  const [branding, setBranding] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [formData, setFormData] = useState({
    logo_url: '',
    favicon_url: '',
    primary_color: '#000000',
    secondary_color: '#ffffff',
    contact_email: '',
    contact_phone: '',
    support_url: '',
  });

  useEffect(() => {
    loadBranding();
  }, [tenantId]);

  const loadBranding = async () => {
    setLoading(true);
    try {
      const data = await superadminApi.getBranding(tenantId);
      setBranding(data);
      if (data) {
        setFormData({
          logo_url: data.logo_url || '',
          favicon_url: data.favicon_url || '',
          primary_color: data.primary_color || '#000000',
          secondary_color: data.secondary_color || '#ffffff',
          contact_email: data.contact_email || '',
          contact_phone: data.contact_phone || '',
          support_url: data.support_url || '',
        });
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load branding');
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSave = async () => {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await superadminApi.updateBranding(tenantId, formData);
      setSuccess('Branding updated successfully');
      loadBranding();
    } catch (err: any) {
      setError(err.message || 'Failed to update branding');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="p-6 rounded-lg border border-gray-800 bg-gray-800/30 animate-pulse h-64" />;
  }

  return (
    <div className="p-6 rounded-lg border border-gray-800 bg-gray-800/30 space-y-4">
      <h2 className="font-bold text-white text-sm uppercase tracking-wider flex items-center gap-2">
        <Palette className="w-4 h-4 text-emerald-500" /> Branding & Appearance
      </h2>
      
      {error && (
        <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-lg flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-400 mt-0.5" />
          <p className="text-xs text-rose-200">{error}</p>
        </div>
      )}
      {success && (
        <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-lg">
          <p className="text-xs text-emerald-200">{success}</p>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs text-gray-400 mb-1">Primary Color</label>
          <div className="flex gap-2">
            <input 
              type="color" 
              name="primary_color"
              value={formData.primary_color}
              onChange={handleChange}
              className="w-10 h-10 rounded cursor-pointer bg-gray-900 border border-gray-700"
            />
            <input 
              type="text" 
              name="primary_color"
              value={formData.primary_color}
              onChange={handleChange}
              className="flex-1 bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:ring-1 focus:ring-emerald-500 outline-none uppercase font-mono"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs text-gray-400 mb-1">Secondary Color</label>
          <div className="flex gap-2">
            <input 
              type="color" 
              name="secondary_color"
              value={formData.secondary_color}
              onChange={handleChange}
              className="w-10 h-10 rounded cursor-pointer bg-gray-900 border border-gray-700"
            />
            <input 
              type="text" 
              name="secondary_color"
              value={formData.secondary_color}
              onChange={handleChange}
              className="flex-1 bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:ring-1 focus:ring-emerald-500 outline-none uppercase font-mono"
            />
          </div>
        </div>
        <div className="md:col-span-2">
          <label className="block text-xs text-gray-400 mb-1">Logo URL</label>
          <input 
            type="url" 
            name="logo_url"
            value={formData.logo_url}
            onChange={handleChange}
            placeholder="https://example.com/logo.png"
            className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:ring-1 focus:ring-emerald-500 outline-none"
          />
        </div>
        <div className="md:col-span-2">
          <label className="block text-xs text-gray-400 mb-1">Favicon URL</label>
          <input 
            type="url" 
            name="favicon_url"
            value={formData.favicon_url}
            onChange={handleChange}
            placeholder="https://example.com/favicon.ico"
            className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:ring-1 focus:ring-emerald-500 outline-none"
          />
        </div>
        <div>
          <label className="block text-xs text-gray-400 mb-1">Support Email</label>
          <input 
            type="email" 
            name="contact_email"
            value={formData.contact_email}
            onChange={handleChange}
            placeholder="support@company.com"
            className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:ring-1 focus:ring-emerald-500 outline-none"
          />
        </div>
        <div>
          <label className="block text-xs text-gray-400 mb-1">Support Phone</label>
          <input 
            type="text" 
            name="contact_phone"
            value={formData.contact_phone}
            onChange={handleChange}
            placeholder="+1 234 567 8900"
            className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:ring-1 focus:ring-emerald-500 outline-none"
          />
        </div>
      </div>

      <div className="pt-4 border-t border-gray-700 flex justify-end">
        <button 
          onClick={handleSave}
          disabled={saving}
          className="px-4 py-2 bg-emerald-500 text-gray-900 hover:bg-emerald-400 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors disabled:opacity-50"
        >
          {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Save Branding
        </button>
      </div>
    </div>
  );
}
