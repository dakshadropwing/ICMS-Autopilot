'use client';

import { useEffect, useState, useCallback } from 'react';
import { superadminApi, MasterDataItem } from '@/lib/api';
import { Database, Plus, X, Loader2, Trash2, ShieldAlert } from 'lucide-react';
import { PageHeader, EmptyState, SkeletonTable } from '@/components/ui';

export default function MasterDataPage() {
  const [data, setData] = useState<MasterDataItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [form, setForm] = useState({ category: 'destination_country', code: '', name: '' });
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const loadData = useCallback(async (isMounted = true) => {
    setLoading(true);
    try {
      const res = await superadminApi.listMasterData(categoryFilter || undefined);
      if (isMounted) setData(res || []);
    } catch {
      if (isMounted) setData([]);
    } finally {
      if (isMounted) setLoading(false);
    }
  }, [categoryFilter]);

  useEffect(() => {
    let isMounted = true;
    loadData(isMounted);
    return () => { isMounted = false; };
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await superadminApi.createMasterData(form);
      setShowAddModal(false);
      setForm({ category: 'destination_country', code: '', name: '' });
      await loadData(true);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to add master data');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: number, name: string) => {
    if (!window.confirm(`Are you sure you want to deactivate master data entry "${name}"?`)) {
      return;
    }
    setDeletingId(id);
    try {
      await superadminApi.deleteMasterData(id);
      setData(prev => prev.filter(item => item.id !== id));
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to deactivate master data entry');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Master Data"
        subtitle="Platform-wide standard lookup dictionaries for destinations, currencies and categories"
        actions={
          <>
            <select className="input" style={{ width: 'auto' }} value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
              <option value="">All Categories</option>
              <option value="destination_country">Destination Countries</option>
              <option value="currency">Currencies</option>
              <option value="shipment_category">Shipment Categories</option>
            </select>
            <button onClick={() => setShowAddModal(true)} className="btn btn-primary">
              <Plus size={14} />Add Entry
            </button>
          </>
        }
      />

      {loading ? <SkeletonTable rows={6} /> : (
        <div className="panel overflow-hidden">
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Code</th>
                  <th>Standard Name</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.length === 0 ? (
                  <tr><td colSpan={5}>
                    <EmptyState icon={Database} title="No master data entries" description="Add the first entry to get started." />
                  </td></tr>
                ) : data.map(item => (
                  <tr key={item.id}>
                    <td style={{ fontFamily: 'monospace', fontWeight: 600, textTransform: 'uppercase' }}>{item.category}</td>
                    <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{item.code}</td>
                    <td>{item.name}</td>
                    <td>
                      <span className={item.is_active ? 'badge badge-success' : 'badge badge-neutral'}>
                        {item.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        onClick={() => handleDelete(item.id, item.name)}
                        disabled={deletingId === item.id}
                        className="btn btn-danger btn-sm"
                        style={{ padding: '4px 8px', fontSize: 11 }}
                        title="Deactivate entry"
                      >
                        {deletingId === item.id ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <Trash2 size={12} />
                        )}
                        <span>{deletingId === item.id ? 'Deleting…' : 'Deactivate'}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Modal */}
      {showAddModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="panel p-6 w-full max-w-md shadow-xl" style={{ maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 14, marginBottom: 20 }}>
              <h3 style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-1)' }}>Add Master Data Entry</h3>
              <button onClick={() => setShowAddModal(false)} className="btn btn-ghost btn-sm p-1.5"><X size={14} /></button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-2)', marginBottom: 6 }}>Category</label>
                <select className="input" value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>
                  <option value="destination_country">Destination Country</option>
                  <option value="currency">Currency</option>
                  <option value="shipment_category">Shipment Category</option>
                </select>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-2)', marginBottom: 6 }}>Code *</label>
                <input className="input" type="text" required placeholder="e.g. US, AED, DOC" value={form.code} onChange={e => setForm(f => ({ ...f, code: e.target.value.toUpperCase() }))} style={{ fontFamily: 'monospace' }} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-2)', marginBottom: 6 }}>Standard Name *</label>
                <input className="input" type="text" required placeholder="e.g. United States" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
              </div>
              <div style={{ display: 'flex', gap: 8, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                <button type="button" onClick={() => setShowAddModal(false)} className="btn btn-secondary" style={{ flex: 1, justifyContent: 'center' }}>Cancel</button>
                <button type="submit" disabled={submitting} className="btn btn-primary" style={{ flex: 1, justifyContent: 'center' }}>
                  {submitting && <Loader2 size={13} className="animate-spin" />}
                  {submitting ? 'Saving…' : 'Save Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
