'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { deliveryPartnersApi, DestinationLaneRow, LaneCountryRow, LaneRateRow } from '@/lib/api';
import PageIntro from '../../components/PageIntro';
import {
  Map, Plus, Trash2, Search, Loader2, CheckCircle2, AlertTriangle,
  RefreshCw, ChevronRight, ChevronDown, X, Check, Globe, Weight, Layers,
} from 'lucide-react';

export default function LaneRatesPage() {
  const [lanes, setLanes] = useState<DestinationLaneRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [expandedLane, setExpandedLane] = useState<string | null>(null);
  const [laneCountries, setLaneCountries] = useState<Record<string, LaneCountryRow[]>>({});
  const [laneSlabs, setLaneSlabs] = useState<Record<string, LaneRateRow[]>>({});
  const [laneTab, setLaneTab] = useState<Record<string, 'countries' | 'slabs'>>({});

  // Add Lane form
  const [showAddLane, setShowAddLane] = useState(false);
  const [newLane, setNewLane] = useState({ code: '', name: '', carrier: '', service_name: '', transit_days: '', default_zone: '' });
  const [savingLane, setSavingLane] = useState(false);

  // Add Country form
  const [addCountryLane, setAddCountryLane] = useState<string | null>(null);
  const [newCountry, setNewCountry] = useState('');
  const [savingCountry, setSavingCountry] = useState(false);

  // Add Slab form
  const [addSlabLane, setAddSlabLane] = useState<string | null>(null);
  const [newSlab, setNewSlab] = useState({ zone: 'DEFAULT', upto_weight_kg: '', rate_per_kg: '' });
  const [savingSlab, setSavingSlab] = useState(false);

  // Delete
  const [deleteLaneId, setDeleteLaneId] = useState<number | null>(null);
  const [deleteCountryId, setDeleteCountryId] = useState<number | null>(null);
  const [deleteSlabId, setDeleteSlabId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadLanes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await deliveryPartnersApi.listLanes({ limit: 200 });
      setLanes(res.rows);
    } catch {
      setMsg({ type: 'error', text: 'Failed to load lanes.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadLanes(); }, [loadLanes]);

  const toggleLane = async (code: string) => {
    if (expandedLane === code) { setExpandedLane(null); return; }
    setExpandedLane(code);
    if (!laneCountries[code]) {
      try {
        const [countries, slabs] = await Promise.all([
          deliveryPartnersApi.listLaneCountries(code),
          deliveryPartnersApi.listLaneSlabs(code),
        ]);
        setLaneCountries(p => ({ ...p, [code]: countries }));
        setLaneSlabs(p => ({ ...p, [code]: slabs }));
      } catch { /* silent */ }
    }
    setLaneTab(p => ({ ...p, [code]: p[code] || 'countries' }));
  };

  const refreshLane = async (code: string) => {
    try {
      const [countries, slabs] = await Promise.all([
        deliveryPartnersApi.listLaneCountries(code),
        deliveryPartnersApi.listLaneSlabs(code),
      ]);
      setLaneCountries(p => ({ ...p, [code]: countries }));
      setLaneSlabs(p => ({ ...p, [code]: slabs }));
    } catch { /* silent */ }
  };

  const handleAddLane = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLane.code || !newLane.name) return;
    setSavingLane(true);
    try {
      await deliveryPartnersApi.createLane({
        code: newLane.code.toUpperCase(),
        name: newLane.name,
        carrier: newLane.carrier || undefined,
        service_name: newLane.service_name || undefined,
        transit_days: newLane.transit_days || undefined,
        default_zone: newLane.default_zone || undefined,
      });
      setMsg({ type: 'success', text: `Lane ${newLane.code} created.` });
      setShowAddLane(false);
      setNewLane({ code: '', name: '', carrier: '', service_name: '', transit_days: '', default_zone: '' });
      await loadLanes();
    } catch {
      setMsg({ type: 'error', text: 'Failed to create lane.' });
    } finally {
      setSavingLane(false);
    }
  };

  const handleDeleteLane = async (id: number) => {
    setDeleting(true);
    try {
      await deliveryPartnersApi.deleteLane(id);
      setMsg({ type: 'success', text: 'Lane deleted.' });
      setDeleteLaneId(null);
      await loadLanes();
    } catch {
      setMsg({ type: 'error', text: 'Failed to delete.' });
    } finally {
      setDeleting(false);
    }
  };

  const handleAddCountry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addCountryLane || !newCountry) return;
    setSavingCountry(true);
    try {
      await deliveryPartnersApi.createLaneCountry(addCountryLane, newCountry.trim().toLowerCase());
      setNewCountry('');
      setAddCountryLane(null);
      await refreshLane(addCountryLane);
      setMsg({ type: 'success', text: 'Country added.' });
    } catch {
      setMsg({ type: 'error', text: 'Failed to add country.' });
    } finally {
      setSavingCountry(false);
    }
  };

  const handleDeleteCountry = async (id: number, laneCode: string) => {
    setDeleting(true);
    try {
      await deliveryPartnersApi.deleteLaneCountry(id);
      setDeleteCountryId(null);
      await refreshLane(laneCode);
      setMsg({ type: 'success', text: 'Country removed.' });
    } catch {
      setMsg({ type: 'error', text: 'Failed to delete.' });
    } finally {
      setDeleting(false);
    }
  };

  const handleAddSlab = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addSlabLane || !newSlab.upto_weight_kg || !newSlab.rate_per_kg) return;
    setSavingSlab(true);
    try {
      await deliveryPartnersApi.createLaneSlab(addSlabLane, {
        zone: newSlab.zone || 'DEFAULT',
        upto_weight_kg: parseFloat(newSlab.upto_weight_kg),
        rate_per_kg: parseFloat(newSlab.rate_per_kg),
      });
      setNewSlab({ zone: 'DEFAULT', upto_weight_kg: '', rate_per_kg: '' });
      setAddSlabLane(null);
      await refreshLane(addSlabLane);
      setMsg({ type: 'success', text: 'Rate slab added.' });
    } catch {
      setMsg({ type: 'error', text: 'Failed to add slab.' });
    } finally {
      setSavingSlab(false);
    }
  };

  const handleDeleteSlab = async (id: number, laneCode: string) => {
    setDeleting(true);
    try {
      await deliveryPartnersApi.deleteLaneSlab(id);
      setDeleteSlabId(null);
      await refreshLane(laneCode);
      setMsg({ type: 'success', text: 'Slab deleted.' });
    } catch {
      setMsg({ type: 'error', text: 'Failed to delete.' });
    } finally {
      setDeleting(false);
    }
  };

  const filtered = lanes.filter(l =>
    !search ||
    l.code.toLowerCase().includes(search.toLowerCase()) ||
    l.name.toLowerCase().includes(search.toLowerCase()) ||
    (l.carrier || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <PageIntro
        title="Lane Rates (Legacy)"
        description="Destination lane definitions, country-to-lane mappings, and per-kg weight slab rates. Used as fallback when vendor partner rate cards are unavailable."
        icon={Map}
      />

      {/* Toolbar */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input type="text" placeholder="Search lanes..." value={search} onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20 outline-none transition-all" />
        </div>
        <button onClick={loadLanes} disabled={loading} className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 cursor-pointer">
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
        <button onClick={() => setShowAddLane(true)} className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[var(--brand-primary,#2C6E35)] rounded-xl hover:bg-[var(--brand-primary,#2C6E35)] cursor-pointer shadow-sm shadow-indigo-200">
          <Plus size={14} /> Add Lane
        </button>
      </div>

      {msg && (
        <div className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-medium border ${msg.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'}`}>
          {msg.type === 'success' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
          {msg.text}
          <button onClick={() => setMsg(null)} className="ml-auto cursor-pointer opacity-60 hover:opacity-100"><X size={13} /></button>
        </div>
      )}

      {/* Add Lane Form */}
      {showAddLane && (
        <div className="bg-white rounded-2xl border-2 border-[var(--brand-tint-border,#C6E6C9)] shadow-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-900">New Destination Lane</h3>
            <button onClick={() => setShowAddLane(false)} className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"><X size={14} /></button>
          </div>
          <form onSubmit={handleAddLane} className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            {[
              { key: 'code', label: 'Lane Code *', placeholder: 'e.g. GB, US, EU-Z1' },
              { key: 'name', label: 'Name *', placeholder: 'e.g. UK Express DPD' },
              { key: 'carrier', label: 'Carrier', placeholder: 'e.g. DHL' },
              { key: 'service_name', label: 'Service Name', placeholder: 'e.g. Express Worldwide' },
              { key: 'transit_days', label: 'Transit Days', placeholder: '3-5 Business Days' },
              { key: 'default_zone', label: 'Default Zone', placeholder: 'e.g. Zone 1' },
            ].map(f => (
              <label key={f.key} className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-slate-700">{f.label}</span>
                <input type="text" required={f.key === 'code' || f.key === 'name'}
                  value={(newLane as any)[f.key]}
                  onChange={e => setNewLane(p => ({ ...p, [f.key]: e.target.value }))}
                  placeholder={f.placeholder}
                  className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20 outline-none uppercase"
                />
              </label>
            ))}
            <div className="flex items-end gap-2 col-span-2 sm:col-span-1">
              <button type="submit" disabled={savingLane} className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[var(--brand-primary,#2C6E35)] rounded-xl hover:bg-[var(--brand-primary,#2C6E35)] disabled:opacity-50 cursor-pointer shadow-sm">
                {savingLane ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                {savingLane ? 'Creating…' : 'Create Lane'}
              </button>
              <button type="button" onClick={() => setShowAddLane(false)} className="px-3 py-2 text-sm font-semibold text-slate-600 bg-slate-100 rounded-xl cursor-pointer">Cancel</button>
            </div>
          </form>
        </div>
      )}

      {/* Lanes List */}
      {loading ? (
        <div className="flex items-center justify-center py-20"><Loader2 size={24} className="animate-spin text-[var(--brand-dark,#1A4A22)]" /></div>
      ) : (
        <div className="space-y-2">
          {filtered.length === 0 && (
            <div className="py-16 text-center bg-white rounded-2xl border border-slate-200">
              <Map size={32} className="mx-auto text-slate-300 mb-3" />
              <p className="text-sm text-slate-500">No lanes found.</p>
            </div>
          )}
          {filtered.map(lane => (
            <div key={lane.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              {/* Lane Header */}
              <div
                className="flex items-center gap-3 px-5 py-3.5 cursor-pointer hover:bg-slate-50/70 transition-colors"
                onClick={() => toggleLane(lane.code)}
              >
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  {expandedLane === lane.code ? <ChevronDown size={15} className="text-slate-400 flex-shrink-0" /> : <ChevronRight size={15} className="text-slate-400 flex-shrink-0" />}
                  <span className="font-mono font-bold text-[var(--brand-dark,#1A4A22)] text-sm bg-[var(--brand-light,#EAF5EB)] px-2 py-0.5 rounded-md border border-[var(--brand-tint-border,#C6E6C9)]">{lane.code}</span>
                  <span className="font-semibold text-slate-900 text-sm truncate">{lane.name}</span>
                  {lane.carrier && <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">{lane.carrier}</span>}
                  {lane.transit_days && <span className="text-xs text-slate-400">{lane.transit_days}</span>}
                </div>
                <div className="flex items-center gap-3 flex-shrink-0">
                  <span className="text-xs text-slate-500"><Globe size={11} className="inline mr-1" />{lane.country_count} countries</span>
                  <span className="text-xs text-slate-500"><Layers size={11} className="inline mr-1" />{lane.slab_count} slabs</span>
                  <span className={`w-1.5 h-1.5 rounded-full ${lane.is_active ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                  <button
                    onClick={e => { e.stopPropagation(); setDeleteLaneId(lane.id); }}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              {/* Lane Expanded */}
              {expandedLane === lane.code && (
                <div className="border-t border-slate-100 px-5 py-4">
                  {/* Sub-tabs */}
                  <div className="flex gap-2 mb-4">
                    {(['countries', 'slabs'] as const).map(tab => (
                      <button
                        key={tab}
                        onClick={() => setLaneTab(p => ({ ...p, [lane.code]: tab }))}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize transition-all cursor-pointer ${
                          (laneTab[lane.code] || 'countries') === tab
                            ? 'bg-[var(--brand-primary,#2C6E35)] text-white shadow-sm'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {tab === 'countries' ? `Countries (${(laneCountries[lane.code] || []).length})` : `Rate Slabs (${(laneSlabs[lane.code] || []).length})`}
                      </button>
                    ))}
                  </div>

                  {/* Countries Tab */}
                  {(laneTab[lane.code] || 'countries') === 'countries' && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap gap-1.5">
                        {(laneCountries[lane.code] || []).map(c => (
                          <span key={c.id} className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-medium border border-slate-200">
                            {c.country_name}
                            <button
                              onClick={() => setDeleteCountryId(c.id)}
                              className="p-0.5 rounded-full hover:bg-rose-100 hover:text-rose-600 cursor-pointer"
                            >
                              <X size={10} />
                            </button>
                          </span>
                        ))}
                        {(laneCountries[lane.code] || []).length === 0 && (
                          <span className="text-xs text-slate-400 italic">No countries mapped yet</span>
                        )}
                      </div>
                      {addCountryLane === lane.code ? (
                        <form onSubmit={handleAddCountry} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={newCountry}
                            onChange={e => setNewCountry(e.target.value)}
                            placeholder="Enter country name..."
                            className="flex-1 px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20 outline-none"
                            autoFocus
                          />
                          <button type="submit" disabled={savingCountry} className="px-3 py-1.5 text-xs font-semibold text-white bg-[var(--brand-primary,#2C6E35)] rounded-lg disabled:opacity-50 cursor-pointer">
                            {savingCountry ? '…' : 'Add'}
                          </button>
                          <button type="button" onClick={() => setAddCountryLane(null)} className="px-2 py-1.5 text-xs text-slate-500 bg-slate-100 rounded-lg cursor-pointer">Cancel</button>
                        </form>
                      ) : (
                        <button onClick={() => setAddCountryLane(lane.code)} className="flex items-center gap-1 text-xs text-[var(--brand-dark,#1A4A22)] font-semibold hover:text-[var(--brand-dark,#1A4A22)] cursor-pointer">
                          <Plus size={12} /> Add country
                        </button>
                      )}
                    </div>
                  )}

                  {/* Slabs Tab */}
                  {(laneTab[lane.code] || 'countries') === 'slabs' && (
                    <div className="space-y-3">
                      {(laneSlabs[lane.code] || []).length > 0 ? (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="bg-slate-50">
                                {['Zone', 'Up to (kg)', 'Rate/kg (₹)', 'Source', ''].map(h => (
                                  <th key={h} className="px-3 py-2 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">{h}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {(laneSlabs[lane.code] || []).map(s => (
                                <tr key={s.id} className="hover:bg-slate-50/70 group">
                                  <td className="px-3 py-2 font-mono text-xs font-semibold text-slate-700">{s.zone}</td>
                                  <td className="px-3 py-2 font-mono text-xs">{s.upto_weight_kg} kg</td>
                                  <td className="px-3 py-2 font-mono font-bold text-emerald-700">₹{s.rate_per_kg}</td>
                                  <td className="px-3 py-2 text-xs text-slate-400">{s.source || '—'}</td>
                                  <td className="px-3 py-2">
                                    <button
                                      onClick={() => setDeleteSlabId(s.id)}
                                      className="opacity-0 group-hover:opacity-100 p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer transition-all"
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400 italic">No rate slabs defined.</p>
                      )}
                      {addSlabLane === lane.code ? (
                        <form onSubmit={handleAddSlab} className="flex items-center gap-2 flex-wrap">
                          <input type="text" value={newSlab.zone} onChange={e => setNewSlab(p => ({ ...p, zone: e.target.value }))} placeholder="Zone (DEFAULT)" className="w-28 px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-[var(--brand-tint-border,#C6E6C9)]" />
                          <input type="number" step="0.1" required value={newSlab.upto_weight_kg} onChange={e => setNewSlab(p => ({ ...p, upto_weight_kg: e.target.value }))} placeholder="Up to kg" className="w-24 px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-[var(--brand-tint-border,#C6E6C9)]" />
                          <input type="number" step="0.01" required value={newSlab.rate_per_kg} onChange={e => setNewSlab(p => ({ ...p, rate_per_kg: e.target.value }))} placeholder="₹/kg" className="w-24 px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-[var(--brand-tint-border,#C6E6C9)]" />
                          <button type="submit" disabled={savingSlab} className="px-3 py-1.5 text-xs font-semibold text-white bg-[var(--brand-primary,#2C6E35)] rounded-lg disabled:opacity-50 cursor-pointer">{savingSlab ? '…' : 'Add'}</button>
                          <button type="button" onClick={() => setAddSlabLane(null)} className="px-2 py-1.5 text-xs text-slate-500 bg-slate-100 rounded-lg cursor-pointer">Cancel</button>
                        </form>
                      ) : (
                        <button onClick={() => setAddSlabLane(lane.code)} className="flex items-center gap-1 text-xs text-[var(--brand-dark,#1A4A22)] font-semibold hover:text-[var(--brand-dark,#1A4A22)] cursor-pointer">
                          <Plus size={12} /> Add rate slab
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Delete Lane confirm */}
      {deleteLaneId !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full mx-4">
            <h3 className="text-base font-bold text-slate-900 mb-2">Delete lane?</h3>
            <p className="text-sm text-slate-600 mb-5">All associated slabs will also be removed. This cannot be undone.</p>
            <div className="flex gap-2">
              <button onClick={() => handleDeleteLane(deleteLaneId)} disabled={deleting} className="flex-1 flex items-center justify-center gap-2 py-2 text-sm font-semibold text-white bg-rose-600 rounded-xl cursor-pointer disabled:opacity-50">
                {deleting ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />} Delete
              </button>
              <button onClick={() => setDeleteLaneId(null)} className="flex-1 py-2 text-sm font-semibold bg-slate-100 rounded-xl cursor-pointer">Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Country confirm */}
      {deleteCountryId !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full mx-4">
            <h3 className="text-base font-bold text-slate-900 mb-2">Remove country mapping?</h3>
            <div className="flex gap-2">
              <button onClick={() => expandedLane && handleDeleteCountry(deleteCountryId, expandedLane)} disabled={deleting}
                className="flex-1 flex items-center justify-center gap-2 py-2 text-sm font-semibold text-white bg-rose-600 rounded-xl cursor-pointer disabled:opacity-50">
                {deleting ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />} Remove
              </button>
              <button onClick={() => setDeleteCountryId(null)} className="flex-1 py-2 text-sm font-semibold bg-slate-100 rounded-xl cursor-pointer">Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Slab confirm */}
      {deleteSlabId !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full mx-4">
            <h3 className="text-base font-bold text-slate-900 mb-2">Delete rate slab?</h3>
            <div className="flex gap-2">
              <button onClick={() => expandedLane && handleDeleteSlab(deleteSlabId, expandedLane)} disabled={deleting}
                className="flex-1 flex items-center justify-center gap-2 py-2 text-sm font-semibold text-white bg-rose-600 rounded-xl cursor-pointer disabled:opacity-50">
                {deleting ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />} Delete
              </button>
              <button onClick={() => setDeleteSlabId(null)} className="flex-1 py-2 text-sm font-semibold bg-slate-100 rounded-xl cursor-pointer">Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
