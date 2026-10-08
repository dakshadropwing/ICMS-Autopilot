'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  deliveryPartnersApi,
  pricingAdminApi,
  DeliveryPartner,
  PartnerZone,
  PartnerRateSlab,
  ImportResult,
} from '@/lib/api';
import {
  Truck, Upload, Plus, RefreshCw, Layers, Sliders, FileSpreadsheet,
  CheckCircle2, AlertTriangle, Loader2, Trash2, Edit2, Check, X, Calculator
} from 'lucide-react';
import PortalModal from './PortalModal';
import SystemDefaultsStrip from './pricing/SystemDefaultsStrip';
import RatesAndZonesPanel from './pricing/RatesAndZonesPanel';
import PricingRulesPanel, { PricingRulesChip } from './pricing/PricingRulesPanel';
import ImportPanel from './pricing/ImportPanel';
import LiveRateTestBench from './pricing/LiveRateTestBench';

export type PricingTab = 'rates' | 'rules' | 'import';

interface VendorPricingMasterSectionProps {
  initialTab?: PricingTab;
  initialChip?: PricingRulesChip;
}

export default function VendorPricingMasterSection({
  initialTab = 'rates',
  initialChip = 'surcharges',
}: VendorPricingMasterSectionProps) {
  // Partners state
  const [partners, setPartners] = useState<DeliveryPartner[]>([]);
  const [activePartnerCode, setActivePartnerCode] = useState<string>('');
  const [loadingPartners, setLoadingPartners] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Top-level tabs & rules chip
  const [activeTab, setActiveTab] = useState<PricingTab>(initialTab);
  const [activeRulesChip, setActiveRulesChip] = useState<PricingRulesChip>(initialChip);
  const [isBenchOpen, setIsBenchOpen] = useState(false);

  // Global pricing configuration
  const [globalConfig, setGlobalConfig] = useState<Record<string, any>>({
    gst_percentage: 18,
    margin_percentage: 22,
  });

  // Active Partner Data (Zones, Slabs)
  const [zones, setZones] = useState<PartnerZone[]>([]);
  const [slabs, setSlabs] = useState<PartnerRateSlab[]>([]);
  const [loadingTables, setLoadingTables] = useState(false);

  // Modals state
  const [showAddVendorModal, setShowAddVendorModal] = useState(false);
  const [newVendorCode, setNewVendorCode] = useState('');
  const [newVendorName, setNewVendorName] = useState('');
  const [newVendorMode, setNewVendorMode] = useState<'RATE_CARD' | 'DERIVED'>('RATE_CARD');
  const [creatingVendor, setCreatingVendor] = useState(false);

  const [showEditVendorModal, setShowEditVendorModal] = useState(false);
  const [editVendorName, setEditVendorName] = useState('');
  const [editVendorMode, setEditVendorMode] = useState<'RATE_CARD' | 'DERIVED'>('RATE_CARD');
  const [editVendorRef, setEditVendorRef] = useState('');
  const [updatingVendor, setUpdatingVendor] = useState(false);

  const [showDeleteVendorModal, setShowDeleteVendorModal] = useState(false);
  const [deletingVendor, setDeletingVendor] = useState(false);

  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadPartnerCode, setUploadPartnerCode] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadingRateCard, setUploadingRateCard] = useState(false);
  const [uploadModalResult, setUploadModalResult] = useState<ImportResult | null>(null);
  const [uploadModalError, setUploadModalError] = useState<string | null>(null);

  // Load Partners and Global Config
  const loadInitialData = useCallback(async () => {
    setLoadingPartners(true);
    setError(null);
    try {
      const [partnerList, gConfig] = await Promise.all([
        deliveryPartnersApi.list(),
        pricingAdminApi.getConfig().catch(() => ({ gst_percentage: 18, margin_percentage: 22 })),
      ]);

      setPartners(partnerList || []);
      setGlobalConfig(gConfig || { gst_percentage: 18, margin_percentage: 22 });

      if (partnerList && partnerList.length > 0) {
        if (!activePartnerCode || !partnerList.some((p) => p.code === activePartnerCode)) {
          setActivePartnerCode(partnerList[0].code);
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to fetch vendor delivery partners.');
    } finally {
      setLoadingPartners(false);
    }
  }, [activePartnerCode]);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  // Active Partner Object
  const activePartner = partners.find((p) => p.code === activePartnerCode) || partners[0] || null;

  // Load Tables for Active Partner
  const loadPartnerTables = useCallback(async () => {
    if (!activePartnerCode) return;
    setLoadingTables(true);
    try {
      const [z, s] = await Promise.all([
        deliveryPartnersApi.listZones(activePartnerCode, { limit: 150 }),
        deliveryPartnersApi.listSlabs(activePartnerCode, { limit: 250 }),
      ]);
      setZones(z.rows || []);
      setSlabs(s.rows || []);
    } catch {
      // silent
    } finally {
      setLoadingTables(false);
    }
  }, [activePartnerCode]);

  useEffect(() => {
    loadPartnerTables();
  }, [loadPartnerTables]);

  // Handle Vendor Switch
  const handleVendorSelect = (code: string) => {
    setActivePartnerCode(code);
  };

  // Add Vendor
  const handleCreateVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVendorCode.trim() || !newVendorName.trim()) return;
    setCreatingVendor(true);
    try {
      const code = newVendorCode.trim().toUpperCase();
      await deliveryPartnersApi.create(code, newVendorName.trim(), newVendorMode);
      setShowAddVendorModal(false);
      setNewVendorCode('');
      setNewVendorName('');
      await loadInitialData();
      setActivePartnerCode(code);
    } catch (err: any) {
      alert(`Failed to add vendor: ${err?.message || 'Unknown error'}`);
    } finally {
      setCreatingVendor(false);
    }
  };

  // Edit Vendor
  const handleUpdateVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePartner) return;
    setUpdatingVendor(true);
    try {
      await deliveryPartnersApi.update(activePartner.code, {
        name: editVendorName.trim(),
        pricing_mode: editVendorMode,
        derived_reference: editVendorMode === 'DERIVED' ? editVendorRef.trim() : undefined,
      });
      setShowEditVendorModal(false);
      await loadInitialData();
    } catch (err: any) {
      alert(`Failed to update vendor: ${err?.message || 'Unknown error'}`);
    } finally {
      setUpdatingVendor(false);
    }
  };

  // Delete Vendor
  const handleDeleteVendor = async () => {
    if (!activePartner) return;
    setDeletingVendor(true);
    try {
      await deliveryPartnersApi.delete(activePartner.code);
      setShowDeleteVendorModal(false);
      const remaining = partners.filter((p) => p.code !== activePartner.code);
      setPartners(remaining);
      if (remaining.length > 0) {
        setActivePartnerCode(remaining[0].code);
      }
      await loadInitialData();
    } catch (err: any) {
      alert(`Failed to delete vendor: ${err?.message || 'Unknown error'}`);
    } finally {
      setDeletingVendor(false);
    }
  };

  // Toggle Vendor Active
  const handleToggleVendorActive = async (checked: boolean) => {
    if (!activePartner) return;
    try {
      await deliveryPartnersApi.update(activePartner.code, { is_active: checked });
      setPartners((prev) =>
        prev.map((p) => (p.code === activePartner.code ? { ...p, is_active: checked } : p))
      );
    } catch (err: any) {
      alert(`Failed to update status: ${err?.message || 'Unknown error'}`);
    }
  };

  // Modal Rate Card Upload — quick path: analyze with AWS Textract and commit
  // using its top suggested column mapping for the first detected table,
  // with no manual mapping-confirmation step (that's what the full Import
  // tab wizard is for; this modal is the fast "just upload it" shortcut).
  const handleModalUpload = async (dryRun: boolean) => {
    if (!uploadFile || !uploadPartnerCode) return;
    setUploadingRateCard(true);
    setUploadModalError(null);
    setUploadModalResult(null);
    try {
      const preview = await deliveryPartnersApi.previewRateCardImport(uploadPartnerCode, uploadFile);
      const table = preview.tables[0];
      if (!table) throw new Error('No tables were detected in this file.');
      const res = await deliveryPartnersApi.commitRateCardImport(uploadPartnerCode, {
        import_token: preview.import_token,
        table_index: table.table_index,
        header_row_index: table.header_row_index,
        column_mapping: table.suggested_mapping,
        dry_run: dryRun,
      });
      setUploadModalResult(res);
      if (!dryRun) {
        await loadPartnerTables();
        await loadInitialData();
      }
    } catch (err: any) {
      setUploadModalError(err?.message || 'Upload failed. Check format.');
    } finally {
      setUploadingRateCard(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 max-w-[1440px] mx-auto pb-8">
      {/* ── Compact Header Row ── */}
      <div className="flex items-center justify-between gap-3 pt-1 pb-1">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[var(--brand-hover)] text-white flex items-center justify-center font-bold text-sm shadow-xs">
            %
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-tight flex items-center gap-2">
              Pricing Console
              <span className="text-xs sm:text-sm font-normal text-slate-500 dark:text-slate-400">
                — {partners.length} vendors · pick a vendor, then a tab
              </span>
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-none flex-wrap sm:flex-nowrap">
          {/* Rate Calculator Modal Trigger */}
          <button
            onClick={() => setIsBenchOpen(true)}
            className="px-3 py-2 bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100 text-[var(--brand-hover)] border border-[var(--brand-hover)] rounded-lg text-xs sm:text-sm font-bold transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer"
            title="Open Live Rate Calculator Bench"
          >
            <Calculator size={15} className="text-emerald-700 dark:text-emerald-300" />
            <span>Rate Calculator</span>
          </button>

          <button
            onClick={() => {
              setUploadPartnerCode(activePartner?.code || partners[0]?.code || 'DHL');
              setUploadFile(null);
              setUploadModalResult(null);
              setUploadModalError(null);
              setShowUploadModal(true);
            }}
            className="px-3 py-2 bg-white dark:bg-[var(--bg-card)] hover:bg-slate-50/5 dark:hover:bg-white text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-white/10 rounded-lg text-xs sm:text-sm font-semibold transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer"
          >
            <Upload size={14} className="text-slate-500 dark:text-slate-400" />
            <span>Upload Rate Card</span>
          </button>
          <button
            onClick={() => setShowAddVendorModal(true)}
            className="px-3 py-2 bg-[var(--brand-hover)] hover:bg-[#143a1a] text-white rounded-lg text-xs sm:text-sm font-bold transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={14} />
            <span>Add Vendor</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 p-3 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2">
          <AlertTriangle size={16} />
          <span>{error}</span>
          <button onClick={() => setError(null)} className="ml-auto text-current opacity-60 hover:opacity-100 font-bold">×</button>
        </div>
      )}

      {/* ── 1. Vendor Selector Row ────────────────────────────────────────── */}
      <div className="premium-bezel px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          {/* Vendor Dropdown */}
          <div className="relative min-w-[240px]">
            <select
              value={activePartnerCode}
              onChange={(e) => handleVendorSelect(e.target.value)}
              className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 hover:border-slate-300/20 dark:hover:border-white text-slate-900 dark:text-white font-bold text-sm px-3 py-2 rounded-lg focus:bg-white dark:focus:bg-white/10 focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/20 cursor-pointer transition-all"
            >
              {partners.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name} ({p.code})
                </option>
              ))}
            </select>
          </div>

          {/* Vendor Code Badge */}
          {activePartner && (
            <span className="px-2.5 py-1 rounded text-xs font-mono font-bold tracking-wider uppercase bg-emerald-50 dark:bg-emerald-500/10 text-[var(--brand-hover)] border border-[var(--brand-hover)]">
              {activePartner.code}
            </span>
          )}

          {/* Status Indicator Dot & Text */}
          {activePartner && (
            <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  activePartner.is_active ? 'bg-emerald-500 ring-2 ring-emerald-200' : 'bg-rose-500 ring-2 ring-rose-200'
                }`}
              />
              <span className="font-semibold text-slate-700 dark:text-slate-300 text-xs sm:text-sm">
                {activePartner.is_active ? 'Active in engine' : 'Disabled in engine'}
              </span>
            </div>
          )}

          {/* Active in Engine Checkbox */}
          {activePartner && (
            <label className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-white/5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={activePartner.is_active}
                onChange={(e) => handleToggleVendorActive(e.target.checked)}
                className="rounded text-[var(--brand-hover)] focus:ring-[var(--brand-hover)]"
              />
              <span className="text-xs sm:text-sm font-medium">Enabled</span>
            </label>
          )}
        </div>

        {/* Vendor Actions Toolbar */}
        {activePartner && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setEditVendorName(activePartner.name);
                setEditVendorMode(activePartner.pricing_mode || 'RATE_CARD');
                setEditVendorRef(activePartner.derived_reference || '');
                setShowEditVendorModal(true);
              }}
              className="px-2.5 py-1.5 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-white/5 hover:bg-slate-200/10 dark:hover:bg-white rounded-lg transition-all cursor-pointer flex items-center gap-1.5"
            >
              <Edit2 size={13} />
              <span>Edit Details</span>
            </button>

            <button
              onClick={() => setShowDeleteVendorModal(true)}
              className="px-2.5 py-1.5 text-xs sm:text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 rounded-lg transition-all cursor-pointer flex items-center gap-1.5"
            >
              <Trash2 size={13} />
              <span>Delete</span>
            </button>

            <button
              onClick={() => {
                loadInitialData();
                loadPartnerTables();
              }}
              disabled={loadingPartners || loadingTables}
              className="px-2.5 py-1.5 text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100/5 dark:hover:bg-white rounded-lg transition-all cursor-pointer flex items-center gap-1.5"
              title="Refresh"
            >
              <RefreshCw size={13} className={loadingPartners || loadingTables ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          </div>
        )}
      </div>

      {/* ── 2. System Defaults Strip ──────────────────────────────────────── */}
      <SystemDefaultsStrip
        globalGst={globalConfig.gst_percentage}
        globalMargin={globalConfig.margin_percentage}
        activePartner={activePartner}
        onNavigateToChip={(chip) => {
          setActiveTab('rules');
          setActiveRulesChip(chip);
          if (chip === 'global') {
            setTimeout(() => {
              const el = document.getElementById('global-baseline-margin-input');
              if (el) {
                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                el.focus();
              }
            }, 60);
          }
        }}
      />

      {/* ── 3. Top-Level Tabs ──────────────────────────────────────────────── */}
      <div className="flex items-center gap-1.5 border-b border-slate-200 dark:border-white/10 bg-white dark:bg-[var(--bg-card)] px-3 pt-1 rounded-t-xl shadow-xs">
        {[
          { id: 'rates' as const, label: 'Rates & Zones', desc: 'slabs · zone map' },
          { id: 'rules' as const, label: 'Pricing Rules', desc: 'margin · overrides' },
          { id: 'import' as const, label: 'Import', desc: 'bulk upload' },
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2.5 text-sm sm:text-base font-bold transition-all border-b-2 flex items-center gap-2 cursor-pointer ${
                isActive
                  ? 'border-emerald-600 text-emerald-900 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 rounded-t-lg'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800:text-white hover:bg-slate-50/5 dark:hover:bg-white rounded-t-lg'
              }`}
            >
              <span>{tab.label}</span>
              <span className={`text-xs font-normal ${isActive ? 'text-emerald-700 dark:text-emerald-300 font-medium' : 'text-slate-400 dark:text-slate-500'}`}>
                {tab.desc}
              </span>
            </button>
          );
        })}
      </div>

      {/* ── 4. Main Full-Width Workspace (DOM persisted across tabs) ────── */}
      {activePartner ? (
        <div className="w-full min-w-0">
          <div className={activeTab === 'rates' ? 'block' : 'hidden'}>
            <RatesAndZonesPanel
              partner={activePartner}
              zones={zones}
              slabs={slabs}
              loading={loadingTables}
              onRefresh={loadPartnerTables}
            />
          </div>

          <div className={activeTab === 'rules' ? 'block' : 'hidden'}>
            <PricingRulesPanel
              partner={activePartner}
              globalConfig={globalConfig}
              onGlobalConfigUpdated={(updated) => setGlobalConfig(updated)}
              onPartnerUpdated={loadInitialData}
              initialChip={activeRulesChip}
            />
          </div>

          <div className={activeTab === 'import' ? 'block' : 'hidden'}>
            <ImportPanel
              partner={activePartner}
              onImportComplete={loadPartnerTables}
            />
          </div>
        </div>
      ) : (
        <div className="premium-bezel p-12 text-center">
          <Truck size={32} className="mx-auto text-slate-400 dark:text-slate-500 mb-2" />
          <p className="font-bold text-slate-800 dark:text-white text-sm">No delivery partners found.</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Create your first courier partner to configure rates and zones.</p>
          <button
            onClick={() => setShowAddVendorModal(true)}
            className="mt-4 px-4 py-2 bg-[var(--brand-hover)] text-white text-xs font-bold rounded-xl shadow-2xs"
          >
            Add New Vendor
          </button>
        </div>
      )}

      {/* ── Centered Modal for Live Rate Test Bench ──────────────────────────── */}
      {isBenchOpen && (
        <PortalModal
          isOpen={isBenchOpen}
          onClose={() => setIsBenchOpen(false)}
          maxWidth="max-w-2xl"
        >
          <div className="p-4 sm:p-5">
            <LiveRateTestBench
              partners={partners}
              activePartner={activePartner}
              globalConfig={globalConfig}
              onClose={() => setIsBenchOpen(false)}
            />
          </div>
        </PortalModal>
      )}

      {/* ── Modal: Add New Vendor ── */}
      {showAddVendorModal && (
        <PortalModal
          isOpen={showAddVendorModal}
          onClose={() => setShowAddVendorModal(false)}
          title="Add New Courier Delivery Partner"
          subtitle="Configure vendor code, display name, and pricing tariff mode"
          maxWidth="max-w-md"
        >
          <form onSubmit={handleCreateVendor} className="space-y-3.5 text-xs">
            <label className="flex flex-col gap-1 font-semibold text-slate-700 dark:text-slate-300">
              <span>Vendor Code *</span>
              <input
                type="text"
                required
                placeholder="e.g. SKYNET, DTDC, BLUEDART"
                value={newVendorCode}
                onChange={(e) => setNewVendorCode(e.target.value.toUpperCase())}
                className="premium-bezel px-3 py-2 bg-slate-50 dark:bg-white/5 font-mono uppercase font-bold text-slate-900 dark:text-white focus: focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/20"
              />
            </label>

            <label className="flex flex-col gap-1 font-semibold text-slate-700 dark:text-slate-300">
              <span>Display Name *</span>
              <input
                type="text"
                required
                placeholder="e.g. Skynet Worldwide Express"
                value={newVendorName}
                onChange={(e) => setNewVendorName(e.target.value)}
                className="premium-bezel px-3 py-2 bg-slate-50 dark:bg-white/5 font-semibold text-slate-900 dark:text-white focus: focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/20"
              />
            </label>

            <label className="flex flex-col gap-1 font-semibold text-slate-700 dark:text-slate-300">
              <span>Pricing Mode *</span>
              <select
                value={newVendorMode}
                onChange={(e) => setNewVendorMode(e.target.value as any)}
                className="premium-bezel px-3 py-2 bg-slate-50 dark:bg-white/5 font-semibold text-slate-900 dark:text-white focus: focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/20 cursor-pointer"
              >
                <option value="RATE_CARD">Dedicated Rate Card (Direct Tariffs)</option>
                <option value="DERIVED">Derived Partner (Calculated off another partner)</option>
              </select>
            </label>

            <div className="flex justify-end items-center gap-2 pt-3 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setShowAddVendorModal(false)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-slate-200/10 dark:hover:bg-white text-slate-700 dark:text-slate-300 font-semibold cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingVendor || !newVendorCode || !newVendorName}
                className="px-4 py-1.5 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white font-bold disabled:opacity-50 cursor-pointer transition-colors shadow-xs flex items-center gap-1.5"
              >
                {creatingVendor ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                <span>{creatingVendor ? 'Creating...' : 'Create Vendor'}</span>
              </button>
            </div>
          </form>
        </PortalModal>
      )}

      {/* ── Modal: Edit Vendor Details ── */}
      {showEditVendorModal && activePartner && (
        <PortalModal
          isOpen={showEditVendorModal}
          onClose={() => setShowEditVendorModal(false)}
          title={`Edit Details for ${activePartner.code}`}
          subtitle={`Update configuration settings for ${activePartner.name}`}
          maxWidth="max-w-md"
        >
          <form onSubmit={handleUpdateVendor} className="space-y-3.5 text-xs">
            <label className="flex flex-col gap-1 font-semibold text-slate-700 dark:text-slate-300">
              <span>Display Name</span>
              <input
                type="text"
                required
                value={editVendorName}
                onChange={(e) => setEditVendorName(e.target.value)}
                className="premium-bezel px-3 py-2 bg-slate-50 dark:bg-white/5 font-semibold text-slate-900 dark:text-white focus: focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/20"
              />
            </label>

            <label className="flex flex-col gap-1 font-semibold text-slate-700 dark:text-slate-300">
              <span>Pricing Mode</span>
              <select
                value={editVendorMode}
                onChange={(e) => setEditVendorMode(e.target.value as any)}
                className="premium-bezel px-3 py-2 bg-slate-50 dark:bg-white/5 font-semibold text-slate-900 dark:text-white focus: focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/20 cursor-pointer"
              >
                <option value="RATE_CARD">Own Rate Card</option>
                <option value="DERIVED">Derived off reference vendor</option>
              </select>
            </label>

            {editVendorMode === 'DERIVED' && (
              <label className="flex flex-col gap-1 font-semibold text-slate-700 dark:text-slate-300">
                <span>Reference Vendor Code</span>
                <input
                  type="text"
                  placeholder="e.g. DHL"
                  value={editVendorRef}
                  onChange={(e) => setEditVendorRef(e.target.value.toUpperCase())}
                  className="premium-bezel px-3 py-2 bg-slate-50 dark:bg-white/5 font-mono uppercase text-slate-900 dark:text-white focus: focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/20"
                />
              </label>
            )}

            <div className="flex justify-end items-center gap-2 pt-3 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setShowEditVendorModal(false)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-slate-200/10 dark:hover:bg-white text-slate-700 dark:text-slate-300 font-semibold cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={updatingVendor || !editVendorName}
                className="px-4 py-1.5 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white font-bold disabled:opacity-50 cursor-pointer transition-colors shadow-xs flex items-center gap-1.5"
              >
                {updatingVendor ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                <span>{updatingVendor ? 'Saving...' : 'Save Details'}</span>
              </button>
            </div>
          </form>
        </PortalModal>
      )}

      {/* ── Modal: Delete Vendor ── */}
      {showDeleteVendorModal && activePartner && (
        <PortalModal
          isOpen={showDeleteVendorModal}
          onClose={() => setShowDeleteVendorModal(false)}
          title={`Delete ${activePartner.name}?`}
          subtitle={`Permanent deletion of vendor ${activePartner.code}`}
          maxWidth="max-w-sm"
        >
          <div className="space-y-4 text-xs">
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              Are you sure you want to delete <strong>{activePartner.name} ({activePartner.code})</strong>? This will permanently remove all associated zone mappings, rate slabs, and surcharge rules. This action cannot be undone.
            </p>
            <div className="flex justify-end items-center gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setShowDeleteVendorModal(false)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-slate-200/10 dark:hover:bg-white text-slate-700 dark:text-slate-300 font-semibold cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingVendor}
                onClick={handleDeleteVendor}
                className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-50 cursor-pointer transition-colors shadow-xs flex items-center gap-1.5"
              >
                {deletingVendor ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                <span>{deletingVendor ? 'Deleting...' : 'Yes, Delete'}</span>
              </button>
            </div>
          </div>
        </PortalModal>
      )}

      {/* ── Modal: Upload Rate Card from PC ── */}
      {showUploadModal && (
        <PortalModal
          isOpen={showUploadModal}
          onClose={() => setShowUploadModal(false)}
          title="Upload Rate Card from Computer"
          subtitle="Bulk import partner tariff sheets via Excel (.xlsx), CSV, or PDF"
          maxWidth="max-w-lg"
        >
          <div className="space-y-4 text-xs">
            <label className="flex flex-col gap-1 font-semibold text-slate-700 dark:text-slate-300">
              <span>Target Delivery Partner</span>
              <select
                value={uploadPartnerCode}
                onChange={(e) => setUploadPartnerCode(e.target.value)}
                className="premium-bezel px-3 py-2 bg-slate-50 dark:bg-white/5 font-bold text-slate-900 dark:text-white focus: focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/20 cursor-pointer"
              >
                {partners.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </select>
            </label>

            <div
              onClick={() => document.getElementById('modal-rate-file-input')?.click()}
              className="border-2 border-dashed border-slate-300 dark:border-white/15 hover:border-emerald-600 rounded-xl p-6 text-center cursor-pointer bg-slate-50 dark:bg-white/5 hover:bg-emerald-50/20 transition-all"
            >
              <input
                id="modal-rate-file-input"
                type="file"
                accept=".xlsx,.xls,.csv,.pdf"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    setUploadFile(e.target.files[0]);
                    setUploadModalError(null);
                    setUploadModalResult(null);
                  }
                }}
              />
              <Upload size={24} className="mx-auto text-slate-400 dark:text-slate-500 mb-2" />
              {uploadFile ? (
                <div>
                  <p className="font-bold text-slate-900 dark:text-white">{uploadFile.name}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{(uploadFile.size / 1024).toFixed(1)} KB · Click to change file</p>
                </div>
              ) : (
                <div>
                  <p className="font-semibold text-slate-800 dark:text-white">Click to choose file (.xlsx, .csv, .pdf)</p>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">Standard rate sheet or tariff card format</p>
                </div>
              )}
            </div>

            {uploadModalError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-500/10 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 rounded-xl font-medium flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0 text-rose-600 dark:text-rose-400" />
                <span>{uploadModalError}</span>
              </div>
            )}

            {uploadModalResult && (
              <div className="p-3.5 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-900 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 rounded-xl space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <CheckCircle2 size={15} className="text-emerald-700 dark:text-emerald-300" />
                  <span>{uploadModalResult.dry_run ? 'Dry Run Successful (0 DB writes)' : 'Import Committed Successfully!'}</span>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  Processed {uploadModalResult.zones_found ?? uploadModalResult.zones_imported ?? (uploadModalResult as any).zones_parsed ?? 0} zones · {uploadModalResult.slabs_found ?? uploadModalResult.slabs_imported ?? (uploadModalResult as any).slabs_parsed ?? 0} slabs
                </div>
              </div>
            )}

            <div className="flex justify-between items-center pt-3 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-slate-200/10 dark:hover:bg-white text-slate-700 dark:text-slate-300 font-semibold cursor-pointer transition-colors"
              >
                Close
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={uploadingRateCard || !uploadFile}
                  onClick={() => handleModalUpload(true)}
                  className="premium-bezel px-3.5 py-1.5 hover:bg-slate-50/5 dark:hover:bg-white font-bold text-slate-700 dark:text-slate-300 disabled:opacity-50 cursor-pointer transition-colors flex items-center gap-1.5"
                >
                  {uploadingRateCard ? <Loader2 size={13} className="animate-spin" /> : null}
                  <span>{uploadingRateCard ? 'Processing...' : 'Dry-Run Test'}</span>
                </button>
                <button
                  type="button"
                  disabled={uploadingRateCard || !uploadFile}
                  onClick={() => handleModalUpload(false)}
                  className="px-4 py-1.5 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white font-bold disabled:opacity-50 cursor-pointer transition-colors shadow-xs flex items-center gap-1.5"
                >
                  {uploadingRateCard ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                  <span>{uploadingRateCard ? 'Uploading...' : 'Commit to DB'}</span>
                </button>
              </div>
            </div>
          </div>
        </PortalModal>
      )}
    </div>
  );
}
