'use client';

import { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { superadminApi, TenantInfo, PlatformFeatureItem } from '@/lib/api';
import {
  Sliders, RefreshCw, CheckCircle2, Settings, Search,
  Check, X, Truck, CreditCard, MessageSquare,
  Layers, AlertCircle, Save, ExternalLink, Loader2, Plus, Trash2, Edit2,
} from 'lucide-react';
import { PageHeader, EmptyState, ConfirmModal, InlineErrorPanel } from '@/components/ui';

const CATEGORY_ICON: Record<string, React.ElementType> = {
  core: Layers,
  carriers: Truck,
  payments: CreditCard,
  messaging: MessageSquare,
};

const CATEGORY_LABEL: Record<string, string> = {
  core: 'Core Platform Modules',
  carriers: 'Carrier & Linehaul Integrations',
  payments: 'Payment Gateways & Finance',
  messaging: 'Messaging & Notifications',
};

function categoryLabel(id: string): string {
  return CATEGORY_LABEL[id] || id.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

type SettingType = 'text' | 'number' | 'toggle';
interface SettingRow { id: number; name: string; type: SettingType; value: string }

let settingRowSeq = 0;

/** Turn the stored config object into editable rows (nested values are kept as text). */
function configToRows(raw: string): SettingRow[] {
  let obj: unknown = {};
  try { obj = JSON.parse(raw || '{}'); } catch { /* treat as empty */ }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return [];
  return Object.entries(obj as Record<string, unknown>).map(([name, v]) => {
    const type: SettingType = typeof v === 'boolean' ? 'toggle' : typeof v === 'number' ? 'number' : 'text';
    const value = type === 'toggle' ? String(v) : typeof v === 'string' || type === 'number' ? String(v) : JSON.stringify(v);
    return { id: ++settingRowSeq, name, type, value };
  });
}

/** Build the stored config from the rows; returns an error message for the first bad row. */
function rowsToConfig(rows: SettingRow[]): { config?: string; error?: string } {
  const out: Record<string, string | number | boolean> = {};
  for (const r of rows) {
    const name = r.name.trim();
    if (!name && !r.value.trim()) continue;
    if (!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(name)) return { error: `"${name || '(blank)'}" is not a valid setting name — use letters, numbers and underscores, starting with a letter.` };
    if (name in out) return { error: `The setting "${name}" appears more than once.` };
    if (r.type === 'toggle') out[name] = r.value === 'true';
    else if (r.type === 'number') {
      const n = Number(r.value);
      if (r.value.trim() === '' || !Number.isFinite(n)) return { error: `"${name}" needs a number.` };
      out[name] = n;
    } else out[name] = r.value;
  }
  return { config: JSON.stringify(out) };
}

const EMPTY_FORM = { key: '', name: '', description: '', category: 'core', badge: '', default_enabled: false };

export default function FeaturesPage() {
  const [tenants, setTenants] = useState<TenantInfo[]>([]);
  const [catalog, setCatalog] = useState<PlatformFeatureItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedTenantId, setSelectedTenantId] = useState<number | null>(null);
  const [featuresMap, setFeaturesMap] = useState<Record<number, Record<string, { enabled: boolean; config: string }>>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const [configModal, setConfigModal] = useState<{
    tenantId: number; tenantName: string; featureKey: string; featureLabel: string; config: string;
  } | null>(null);
  const [settingRows, setSettingRows] = useState<SettingRow[]>([]);
  const [configError, setConfigError] = useState<string | null>(null);

  // --- Catalog management state ---
  const [catalogOpen, setCatalogOpen] = useState(true);
  const [catalogForm, setCatalogForm] = useState<typeof EMPTY_FORM | null>(null);
  const [editingCatalogId, setEditingCatalogId] = useState<number | null>(null);
  const [catalogFormError, setCatalogFormError] = useState<string | null>(null);
  const [catalogSaving, setCatalogSaving] = useState(false);
  const [catalogToDelete, setCatalogToDelete] = useState<PlatformFeatureItem | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [bulkEnableConfirm, setBulkEnableConfirm] = useState<{ tenantId: number; keys: string[]; label: string } | null>(null);
  const [catalogDeleting, setCatalogDeleting] = useState(false);

  const activeCatalog = useMemo(() => catalog.filter(f => f.is_active), [catalog]);
  const allFeatureKeys = useMemo(() => activeCatalog.map(f => f.key), [activeCatalog]);
  const categories = useMemo(() => {
    const byCategory: Record<string, PlatformFeatureItem[]> = {};
    activeCatalog.forEach(f => { (byCategory[f.category] ||= []).push(f); });
    return Object.entries(byCategory).map(([id, items]) => ({ id, items }));
  }, [activeCatalog]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [tenantList, catalogList] = await Promise.all([
        superadminApi.listTenants(),
        superadminApi.listPlatformFeatures(),
      ]);
      setTenants(tenantList);
      setCatalog(catalogList);
      if (tenantList.length > 0 && selectedTenantId === null) setSelectedTenantId(tenantList[0].id);

      const activeKeys = catalogList.filter(f => f.is_active).map(f => f.key);
      const defaults: Record<string, boolean> = {};
      catalogList.forEach(f => { defaults[f.key] = f.default_enabled; });
      const fMap: Record<number, Record<string, { enabled: boolean; config: string }>> = {};
      const failedTenants: string[] = [];
      await Promise.all(
        tenantList.map(async (t) => {
          try {
            const fList = await superadminApi.listFeatures(t.id);
            const tenantFlags: Record<string, { enabled: boolean; config: string }> = {};
            activeKeys.forEach(k => { tenantFlags[k] = { enabled: defaults[k] ?? false, config: '{}' }; });
            fList.forEach(f => { tenantFlags[f.feature_key] = { enabled: f.is_enabled, config: f.config || '{}' }; });
            fMap[t.id] = tenantFlags;
          } catch { failedTenants.push(t.company_name); }
        })
      );
      setFeaturesMap(fMap);
      if (failedTenants.length) setActionError(`Could not load feature flags for: ${failedTenants.join(', ')}`);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Could not load the feature catalog');
    } finally { setLoading(false); }
  };

  useEffect(() => { loadData(); }, []);

  const filteredTenants = useMemo(() =>
    tenants.filter(t => {
      const matchSearch = t.company_name.toLowerCase().includes(search.toLowerCase()) || t.slug.toLowerCase().includes(search.toLowerCase());
      const matchStatus = statusFilter === 'all' || t.status === statusFilter;
      return matchSearch && matchStatus;
    }), [tenants, search, statusFilter]);

  // The tenant shown must be one that passes the search + status filters.
  const activeTenant = useMemo(
    () => filteredTenants.find(t => t.id === selectedTenantId) || filteredTenants[0] || null,
    [filteredTenants, selectedTenantId],
  );
  const statusCounts = useMemo(() => {
    const c: Record<string, number> = { all: tenants.length };
    tenants.forEach(t => { c[t.status] = (c[t.status] || 0) + 1; });
    return c;
  }, [tenants]);

  const handleToggleFeature = async (tenantId: number, featureKey: string, currentEnabled: boolean) => {
    const newEnabled = !currentEnabled;
    setSavingKey(`${tenantId}_${featureKey}`);
    setFeaturesMap(prev => ({
      ...prev,
      [tenantId]: { ...(prev[tenantId] || {}), [featureKey]: { enabled: newEnabled, config: prev[tenantId]?.[featureKey]?.config || '{}' } },
    }));
    try {
      await superadminApi.updateFeature(tenantId, { feature_key: featureKey, is_enabled: newEnabled, config: featuresMap[tenantId]?.[featureKey]?.config || '{}' });
      showToast(`Updated "${featureKey}" for tenant`);
    } catch (err: unknown) {
      setFeaturesMap(prev => ({
        ...prev,
        [tenantId]: { ...(prev[tenantId] || {}), [featureKey]: { enabled: currentEnabled, config: prev[tenantId]?.[featureKey]?.config || '{}' } },
      }));
      setActionError(err instanceof Error ? err.message : 'Failed to update feature flag');
    } finally { setSavingKey(null); }
  };

  const handleBulkToggle = async (tenantId: number, keys: string[], enable: boolean) => {
    setSavingKey(`${tenantId}_bulk`);
    setFeaturesMap(prev => {
      const current = { ...(prev[tenantId] || {}) };
      keys.forEach(k => { current[k] = { enabled: enable, config: current[k]?.config || '{}' }; });
      return { ...prev, [tenantId]: current };
    });
    try {
      const payload = keys.map(k => ({ feature_key: k, is_enabled: enable, config: featuresMap[tenantId]?.[k]?.config || '{}' }));
      await superadminApi.batchUpdateFeatures(tenantId, payload);
      showToast(`${enable ? 'Enabled' : 'Disabled'} ${keys.length} flags successfully`);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Failed bulk update');
      loadData();
    } finally { setSavingKey(null); }
  };

  const showToast = (msg: string) => {
    setSuccessToast(msg);
    setTimeout(() => setSuccessToast(null), 3000);
  };

  const openConfigModal = (tenantId: number, tenantName: string, featureKey: string, featureLabel: string) => {
    const curConfig = featuresMap[tenantId]?.[featureKey]?.config || '{}';
    setConfigModal({ tenantId, tenantName, featureKey, featureLabel, config: curConfig });
    setSettingRows(configToRows(curConfig));
    setConfigError(null);
  };

  const handleSaveModalConfig = async () => {
    if (!configModal) return;
    const built = rowsToConfig(settingRows);
    if (built.error || !built.config) { setConfigError(built.error || 'Invalid settings'); return; }
    try {
      const stringified = built.config;
      setSavingKey('modal_save');
      await superadminApi.updateFeature(configModal.tenantId, {
        feature_key: configModal.featureKey,
        is_enabled: featuresMap[configModal.tenantId]?.[configModal.featureKey]?.enabled ?? false,
        config: stringified,
      });
      setFeaturesMap(prev => ({
        ...prev,
        [configModal.tenantId]: {
          ...(prev[configModal.tenantId] || {}),
          [configModal.featureKey]: { enabled: prev[configModal.tenantId]?.[configModal.featureKey]?.enabled ?? false, config: stringified },
        },
      }));
      showToast(`Saved configuration for ${configModal.featureLabel}`);
      setConfigModal(null);
    } catch (err: unknown) {
      setConfigError(err instanceof Error ? err.message : 'Could not save the settings');
    } finally { setSavingKey(null); }
  };

  // --- Catalog management handlers ---
  const openAddCatalogForm = () => {
    setEditingCatalogId(null);
    setCatalogForm({ ...EMPTY_FORM });
    setCatalogFormError(null);
    setCatalogOpen(true);
  };

  const openEditCatalogForm = (f: PlatformFeatureItem) => {
    setEditingCatalogId(f.id);
    setCatalogForm({
      key: f.key, name: f.name, description: f.description || '',
      category: f.category, badge: f.badge || '', default_enabled: f.default_enabled,
    });
    setCatalogFormError(null);
    setCatalogOpen(true);
  };

  const handleSaveCatalogFeature = async () => {
    if (!catalogForm) return;
    const key = catalogForm.key.trim().toLowerCase();
    const name = catalogForm.name.trim();
    if (!editingCatalogId && !/^[a-z0-9_]{2,64}$/.test(key)) {
      setCatalogFormError('Key must be 2–64 lowercase letters, numbers, or underscores (e.g. bulk_import)');
      return;
    }
    if (name.length < 2) {
      setCatalogFormError('Name is required');
      return;
    }
    setCatalogSaving(true);
    setCatalogFormError(null);
    try {
      if (editingCatalogId) {
        const updated = await superadminApi.updatePlatformFeature(editingCatalogId, {
          name, description: catalogForm.description.trim() || undefined,
          category: catalogForm.category.trim() || 'general',
          badge: catalogForm.badge.trim() || undefined,
          default_enabled: catalogForm.default_enabled,
        });
        setCatalog(prev => prev.map(f => (f.id === updated.id ? updated : f)));
        showToast(`Updated feature "${updated.name}"`);
      } else {
        const created = await superadminApi.createPlatformFeature({
          key, name, description: catalogForm.description.trim() || undefined,
          category: catalogForm.category.trim() || 'general',
          badge: catalogForm.badge.trim() || undefined,
          default_enabled: catalogForm.default_enabled,
          is_active: true,
        });
        setCatalog(prev => [...prev, created]);
        // The server gives every tenant a flag row; mirror it so it shows up without a reload.
        setFeaturesMap(prev => {
          const next = { ...prev };
          Object.keys(next).forEach(tid => {
            next[Number(tid)] = { ...next[Number(tid)], [created.key]: next[Number(tid)]?.[created.key] || { enabled: created.default_enabled, config: '{}' } };
          });
          return next;
        });
        showToast(`Added "${created.name}" — now available on all ${tenants.length} tenant${tenants.length === 1 ? '' : 's'}`);
      }
      setCatalogForm(null);
      setEditingCatalogId(null);
    } catch (err: unknown) {
      setCatalogFormError(err instanceof Error ? err.message : 'Failed to save feature');
    } finally {
      setCatalogSaving(false);
    }
  };

  const handleDeleteCatalogFeature = async (f: PlatformFeatureItem) => {
    setCatalogDeleting(true);
    try {
      await superadminApi.deletePlatformFeature(f.id);
      setCatalog(prev => prev.filter(x => x.id !== f.id));
      setCatalogToDelete(null);
      showToast(`Removed "${f.name}" from the feature catalog`);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Failed to remove feature');
    } finally {
      setCatalogDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <InlineErrorPanel message={actionError} onDismiss={() => setActionError(null)} />
      {/* Success Toast */}
      {successToast && (
        <div style={{ position: 'fixed', bottom: 24, right: 24, zIndex: 60, background: 'var(--success-bg)', border: '1px solid var(--success-border)', color: 'var(--success-text)', padding: '10px 16px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 600, boxShadow: '0 4px 20px rgba(0,0,0,0.12)' }}>
          <CheckCircle2 size={15} />{successToast}
        </div>
      )}

      <PageHeader
        title="Feature Catalog & Flags"
        subtitle="Define which features exist on the platform, and enable/disable them per tenant"
        actions={
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => setCatalogOpen(o => !o)} className="btn btn-secondary" aria-expanded={catalogOpen} aria-controls="feature-catalog-panel">
              <Settings size={13} />{catalogOpen ? 'Hide Catalog' : 'Show Catalog'}
            </button>
            <button onClick={loadData} disabled={loading} className="btn btn-secondary">
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />Refresh All
            </button>
          </div>
        }
      />

      {/* --- Feature Catalog management panel --- */}
      {catalogOpen && (
        <div id="feature-catalog-panel" className="panel overflow-hidden">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderBottom: '1px solid var(--border)', background: 'var(--surface-subtle)' }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--text-1)' }}>Feature Catalog</div>
              <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>
                The set of feature keys tenants can be toggled on/off for. Add a new one here to make it available below — no code changes needed.
              </div>
            </div>
            <button onClick={openAddCatalogForm} className="btn btn-primary btn-sm">
              <Plus size={13} />Add Feature
            </button>
          </div>

          {catalogForm && (
            <div style={{ padding: 16, borderBottom: '1px solid var(--border)', background: 'var(--surface-subtle)' }}>
              <div style={{ fontWeight: 700, fontSize: 12.5, color: 'var(--text-1)', marginBottom: 10 }}>
                {editingCatalogId ? 'Edit Feature' : 'New Feature'}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-2)', display: 'block', marginBottom: 4 }}>Key {editingCatalogId && '(locked)'}</label>
                  <input
                    className="input" style={{ fontFamily: 'monospace', opacity: editingCatalogId ? 0.6 : 1 }}
                    disabled={!!editingCatalogId}
                    placeholder="bulk_import"
                    value={catalogForm.key}
                    onChange={e => setCatalogForm(f => f && ({ ...f, key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') }))}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-2)', display: 'block', marginBottom: 4 }}>Display Name</label>
                  <input className="input" placeholder="Bulk CSV Import" value={catalogForm.name} onChange={e => setCatalogForm(f => f && ({ ...f, name: e.target.value }))} />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-2)', display: 'block', marginBottom: 4 }}>Category</label>
                  <input className="input" placeholder="core" value={catalogForm.category} onChange={e => setCatalogForm(f => f && ({ ...f, category: e.target.value }))} />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-2)', display: 'block', marginBottom: 4 }}>Badge (optional)</label>
                  <input className="input" placeholder="Carrier" value={catalogForm.badge} onChange={e => setCatalogForm(f => f && ({ ...f, badge: e.target.value }))} />
                </div>
              </div>
              <div style={{ marginTop: 10 }}>
                <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-2)', display: 'block', marginBottom: 4 }}>Description</label>
                <input className="input" placeholder="What this feature does, in one sentence" value={catalogForm.description} onChange={e => setCatalogForm(f => f && ({ ...f, description: e.target.value }))} />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 12, color: 'var(--text-2)', cursor: 'pointer' }}>
                <input type="checkbox" checked={catalogForm.default_enabled} onChange={e => setCatalogForm(f => f && ({ ...f, default_enabled: e.target.checked }))} style={{ width: 15, height: 15 }} />
                On by default for new tenants
              </label>
              {catalogFormError && (
                <div style={{ fontSize: 12, color: 'var(--error-text)', marginTop: 8 }}>{catalogFormError}</div>
              )}
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button onClick={handleSaveCatalogFeature} disabled={catalogSaving} className="btn btn-primary btn-sm">
                  {catalogSaving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                  {editingCatalogId ? 'Save Changes' : 'Add to Catalog'}
                </button>
                <button onClick={() => { setCatalogForm(null); setEditingCatalogId(null); setCatalogFormError(null); }} className="btn btn-secondary btn-sm">Cancel</button>
              </div>
            </div>
          )}

          <div style={{ maxHeight: 360, overflowY: 'auto' }}>
            {catalog.length === 0 ? (
              <div style={{ padding: 24 }}>
                <EmptyState icon={Sliders} title="No features in the catalog yet" description="Add the first one above." />
              </div>
            ) : (
              catalog.map(f => (
                <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', borderBottom: '1px solid var(--border)', opacity: f.is_active ? 1 : 0.5 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 600, fontSize: 12.5, color: 'var(--text-1)' }}>{f.name}</span>
                      <span className="badge badge-neutral" style={{ fontSize: 12 }}>{categoryLabel(f.category)}</span>
                      {f.badge && <span className="badge badge-info" style={{ fontSize: 12 }}>{f.badge}</span>}
                      {!f.is_active && <span className="badge badge-error" style={{ fontSize: 12 }}>Retired</span>}
                    </div>
                    <div style={{ fontSize: 12, fontFamily: 'monospace', color: 'var(--text-4)', marginTop: 2 }}>{f.key}</div>
                  </div>
                  <button
                    onClick={() => superadminApi.updatePlatformFeature(f.id, { is_active: !f.is_active })
                      .then(updated => {
                        setCatalog(prev => prev.map(x => x.id === updated.id ? updated : x));
                        if (updated.is_active) loadData();
                        showToast(updated.is_active ? `Reactivated "${updated.name}"` : `Retired "${updated.name}"`);
                      })
                      .catch((err: unknown) => setActionError(err instanceof Error ? err.message : 'Failed to update feature'))}
                    className="btn btn-ghost btn-sm"
                    title={f.is_active ? 'Retire (hide from per-tenant toggles below)' : 'Reactivate'}
                  >
                    {f.is_active ? 'Retire' : 'Reactivate'}
                  </button>
                  <button onClick={() => openEditCatalogForm(f)} className="btn btn-ghost btn-sm p-1.5" title="Edit"><Edit2 size={13} /></button>
                  <button onClick={() => setCatalogToDelete(f)} className="btn btn-ghost btn-sm p-1.5" style={{ color: 'var(--error-text)' }} title="Delete permanently"><Trash2 size={13} /></button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="panel p-4" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        <div style={{ position: 'relative', flex: '1 1 220px' }}>
          <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-4)' }} />
          <input type="text" placeholder="Search tenant by name or slug…" value={search} onChange={e => setSearch(e.target.value)} className="input" style={{ paddingLeft: 32 }} />
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          {['all', 'active', 'trial', 'expired'].map(st => (
            <button key={st} onClick={() => setStatusFilter(st)} className={`btn btn-sm ${statusFilter === st ? 'btn-primary' : 'btn-secondary'}`} style={{ textTransform: 'capitalize' }}>{st} <span style={{ opacity: 0.7 }}>({statusCounts[st] || 0})</span></button>
          ))}
        </div>
        {filteredTenants.length > 0 && activeTenant && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
            <span style={{ fontSize: 12, color: 'var(--text-3)' }}>Tenant:</span>
            <select value={activeTenant.id} onChange={e => setSelectedTenantId(Number(e.target.value))} className="input" style={{ width: 'auto', fontWeight: 600 }}>
              {filteredTenants.map(t => (
                <option key={t.id} value={t.id}>{t.company_name} (/{t.slug})</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {loading ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '60px 0' }}>
          <Loader2 size={20} className="animate-spin" style={{ color: 'var(--text-4)' }} />
          <span style={{ fontSize: 13, color: 'var(--text-3)' }}>Loading feature flags…</span>
        </div>
      ) : !activeTenant ? (
        <div className="panel">
          <EmptyState icon={AlertCircle} title="No tenants match these filters" description="Clear the search or pick a different status." />
        </div>
      ) : (
        <div className="space-y-5">
          {/* Tenant Card */}
          <div className="panel p-5" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div style={{ width: 40, height: 40, borderRadius: 10, background: 'var(--surface-subtle)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 18, color: 'var(--text-1)' }}>
                {activeTenant.company_name.charAt(0).toUpperCase()}
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-1)' }}>{activeTenant.company_name}</h2>
                  <span className={`badge ${activeTenant.status === 'active' ? 'badge-success' : activeTenant.status === 'expired' ? 'badge-error' : 'badge-warning'}`}>{activeTenant.status}</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 3 }}>
                  <span style={{ fontFamily: 'monospace' }}>/{activeTenant.slug}</span>
                  <span style={{ margin: '0 8px' }}>·</span>
                  <span>Plan: <strong style={{ color: 'var(--text-1)' }}>{activeTenant.plan_name || 'Standard'}</strong></span>
                  <span style={{ margin: '0 8px' }}>·</span>
                  <span>{activeTenant.users_count} users</span>
                  <span style={{ margin: '0 8px' }}>·</span>
                  <span>{activeTenant.shipments_count} shipments</span>
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => setBulkEnableConfirm({ tenantId: activeTenant.id, keys: allFeatureKeys, label: 'all feature flags' })} className="btn btn-secondary btn-sm" style={{ color: 'var(--success-text)', borderColor: 'var(--success-border)', background: 'var(--success-bg)' }}>
                <Check size={12} />Enable All
              </button>
              <button onClick={() => handleBulkToggle(activeTenant.id, allFeatureKeys, false)} className="btn btn-secondary btn-sm" style={{ color: 'var(--error-text)', borderColor: 'var(--error-border)', background: 'var(--error-bg)' }}>
                <X size={12} />Disable All
              </button>
              <Link href={`/tenants/${activeTenant.id}`} className="btn btn-secondary btn-sm">
                <ExternalLink size={12} />Tenant Details
              </Link>
            </div>
          </div>

          {/* Categories */}
          {categories.length === 0 ? (
            <div className="panel">
              <EmptyState icon={Sliders} title="No features in the catalog" description='Click "Manage Catalog" above to add the first one.' />
            </div>
          ) : categories.map(cat => {
            const CatIcon = CATEGORY_ICON[cat.id] || Sliders;
            const catKeys = cat.items.map(i => i.key);
            const tenantFlags = featuresMap[activeTenant.id] || {};
            const enabledCount = catKeys.filter(k => tenantFlags[k]?.enabled ?? false).length;
            return (
              <div key={cat.id} className="panel overflow-hidden">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderBottom: '1px solid var(--border)', background: 'var(--surface-subtle)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <CatIcon size={16} style={{ color: 'var(--text-3)' }} />
                    <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--text-1)' }}>{categoryLabel(cat.id)}</span>
                    <span style={{ fontSize: 12, color: 'var(--text-4)', fontFamily: 'monospace' }}>{enabledCount}/{cat.items.length} on</span>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button onClick={() => setBulkEnableConfirm({ tenantId: activeTenant.id, keys: catKeys, label: 'every flag in this category' })} className="btn btn-secondary btn-sm" style={{ fontSize: 12, color: 'var(--success-text)' }}>Enable All</button>
                    <button onClick={() => handleBulkToggle(activeTenant.id, catKeys, false)} className="btn btn-secondary btn-sm" style={{ fontSize: 12 }}>Disable All</button>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', padding: 12, gap: 12 }}>
                  {cat.items.map(item => {
                    const isEnabled = tenantFlags[item.key]?.enabled ?? item.default_enabled;
                    const config = tenantFlags[item.key]?.config || '{}';
                    const hasCustomConfig = config && config !== '{}';
                    const isSaving = savingKey === `${activeTenant.id}_${item.key}` || savingKey === `${activeTenant.id}_bulk`;
                    return (
                      <div key={item.key} className="panel p-4" style={{ opacity: isEnabled ? 1 : 0.6, display: 'flex', flexDirection: 'column', gap: 12 }}>
                        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                          <div style={{ flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
                              <span style={{ fontWeight: 600, fontSize: 12, color: 'var(--text-1)' }}>{item.name}</span>
                              {item.badge && <span className="badge badge-info" style={{ fontSize: 12 }}>{item.badge}</span>}
                              {hasCustomConfig && <span className="badge badge-neutral" style={{ fontSize: 12 }}>Custom settings</span>}
                            </div>
                            <p style={{ fontSize: 12, color: 'var(--text-3)', lineHeight: 1.5 }}>{item.description}</p>
                            <div style={{ fontSize: 12, fontFamily: 'monospace', color: 'var(--text-4)', marginTop: 4 }}>{item.key}</div>
                          </div>
                          {/* Toggle */}
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isEnabled}
                            aria-label={`${item.name} enabled`}
                            onClick={() => handleToggleFeature(activeTenant.id, item.key, isEnabled)}
                            disabled={isSaving}
                            style={{ flexShrink: 0, position: 'relative', display: 'inline-flex', height: 22, width: 40, borderRadius: 11, border: 'none', cursor: isSaving ? 'wait' : 'pointer', background: isEnabled ? 'var(--success-text)' : 'var(--border-strong)', transition: 'background 0.2s', opacity: isSaving ? 0.5 : 1, padding: 0 }}
                          >
                            <span style={{ display: 'inline-block', height: 18, width: 18, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,0.2)', transition: 'transform 0.2s', transform: isEnabled ? 'translateX(20px)' : 'translateX(2px)', margin: 2 }} />
                          </button>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8, borderTop: '1px solid var(--border)', fontSize: 12 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ width: 7, height: 7, borderRadius: '50%', background: isEnabled ? 'var(--success-text)' : 'var(--border-strong)', display: 'inline-block' }} />
                            <span style={{ color: isEnabled ? 'var(--success-text)' : 'var(--text-4)', fontWeight: 600 }}>{isEnabled ? 'Active' : 'Disabled'}</span>
                          </div>
                          <button onClick={() => openConfigModal(activeTenant.id, activeTenant.company_name, item.key, item.name)} className="btn btn-ghost btn-sm" style={{ fontSize: 12 }}>
                            <Settings size={12} />Settings
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Per-tenant feature settings */}
      {configModal && createPortal(
        <div style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
          onClick={e => { if (e.target === e.currentTarget) setConfigModal(null); }}>
          <div role="dialog" aria-modal="true" aria-label="Feature settings" className="panel p-6 w-full max-w-xl shadow-xl space-y-4" style={{ maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 14, marginBottom: 4 }}>
              <div>
                <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-1)' }}>Feature settings</h3>
                <p style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 3 }}>
                  Tenant: <strong style={{ color: 'var(--text-1)' }}>{configModal.tenantName}</strong> · Feature: <strong style={{ color: 'var(--text-1)' }}>{configModal.featureLabel}</strong>
                </p>
              </div>
              <button onClick={() => setConfigModal(null)} className="btn btn-ghost btn-sm p-1.5" aria-label="Close"><X size={14} /></button>
            </div>
            <div>
              <div style={{ fontSize: 12, color: 'var(--text-3)', marginBottom: 10 }}>
                Optional per-tenant settings for this feature, such as a limit or a switch. Leave empty to use the platform defaults.
              </div>
              {settingRows.length === 0 && (
                <div style={{ fontSize: 12, color: 'var(--text-4)', padding: '10px 0' }}>No custom settings yet.</div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {settingRows.map(r => (
                  <div key={r.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.2fr) 110px minmax(0,1.2fr) 32px', gap: 8, alignItems: 'center' }}>
                    <input className="input" aria-label="Setting name" placeholder="Setting name" value={r.name}
                      onChange={e => { setConfigError(null); setSettingRows(rows => rows.map(x => x.id === r.id ? { ...x, name: e.target.value } : x)); }} />
                    <select className="input" aria-label="Value type" value={r.type}
                      onChange={e => { const type = e.target.value as SettingType; setSettingRows(rows => rows.map(x => x.id === r.id ? { ...x, type, value: type === 'toggle' ? 'false' : '' } : x)); }}>
                      <option value="text">Text</option>
                      <option value="number">Number</option>
                      <option value="toggle">On / Off</option>
                    </select>
                    {r.type === 'toggle' ? (
                      <select className="input" aria-label="Value" value={r.value}
                        onChange={e => setSettingRows(rows => rows.map(x => x.id === r.id ? { ...x, value: e.target.value } : x))}>
                        <option value="true">On</option>
                        <option value="false">Off</option>
                      </select>
                    ) : (
                      <input className="input" aria-label="Value" type={r.type === 'number' ? 'number' : 'text'} placeholder={r.type === 'number' ? '0' : 'Value'} value={r.value}
                        onChange={e => { setConfigError(null); setSettingRows(rows => rows.map(x => x.id === r.id ? { ...x, value: e.target.value } : x)); }} />
                    )}
                    <button type="button" className="btn btn-ghost btn-sm p-1.5" aria-label="Remove setting" title="Remove"
                      onClick={() => setSettingRows(rows => rows.filter(x => x.id !== r.id))}><Trash2 size={13} /></button>
                  </div>
                ))}
              </div>
              <button type="button" className="btn btn-secondary btn-sm" style={{ marginTop: 10 }}
                onClick={() => setSettingRows(rows => [...rows, { id: ++settingRowSeq, name: '', type: 'text', value: '' }])}>
                <Plus size={13} />Add setting
              </button>
              {configError && (
                <div className="panel p-2.5 mt-2" style={{ background: 'var(--error-bg)', borderColor: 'var(--error-border)', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <AlertCircle size={13} style={{ color: 'var(--error-text)', flexShrink: 0 }} />
                  <span style={{ fontSize: 12, color: 'var(--error-text)' }}>{configError}</span>
                </div>
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              <button type="button" onClick={() => setConfigModal(null)} className="btn btn-secondary">Cancel</button>
              <button type="button" onClick={handleSaveModalConfig} disabled={savingKey === 'modal_save'} className="btn btn-primary">
                {savingKey === 'modal_save' ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                {savingKey === 'modal_save' ? 'Saving…' : 'Save settings'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* Delete Catalog Feature Confirm Modal */}
      <ConfirmModal
        open={!!bulkEnableConfirm}
        title="Enable Feature Flags"
        description={bulkEnableConfirm ? `Enable ${bulkEnableConfirm.label} (${bulkEnableConfirm.keys.length} flags) for this tenant? This changes live access immediately.` : ''}
        confirmLabel="Enable"
        confirmVariant="warning"
        loading={!!bulkEnableConfirm && savingKey === `${bulkEnableConfirm.tenantId}_bulk`}
        onConfirm={() => {
          if (bulkEnableConfirm) handleBulkToggle(bulkEnableConfirm.tenantId, bulkEnableConfirm.keys, true);
          setBulkEnableConfirm(null);
        }}
        onCancel={() => setBulkEnableConfirm(null)}
      />
      <ConfirmModal
        open={!!catalogToDelete}
        title="Remove Feature from Catalog"
        description={catalogToDelete ? `Permanently remove "${catalogToDelete.name}" (${catalogToDelete.key}) from the platform's feature catalog? Tenants that already had it configured keep their existing value, but it will no longer be manageable from this screen. Consider "Retire" instead if you might want it back.` : ''}
        confirmLabel="Remove Permanently"
        confirmVariant="danger"
        loading={catalogDeleting}
        onConfirm={() => catalogToDelete && handleDeleteCatalogFeature(catalogToDelete)}
        onCancel={() => setCatalogToDelete(null)}
      />
    </div>
  );
}
