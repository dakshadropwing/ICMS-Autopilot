'use client';

import { useState, useEffect } from 'react';
import { superadminApi } from '@uniex/api-client';
import { RefreshCw, Save, Globe, AlertCircle, Trash2, Plus } from 'lucide-react';

export function TenantDomainManager({ tenantId }: { tenantId: number }) {
  const [domains, setDomains] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [newDomain, setNewDomain] = useState('');

  useEffect(() => {
    loadDomains();
  }, [tenantId]);

  const loadDomains = async () => {
    setLoading(true);
    try {
      const data = await superadminApi.getDomains(tenantId);
      setDomains(data);
    } catch (err: any) {
      setError(err.message || 'Failed to load domains');
    } finally {
      setLoading(false);
    }
  };

  const handleAddDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDomain.trim()) return;
    
    setSaving(true);
    setError('');
    try {
      await superadminApi.addDomain(tenantId, { domain: newDomain.trim() });
      setNewDomain('');
      loadDomains();
    } catch (err: any) {
      setError(err.message || 'Failed to add domain');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDomain = async (domainId: number) => {
    if (!confirm('Are you sure you want to remove this domain?')) return;
    setSaving(true);
    setError('');
    try {
      await superadminApi.deleteDomain(tenantId, domainId);
      loadDomains();
    } catch (err: any) {
      setError(err.message || 'Failed to delete domain');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="p-6 rounded-lg border border-gray-800 bg-gray-800/30 animate-pulse h-32" />;
  }

  return (
    <div className="p-6 rounded-lg border border-gray-800 bg-gray-800/30 space-y-4">
      <h2 className="font-bold text-white text-sm uppercase tracking-wider flex items-center gap-2">
        <Globe className="w-4 h-4 text-amber-500" /> Domains
      </h2>
      
      {error && (
        <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-lg flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-400 mt-0.5" />
          <p className="text-xs text-rose-200">{error}</p>
        </div>
      )}

      <div className="space-y-2">
        {domains.length === 0 ? (
          <p className="text-sm text-gray-400 italic">No domains configured</p>
        ) : (
          domains.map(d => (
            <div key={d.id} className="flex items-center justify-between p-3 bg-gray-900 rounded-lg border border-gray-700">
              <div>
                <p className="text-sm text-white font-mono">{d.domain}</p>
                {d.is_primary && <span className="text-[10px] uppercase font-bold text-amber-500 bg-amber-500/10 px-2 py-0.5 rounded mt-1 inline-block">Primary</span>}
              </div>
              <button 
                onClick={() => handleDeleteDomain(d.id)}
                disabled={saving}
                className="p-1.5 text-gray-500 hover:text-rose-400 hover:bg-rose-500/10 rounded transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))
        )}
      </div>

      <form onSubmit={handleAddDomain} className="flex gap-2 pt-2">
        <input 
          type="text" 
          value={newDomain}
          onChange={e => setNewDomain(e.target.value)}
          placeholder="tenant.com"
          className="flex-1 bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:ring-1 focus:ring-amber-500 outline-none"
        />
        <button 
          type="submit"
          disabled={saving || !newDomain.trim()}
          className="px-4 py-2 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 rounded-lg border border-amber-500/30 text-sm font-bold flex items-center gap-2 transition-colors disabled:opacity-50"
        >
          {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          Add
        </button>
      </form>
    </div>
  );
}
