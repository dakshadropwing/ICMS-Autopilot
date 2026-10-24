'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { superadminApi, TenantFeatureMatrix, TenantFeatureNode } from '@/lib/api';
import { Search, ChevronDown, ChevronRight, Settings, Loader2, Plus, Trash2, X, Save, AlertCircle, Check } from 'lucide-react';
import { ErrorState, ConfirmModal, Skeleton } from '@/components/ui';

type SettingType = 'text' | 'number' | 'toggle';
interface SettingRow { id: number; name: string; type: SettingType; value: string }
let settingRowSeq = 0;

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

function Switch({ on, disabled, busy, label, onClick, title }: { on: boolean; disabled?: boolean; busy?: boolean; label: string; onClick: () => void; title?: string }) {
  return (
    <button
      type="button" role="switch" aria-checked={on} aria-label={label} title={title}
      onClick={onClick} disabled={disabled || busy}
      style={{ flexShrink: 0, position: 'relative', display: 'inline-flex', height: 22, width: 40, borderRadius: 11, border: 'none', padding: 0, cursor: disabled ? 'not-allowed' : busy ? 'wait' : 'pointer', background: on ? 'var(--success-text)' : 'var(--border-strong)', opacity: disabled ? 0.4 : busy ? 0.6 : 1, transition: 'background 0.2s' }}
    >
      <span style={{ display: 'inline-block', height: 18, width: 18, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,0.2)', transition: 'transform 0.2s', transform: on ? 'translateX(20px)' : 'translateX(2px)', margin: 2 }} />
    </button>
  );
}

function recount(m: TenantFeatureMatrix): TenantFeatureMatrix {
  let enabled = 0, total = 0;
  const walk = (n: TenantFeatureNode) => { total++; if (n.effective) enabled++; (n.children || []).forEach(walk); };
  m.modules.forEach(walk);
  m.custom.forEach(walk);
  return { ...m, totals: { enabled, total } };
}

/** Apply a stored-value change to a node, recomputing `effective` for it and its children. */
function applyChange(m: TenantFeatureMatrix, changes: Record<string, { is_enabled?: boolean; config?: string }>): TenantFeatureMatrix {
  const fix = (n: TenantFeatureNode, parentOn: boolean): TenantFeatureNode => {
    const c = changes[n.key];
    const is_enabled = c?.is_enabled ?? n.is_enabled;
    const effective = is_enabled && parentOn;
    return { ...n, is_enabled, effective, config: c?.config ?? n.config, children: n.children?.map(ch => fix(ch, effective)) };
  };
  return recount({ ...m, modules: m.modules.map(n => fix(n, true)), custom: m.custom.map(n => fix(n, true)) });
}

function findNode(m: TenantFeatureMatrix, key: string): TenantFeatureNode | undefined {
  const walk = (list: TenantFeatureNode[]): TenantFeatureNode | undefined => {
    for (const n of list) { if (n.key === key) return n; const f = walk(n.children || []); if (f) return f; }
    return undefined;
  };
  return walk(m.modules) || walk(m.custom);
}

export default function FeaturesTab({ tenantId }: { tenantId: number }) {
  const [matrix, setMatrix] = useState<TenantFeatureMatrix | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [legacyOpen, setLegacyOpen] = useState(false);
  const [disableConfirm, setDisableConfirm] = useState<TenantFeatureNode | null>(null);
  const [cfg, setCfg] = useState<{ key: string; name: string } | null>(null);
  const [rows, setRows] = useState<SettingRow[]>([]);
  const [cfgError, setCfgError] = useState<string | null>(null);
  const [cfgSaving, setCfgSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setLoadError(null);
    try { setMatrix(await superadminApi.getFeatureMatrix(tenantId)); }
    catch (e: unknown) { setLoadError(e instanceof Error ? e.message : 'Could not load features'); }
    finally { setLoading(false); }
  }, [tenantId]);
  useEffect(() => { load(); }, [load]);

  const mark = (keys: string[], on: boolean) => setBusy(prev => { const n = new Set(prev); keys.forEach(k => on ? n.add(k) : n.delete(k)); return n; });

  const toggle = async (node: TenantFeatureNode) => {
    if (!matrix) return;
    const next = !node.is_enabled;
    const before = matrix;
    setActionError(null);
    mark([node.key], true);
    setMatrix(applyChange(matrix, { [node.key]: { is_enabled: next } }));
    try {
      await superadminApi.updateFeature(tenantId, { feature_key: node.key, is_enabled: next, config: node.config || '{}' });
    } catch (e: unknown) {
      setMatrix(before);
      setActionError(`Could not update "${node.name}": ${e instanceof Error ? e.message : 'request failed'}`);
    } finally { mark([node.key], false); }
  };

  const bulk = async (mod: TenantFeatureNode, enable: boolean) => {
    if (!matrix) return;
    const targets = [mod, ...(mod.children || [])];
    const changes: Record<string, { is_enabled: boolean }> = {};
    targets.forEach(t => { changes[t.key] = { is_enabled: enable }; });
    const before = matrix;
    setActionError(null);
    mark(targets.map(t => t.key), true);
    setMatrix(applyChange(matrix, changes));
    try {
      await superadminApi.batchUpdateFeatures(tenantId, targets.map(t => ({ feature_key: t.key, is_enabled: enable, config: t.config || '{}' })));
    } catch (e: unknown) {
      setMatrix(before);
      setActionError(`Could not ${enable ? 'enable' : 'disable'} "${mod.name}": ${e instanceof Error ? e.message : 'request failed'}`);
    } finally { mark(targets.map(t => t.key), false); }
  };

  const removeLegacy = async (key: string) => {
    mark([`legacy:${key}`], true); setActionError(null);
    try {
      await superadminApi.removeLegacyFeature(tenantId, key);
      setMatrix(m => m && { ...m, legacy: m.legacy.filter(l => l.feature_key !== key) });
    } catch (e: unknown) {
      setActionError(`Could not remove "${key}": ${e instanceof Error ? e.message : 'request failed'}`);
    } finally { mark([`legacy:${key}`], false); }
  };

  const openSettings = (n: TenantFeatureNode) => { setCfg({ key: n.key, name: n.name }); setRows(configToRows(n.config)); setCfgError(null); };
  const saveSettings = async () => {
    if (!cfg || !matrix) return;
    const built = rowsToConfig(rows);
    if (built.error || !built.config) { setCfgError(built.error || 'Invalid settings'); return; }
    const node = findNode(matrix, cfg.key);
    setCfgSaving(true);
    try {
      await superadminApi.updateFeature(tenantId, { feature_key: cfg.key, is_enabled: node?.is_enabled ?? false, config: built.config });
      setMatrix(m => m && applyChange(m, { [cfg.key]: { config: built.config } }));
      setCfg(null);
    } catch (e: unknown) { setCfgError(e instanceof Error ? e.message : 'Could not save the settings'); }
    finally { setCfgSaving(false); }
  };

  const q = search.trim().toLowerCase();
  const matches = (n: TenantFeatureNode) => !q || n.name.toLowerCase().includes(q) || n.key.toLowerCase().includes(q) || (n.description || '').toLowerCase().includes(q);
  const visibleModules = useMemo(() => {
    if (!matrix) return [];
    return matrix.modules.filter(m => matches(m) || (m.children || []).some(matches));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matrix, q]);
  const visibleCustom = useMemo(() => (matrix ? matrix.custom.filter(matches) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [matrix, q]);

  if (loading) {
    return (
      <div className="space-y-3" aria-busy="true">
        <Skeleton style={{ height: 44 }} />
        {[0, 1, 2, 3].map(i => <Skeleton key={i} style={{ height: 76 }} />)}
      </div>
    );
  }
  if (loadError || !matrix) return <ErrorState title="Could not load features" message={loadError || undefined} onRetry={load} />;

  const renderSettingsBtn = (n: TenantFeatureNode) => (
    <button type="button" onClick={() => openSettings(n)} className="btn btn-ghost btn-sm" style={{ fontSize: 12 }}>
      <Settings size={12} />Settings{n.config && n.config !== '{}' ? ' •' : ''}
    </button>
  );

  const renderModule = (mod: TenantFeatureNode) => {
    const kids = (mod.children || []).filter(c => !q || matches(mod) || matches(c));
    const allKids = mod.children || [];
    const onKids = allKids.filter(c => c.is_enabled).length;
    const isCollapsed = collapsed.has(mod.key) && !q;
    const hasKids = allKids.length > 0;
    return (
      <div key={mod.key} className="panel overflow-hidden">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', background: 'var(--surface-subtle)', flexWrap: 'wrap' }}>
          {hasKids ? (
            <button type="button" className="btn btn-ghost btn-sm p-1" aria-expanded={!isCollapsed} aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} ${mod.name}`}
              onClick={() => setCollapsed(prev => { const n = new Set(prev); if (n.has(mod.key)) n.delete(mod.key); else n.add(mod.key); return n; })}>
              {isCollapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
            </button>
          ) : <span style={{ width: 26 }} />}
          <div style={{ flex: '1 1 220px', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--text-1)' }}>{mod.name}</span>
              {mod.badge && <span className="badge badge-info" style={{ fontSize: 12 }}>{mod.badge}</span>}
              <span className={`badge ${mod.effective ? 'badge-success' : 'badge-neutral'}`} style={{ fontSize: 12 }}>Effective: {mod.effective ? 'on' : 'off'}</span>
              {hasKids && <span style={{ fontSize: 12, color: 'var(--text-4)', fontFamily: 'monospace' }}>{onKids}/{allKids.length} sub-features on</span>}
            </div>
            {mod.description && <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>{mod.description}</div>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {hasKids && (
              <>
                <button type="button" className="btn btn-secondary btn-sm" style={{ fontSize: 12 }} disabled={busy.has(mod.key)} onClick={() => bulk(mod, true)}><Check size={12} />Enable all</button>
                <button type="button" className="btn btn-secondary btn-sm" style={{ fontSize: 12 }} disabled={busy.has(mod.key)}
                  onClick={() => (allKids.some(c => c.is_enabled) || mod.is_enabled) ? setDisableConfirm(mod) : bulk(mod, false)}><X size={12} />Disable all</button>
              </>
            )}
            {renderSettingsBtn(mod)}
            <Switch on={mod.is_enabled} busy={busy.has(mod.key)} label={`${mod.name} module`} onClick={() => toggle(mod)} />
          </div>
        </div>
        {hasKids && !isCollapsed && (
          <div>
            {kids.map(c => {
              const blocked = !mod.is_enabled;
              return (
                <div key={c.key} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px 10px 48px', borderTop: '1px solid var(--border)', opacity: blocked ? 0.6 : 1 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 600, fontSize: 12.5, color: 'var(--text-1)' }}>{c.name}</span>
                      {c.badge && <span className="badge badge-info" style={{ fontSize: 12 }}>{c.badge}</span>}
                    </div>
                    {c.description && <div style={{ fontSize: 12, color: 'var(--text-3)' }}>{c.description}</div>}
                    {blocked && <div style={{ fontSize: 12, color: 'var(--warning-text, var(--text-4))', marginTop: 2 }}>Off because {mod.name} is off — turn the module on to change this.</div>}
                  </div>
                  {renderSettingsBtn(c)}
                  <Switch on={blocked ? false : c.is_enabled} disabled={blocked} busy={busy.has(c.key)} label={`${c.name} enabled`}
                    title={blocked ? `Off because ${mod.name} is off` : undefined} onClick={() => toggle(c)} />
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="panel p-4" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-1)' }}>
          {matrix.totals.enabled} of {matrix.totals.total} features enabled
        </div>
        <div style={{ position: 'relative', flex: '1 1 220px', marginLeft: 'auto', maxWidth: 360 }}>
          <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-4)' }} />
          <input className="input" style={{ paddingLeft: 32 }} placeholder="Search features…" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search features" />
        </div>
      </div>

      {actionError && (
        <div role="alert" className="panel p-2.5" style={{ background: 'var(--error-bg)', borderColor: 'var(--error-border)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <AlertCircle size={13} style={{ color: 'var(--error-text)', flexShrink: 0 }} />
          <span style={{ fontSize: 12, color: 'var(--error-text)', flex: 1 }}>{actionError}</span>
          <button type="button" className="btn btn-ghost btn-sm p-1" aria-label="Dismiss" onClick={() => setActionError(null)}><X size={13} /></button>
        </div>
      )}

      {visibleModules.length === 0 && visibleCustom.length === 0 && (
        <div className="panel p-6" style={{ textAlign: 'center', fontSize: 13, color: 'var(--text-3)' }}>No features match “{search}”.</div>
      )}
      {visibleModules.map(renderModule)}

      {visibleCustom.length > 0 && (
        <div className="panel overflow-hidden">
          <div style={{ padding: '12px 16px', background: 'var(--surface-subtle)', fontWeight: 700, fontSize: 13, color: 'var(--text-1)' }}>
            Custom features
            <div style={{ fontWeight: 400, fontSize: 12, color: 'var(--text-3)' }}>Operator-defined catalog entries.</div>
          </div>
          {visibleCustom.map(n => (
            <div key={n.key} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', borderTop: '1px solid var(--border)' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <span style={{ fontWeight: 600, fontSize: 12.5, color: 'var(--text-1)' }}>{n.name}</span>
                {n.badge && <span className="badge badge-info" style={{ fontSize: 12, marginLeft: 6 }}>{n.badge}</span>}
                {n.description && <div style={{ fontSize: 12, color: 'var(--text-3)' }}>{n.description}</div>}
                <div style={{ fontSize: 12, fontFamily: 'monospace', color: 'var(--text-4)' }}>{n.key}</div>
              </div>
              {renderSettingsBtn(n)}
              <Switch on={n.is_enabled} busy={busy.has(n.key)} label={`${n.name} enabled`} onClick={() => toggle(n)} />
            </div>
          ))}
        </div>
      )}

      {matrix.legacy.length > 0 && (
        <div className="panel overflow-hidden">
          <button type="button" onClick={() => setLegacyOpen(o => !o)} aria-expanded={legacyOpen}
            style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '12px 16px', background: 'var(--surface-subtle)', border: 'none', cursor: 'pointer', textAlign: 'left', fontWeight: 700, fontSize: 13, color: 'var(--text-1)' }}>
            {legacyOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}Legacy flags ({matrix.legacy.length})
          </button>
          {legacyOpen && (
            <div>
              <div style={{ padding: '10px 16px', fontSize: 12, color: 'var(--text-3)' }}>These flags no longer map to anything and have no effect.</div>
              {matrix.legacy.map(l => (
                <div key={l.feature_key} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 16px', borderTop: '1px solid var(--border)' }}>
                  <span style={{ flex: 1, fontFamily: 'monospace', fontSize: 12, color: 'var(--text-2)' }}>{l.feature_key}</span>
                  <span className={`badge ${l.is_enabled ? 'badge-success' : 'badge-neutral'}`} style={{ fontSize: 12 }}>{l.is_enabled ? 'on' : 'off'}</span>
                  <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--error-text)' }} disabled={busy.has(`legacy:${l.feature_key}`)} onClick={() => removeLegacy(l.feature_key)}>
                    <Trash2 size={12} />Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        open={!!disableConfirm}
        title="Disable module"
        description={disableConfirm ? `Disable "${disableConfirm.name}" and its ${(disableConfirm.children || []).filter(c => c.is_enabled).length} enabled sub-features for this tenant? This changes live access immediately.` : ''}
        confirmLabel="Disable all"
        confirmVariant="danger"
        onConfirm={() => { const m = disableConfirm; setDisableConfirm(null); if (m) bulk(m, false); }}
        onCancel={() => setDisableConfirm(null)}
      />

      {cfg && createPortal(
        <div style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
          onClick={e => { if (e.target === e.currentTarget) setCfg(null); }}>
          <div role="dialog" aria-modal="true" aria-label="Feature settings" className="panel p-6 w-full max-w-xl shadow-xl space-y-4" style={{ maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 14 }}>
              <div>
                <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-1)' }}>Feature settings</h3>
                <p style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 3 }}>Feature: <strong style={{ color: 'var(--text-1)' }}>{cfg.name}</strong></p>
              </div>
              <button onClick={() => setCfg(null)} className="btn btn-ghost btn-sm p-1.5" aria-label="Close"><X size={14} /></button>
            </div>
            <div>
              <div style={{ fontSize: 12, color: 'var(--text-3)', marginBottom: 10 }}>Optional per-tenant settings for this feature, such as a limit or a switch. Leave empty to use the platform defaults.</div>
              {rows.length === 0 && <div style={{ fontSize: 12, color: 'var(--text-4)', padding: '10px 0' }}>No custom settings yet.</div>}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {rows.map(r => (
                  <div key={r.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.2fr) 110px minmax(0,1.2fr) 32px', gap: 8, alignItems: 'center' }}>
                    <input className="input" aria-label="Setting name" placeholder="Setting name" value={r.name}
                      onChange={e => { setCfgError(null); setRows(rs => rs.map(x => x.id === r.id ? { ...x, name: e.target.value } : x)); }} />
                    <select className="input" aria-label="Value type" value={r.type}
                      onChange={e => { const type = e.target.value as SettingType; setRows(rs => rs.map(x => x.id === r.id ? { ...x, type, value: type === 'toggle' ? 'false' : '' } : x)); }}>
                      <option value="text">Text</option><option value="number">Number</option><option value="toggle">On / Off</option>
                    </select>
                    {r.type === 'toggle' ? (
                      <select className="input" aria-label="Value" value={r.value} onChange={e => setRows(rs => rs.map(x => x.id === r.id ? { ...x, value: e.target.value } : x))}>
                        <option value="true">On</option><option value="false">Off</option>
                      </select>
                    ) : (
                      <input className="input" aria-label="Value" type={r.type === 'number' ? 'number' : 'text'} placeholder={r.type === 'number' ? '0' : 'Value'} value={r.value}
                        onChange={e => { setCfgError(null); setRows(rs => rs.map(x => x.id === r.id ? { ...x, value: e.target.value } : x)); }} />
                    )}
                    <button type="button" className="btn btn-ghost btn-sm p-1.5" aria-label="Remove setting" onClick={() => setRows(rs => rs.filter(x => x.id !== r.id))}><Trash2 size={13} /></button>
                  </div>
                ))}
              </div>
              <button type="button" className="btn btn-secondary btn-sm" style={{ marginTop: 10 }}
                onClick={() => setRows(rs => [...rs, { id: ++settingRowSeq, name: '', type: 'text', value: '' }])}><Plus size={13} />Add setting</button>
              {cfgError && (
                <div className="panel p-2.5 mt-2" style={{ background: 'var(--error-bg)', borderColor: 'var(--error-border)', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <AlertCircle size={13} style={{ color: 'var(--error-text)', flexShrink: 0 }} />
                  <span style={{ fontSize: 12, color: 'var(--error-text)' }}>{cfgError}</span>
                </div>
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              <button type="button" onClick={() => setCfg(null)} className="btn btn-secondary">Cancel</button>
              <button type="button" onClick={saveSettings} disabled={cfgSaving} className="btn btn-primary">
                {cfgSaving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}{cfgSaving ? 'Saving…' : 'Save settings'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
