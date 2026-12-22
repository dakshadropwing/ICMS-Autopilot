'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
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
  CheckCircle2, AlertTriangle, Loader2, Trash2, Edit2, Check, X, Calculator,
  Fuel, Download, ShieldCheck, ArrowUpRight, Activity, Percent
} from 'lucide-react';
import { Button, cn } from '@uniex/shared-ui';
import PortalModal from './PortalModal';
import SystemDefaultsStrip from './pricing/SystemDefaultsStrip';
import RatesAndZonesPanel from './pricing/RatesAndZonesPanel';
import PricingRulesPanel, { PricingRulesChip } from './pricing/PricingRulesPanel';
import ImportPanel from './pricing/ImportPanel';
import LiveRateTestBench from './pricing/LiveRateTestBench';
import RateCalculatorWorkspace from './pricing/RateCalculatorWorkspace';
import RateDirectoryPanel from './pricing/RateDirectoryPanel';
import RateSheetImporterWorkspace from './pricing/RateSheetImporterWorkspace';
import CourierLogo from '@/components/CourierLogo';
import {
  PricingKpiStrip,
  CarrierPortfolioPanel,
  AutomatedTariffHealthPanel,
  EmbeddedRateSandboxPanel,
  PricingAutomationsPanel,
  PricingKpiData,
  CARRIER_BRAND_CONFIG,
} from './pricing/PricingDashboardPanels';

export type PricingTab = 'overview' | 'calculator' | 'rates' | 'rules' | 'import';

interface VendorPricingMasterSectionProps {
  initialTab?: PricingTab;
  initialChip?: PricingRulesChip;
}

export default function VendorPricingMasterSection({
  initialTab = 'overview',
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

  // Batch Sync Fuel Modal
  const [showSyncFuelModal, setShowSyncFuelModal] = useState(false);
  const [syncFuelValue, setSyncFuelValue] = useState<number>(18.5);
  const [syncingFuel, setSyncingFuel] = useState(false);

  // Baseline Margin Adjuster Modal
  const [showMarginModal, setShowMarginModal] = useState(false);
  const [marginModalValue, setMarginModalValue] = useState<number>(22);
  const [updatingMargin, setUpdatingMargin] = useState(false);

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
  const handleToggleVendorActive = async (partner: DeliveryPartner, checked: boolean) => {
    try {
      await deliveryPartnersApi.update(partner.code, { is_active: checked });
      setPartners((prev) =>
        prev.map((p) => (p.code === partner.code ? { ...p, is_active: checked } : p))
      );
    } catch (err: any) {
      alert(`Failed to update status: ${err?.message || 'Unknown error'}`);
    }
  };

  // Quick Modal Rate Card Upload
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

  // Batch Sync Fuel Execution
  const handleExecuteBatchSyncFuel = async () => {
    setSyncingFuel(true);
    try {
      await Promise.all(
        partners.map((p) => deliveryPartnersApi.update(p.code, { fuel_percentage: syncFuelValue }))
      );
      await loadInitialData();
      setShowSyncFuelModal(false);
      alert(`Successfully synced ${syncFuelValue}% fuel surcharge across all ${partners.length} carriers!`);
    } catch (err: any) {
      alert(`Failed to batch sync fuel surcharge: ${err?.message || 'Unknown error'}`);
    } finally {
      setSyncingFuel(false);
    }
  };

  // Update Global Baseline Margin
  const handleUpdateGlobalMargin = async (e: React.FormEvent) => {
    e.preventDefault();
    setUpdatingMargin(true);
    try {
      await (pricingAdminApi.updateConfig as any)({ margin_percentage: marginModalValue });
      setGlobalConfig((prev) => ({ ...prev, margin_percentage: marginModalValue }));
      setShowMarginModal(false);
      alert(`Successfully updated baseline margin to ${marginModalValue}%!`);
    } catch (err: any) {
      alert(`Failed to update baseline margin: ${err?.message || 'Unknown error'}`);
    } finally {
      setUpdatingMargin(false);
    }
  };

  // Export Tariff Master to CSV
  const handleExportCsv = () => {
    if (!activePartner) return;
    const header = ['Type', 'Zone/Country', 'Category', 'Rate_INR', 'Basis', 'From_KG', 'Upto_KG'];
    const rows: string[][] = [];

    zones.forEach((z) => {
      rows.push(['ZONE', z.zone, 'ALL', '', '', '', '']);
    });

    slabs.forEach((s) => {
      rows.push([
        'SLAB',
        s.zone || 'DEFAULT',
        s.category || 'PARCEL',
        String(s.rate ?? s.base_rate ?? 0),
        s.rate_basis || 'FLAT',
        String(s.from_weight_kg ?? 0),
        String(s.upto_weight_kg ?? 0),
      ]);
    });

    const csvContent = [header.join(','), ...rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `${activePartner.code}_Tariff_Master_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // KPI Data Calculation
  const kpiData: PricingKpiData = useMemo(() => {
    const activeCarriers = partners.filter((p) => p.is_active).length;
    const totalCarriers = partners.length;
    const totalZones = zones.length || partners.reduce((sum, p) => sum + (p.zone_count || 0), 0);
    const totalSlabs = slabs.length || partners.reduce((sum, p) => sum + (p.slab_count || 0), 0);
    const globalMargin = globalConfig.margin_percentage ?? 22;
    const avgFuelSurcharge =
      partners.length > 0
        ? partners.reduce((sum, p) => sum + (p.fuel_percentage || 0), 0) / partners.length
        : 18.5;

    // Check critical issues
    let criticalIssues = 0;
    if (activePartner) {
      if (activePartner.pricing_mode === 'RATE_CARD' && slabs.length === 0) criticalIssues++;
      if (activePartner.pricing_mode === 'RATE_CARD' && zones.length === 0) criticalIssues++;
    }

    const healthScore = Math.max(0, 100 - criticalIssues * 25);

    return {
      activeCarriers,
      totalCarriers,
      totalZones,
      totalSlabs,
      globalMargin,
      avgFuelSurcharge,
      healthScore,
      criticalIssues,
    };
  }, [partners, zones, slabs, globalConfig, activePartner]);

  return (
    <div className="crm-smooth flex flex-col gap-6 w-full pb-16">
      {/* ── CRM-Style Header Row ── */}
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#1d5a28] to-[#2a7c39] text-white flex items-center justify-center font-bold text-sm shadow-xs">
              %
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Pricing Console
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Manage carrier shipping rates, fuel surcharges, profit margins, and calculate live quotes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            className="btn-compact"
            onClick={async () => {
              try {
                await pricingAdminApi.refreshCache();
                alert('Pricing cache successfully purged and refreshed!');
              } catch (e: any) {
                alert('Failed to refresh pricing cache: ' + e?.message);
              }
            }}
            title="Purge cached pricing configs and tariff calculations"
          >
            <RefreshCw size={14} className="mr-1.5" />
            Refresh Cache
          </Button>

          <Button
            variant={activeTab === 'calculator' ? 'primary' : 'outline'}
            className="btn-compact"
            onClick={() => setActiveTab('calculator')}
          >
            <Calculator size={14} className="mr-1.5" />
            Rate Calculator
          </Button>

          <Button
            variant="outline"
            className="btn-compact"
            onClick={() => {
              setUploadPartnerCode(activePartner?.code || partners[0]?.code || 'DHL');
              setUploadFile(null);
              setUploadModalResult(null);
              setUploadModalError(null);
              setShowUploadModal(true);
            }}
          >
            <Upload size={14} className="mr-1.5" />
            Upload Rate Card
          </Button>

          <Button
            variant="primary"
            className="btn-compact order-first sm:order-last"
            onClick={() => setShowAddVendorModal(true)}
          >
            <Plus size={14} className="mr-1.5" />
            Add Carrier
          </Button>
        </div>
      </header>

      {/* ── Visual Pricing Formula & Quick Margin Helper ── */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 sm:px-5 rounded-2xl border border-emerald-200/80 bg-gradient-to-r from-emerald-50/90 via-teal-50/60 to-emerald-50/90 dark:from-emerald-950/30 dark:via-teal-950/20 dark:to-emerald-950/30 dark:border-emerald-500/20 shadow-2xs">
        <div className="flex items-center gap-3 flex-wrap text-xs sm:text-sm">
          <span className="inline-flex items-center justify-center size-7 rounded-xl bg-emerald-600 text-white font-black text-xs shadow-xs">
            ₹
          </span>
          <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
            <span className="font-bold text-emerald-950 dark:text-emerald-200">
              Live Pricing Formula:
            </span>
            <div className="flex items-center gap-1.5 flex-wrap font-medium text-emerald-900 dark:text-emerald-300 text-xs">
              <span className="px-2 py-0.5 rounded-md bg-white/80 dark:bg-white/10 font-semibold border border-emerald-200 dark:border-white/10">Base Carrier Cost</span>
              <span className="text-emerald-600 font-bold">+</span>
              <span className="px-2 py-0.5 rounded-md bg-white/80 dark:bg-white/10 font-semibold border border-emerald-200 dark:border-white/10" title="Aviation Jet Fuel Surcharge">Fuel (~{kpiData.avgFuelSurcharge.toFixed(1)}%)</span>
              <span className="text-emerald-600 font-bold">+</span>
              <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white font-bold shadow-2xs" title="Platform Profit Margin">Profit Margin ({globalConfig.margin_percentage ?? 22}%)</span>
              <span className="text-emerald-600 font-bold">+</span>
              <span className="px-2 py-0.5 rounded-md bg-white/80 dark:bg-white/10 font-semibold border border-emerald-200 dark:border-white/10" title="Goods & Services Tax">GST ({globalConfig.gst_percentage ?? 18}%)</span>
              <span className="text-emerald-600 font-bold">=</span>
              <span className="px-2.5 py-0.5 rounded-md bg-emerald-800 text-white font-black">Customer Quote</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 ml-auto">
          <button
            type="button"
            onClick={() => {
              setMarginModalValue(globalConfig.margin_percentage ?? 22);
              setShowMarginModal(true);
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-emerald-100 text-emerald-800 dark:text-emerald-300 font-bold text-xs border border-emerald-300 dark:border-emerald-600 transition-all shadow-2xs cursor-pointer"
          >
            <Sliders size={12} />
            <span>Adjust Margin ({globalConfig.margin_percentage ?? 22}%)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('calculator')}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs transition-all shadow-xs cursor-pointer"
          >
            <Calculator size={12} />
            <span>Test a Quote</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 dark:bg-rose-500/15 border border-rose-200 text-rose-800 p-3 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2">
          <AlertTriangle size={16} />
          <span>{error}</span>
          <button onClick={() => setError(null)} className="ml-auto text-current opacity-60 hover:opacity-100 font-bold">×</button>
        </div>
      )}

      {/* ── Top-Level Navigation Tabs (High-End Pill Bar) ── */}
      <div className="flex items-center gap-1.5 p-1 bg-[var(--bg-surface-hover)] dark:bg-slate-800/60 rounded-xl border border-[var(--border-default)] overflow-x-auto shadow-2xs">
        {[
          { id: 'overview' as const, label: 'Overview & Carriers', desc: 'network · portfolio', icon: Activity, badge: `${partners.length} Carriers` },
          { id: 'calculator' as const, label: 'Rate Calculator', desc: 'live quote simulator', icon: Calculator, badge: 'Live Quotes' },
          { id: 'rates' as const, label: 'Carrier Rates & Zones', desc: 'slabs · country zones', icon: Layers, badge: `${zones.length} Zones` },
          { id: 'rules' as const, label: 'Margins & Surcharges', desc: 'fuel · GST · profit floor', icon: Sliders, badge: `${globalConfig.margin_percentage}% Margin` },
          { id: 'import' as const, label: 'Import & Export', desc: 'upload · download CSV', icon: FileSpreadsheet, badge: 'OCR / CSV' },
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap',
                isActive
                  ? 'bg-[var(--bg-card)] dark:bg-slate-900 text-[var(--brand-hover)] shadow-xs ring-1 ring-black/5 dark:ring-white/10 font-bold dark:text-emerald-300'
                  : 'text-[var(--text-subtle)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card)]/60 dark:hover:bg-[var(--bg-card)]/5'
              )}
            >
              <Icon size={14} className={isActive ? 'text-[var(--brand-hover)] dark:text-emerald-400' : 'text-[var(--text-muted)]'} />
              <span>{tab.label}</span>
              <span className={cn(
                'text-[10px] px-1.5 py-0.2 rounded-full font-mono',
                isActive
                  ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 font-bold'
                  : 'bg-slate-200/80 text-[var(--text-secondary)] dark:bg-[var(--bg-card)]/10 dark:text-[var(--text-muted)]'
              )}>
                {tab.badge}
              </span>
            </button>
          );
        })}
      </div>

      {/* ── Context Carrier Selector Ribbon (Shown on rates, rules, and import tabs) ── */}
      {activeTab !== 'overview' && activeTab !== 'calculator' && (
        <div className="flex flex-col gap-2.5 p-3.5 sm:p-4 rounded-2xl border border-[var(--border-soft)]/90 dark:border-white/10 bg-[var(--bg-card)] dark:bg-slate-900/80 shadow-xs">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0 max-w-full">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-subtle)] shrink-0 mr-0.5 flex items-center gap-1.5">
                <Truck size={14} className="text-[var(--brand-primary)]" />
                <span>Active Carrier:</span>
              </span>
              {partners.map((p) => {
                const isSelected = p.code === activePartnerCode;
                const isRateCard = p.pricing_mode !== 'DERIVED';
                const codeKey = (p.code || '').toUpperCase();
                const brand = CARRIER_BRAND_CONFIG[codeKey] || {
                  badge: isSelected
                    ? 'bg-[var(--brand-primary)] text-white font-bold'
                    : 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] dark:bg-slate-700 dark:text-slate-100 font-bold',
                  borderAccent: '',
                };

                return (
                  <button
                    key={p.code}
                    type="button"
                    onClick={() => handleVendorSelect(p.code)}
                    className={cn(
                      'group inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap border shadow-2xs',
                      isSelected
                        ? 'border-[var(--brand-primary)] bg-[color-mix(in_srgb,var(--brand-primary)_6%,white)] text-[var(--brand-hover)] dark:text-emerald-300 ring-2 ring-[var(--brand-primary)]/20 font-bold shadow-xs'
                        : 'border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] dark:bg-[var(--bg-card)]/5 text-[var(--text-secondary)] dark:text-slate-300 hover:border-[var(--border-strong)]'
                    )}
                  >
                    <span
                      className={cn(
                        'size-2 rounded-full shrink-0',
                        p.is_active ? (isSelected ? 'bg-emerald-500 animate-pulse' : 'bg-emerald-500') : 'bg-rose-500'
                      )}
                    />
                    <CourierLogo name={p.code} size={16} />
                    <span className={cn('px-1.5 py-0.2 rounded text-[10px] font-mono shrink-0', brand.badge)}>
                      {p.code}
                    </span>
                    <span className="truncate max-w-[130px] sm:max-w-[160px]">{p.name}</span>
                    <span
                      className={cn(
                        'text-[10px] px-1.5 py-0.2 rounded-full font-mono font-medium',
                        isRateCard
                          ? 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300'
                          : 'bg-purple-50 text-purple-700 dark:bg-purple-500/15 dark:text-purple-300'
                      )}
                    >
                      {isRateCard ? `${p.zone_count ?? 0}z` : `Derived (${p.derived_reference || 'REF'})`}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Carrier Action Buttons */}
            {activePartner && (
              <div className="flex items-center gap-2 ml-auto shrink-0">
                <span className={cn(
                  'text-xs font-semibold px-2.5 py-1 rounded-full border flex items-center gap-1.5',
                  activePartner.is_active
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300'
                    : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300'
                )}>
                  <span className={cn('size-1.5 rounded-full', activePartner.is_active ? 'bg-emerald-500' : 'bg-rose-500')} />
                  <span>{activePartner.is_active ? 'Live in Engine' : 'Disabled'}</span>
                </span>

                <button
                  onClick={() => {
                    setEditVendorName(activePartner.name);
                    setEditVendorMode(activePartner.pricing_mode || 'RATE_CARD');
                    setEditVendorRef(activePartner.derived_reference || '');
                    setShowEditVendorModal(true);
                  }}
                  className="px-2.5 py-1 text-xs font-semibold text-[var(--text-secondary)] dark:text-slate-300 bg-[var(--bg-surface-hover)] hover:bg-slate-200 dark:bg-slate-700/60 dark:hover:bg-slate-700 rounded-lg transition-all cursor-pointer flex items-center gap-1"
                >
                  <Edit2 size={12} />
                  <span>Edit</span>
                </button>

                <button
                  onClick={() => setShowDeleteVendorModal(true)}
                  className="px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:bg-rose-500/15 rounded-lg transition-all cursor-pointer flex items-center gap-1"
                >
                  <Trash2 size={12} />
                  <span>Delete</span>
                </button>

                <button
                  onClick={() => {
                    loadInitialData();
                    loadPartnerTables();
                  }}
                  disabled={loadingPartners || loadingTables}
                  className="px-2 py-1 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] rounded-lg transition-all cursor-pointer flex items-center gap-1"
                  title="Refresh"
                >
                  <RefreshCw size={12} className={loadingPartners || loadingTables ? 'animate-spin' : ''} />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── System Defaults Banner (shown on rates & rules tabs) ── */}
      {(activeTab === 'rates' || activeTab === 'rules') && (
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
      )}

      {/* ── 4. Main Workspaces (DOM persisted across tabs) ────── */}
      <div className="w-full min-w-0">
        {/* Tab 1: Overview & Automations (CRM Style Dashboard) */}
        <div className={activeTab === 'overview' ? 'block space-y-6' : 'hidden'}>
          {/* Executive KPI Strip */}
          <PricingKpiStrip data={kpiData} onNavigateTab={setActiveTab} />

          {/* Panels Grid */}
          <div className="@container w-full">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 @4xl:grid-cols-3">
              {/* Carrier Network Portfolio */}
              <CarrierPortfolioPanel
                partners={partners}
                activePartnerCode={activePartnerCode}
                onSelectPartner={handleVendorSelect}
                onToggleActive={handleToggleVendorActive}
                onOpenAddModal={() => setShowAddVendorModal(true)}
                onNavigateTab={setActiveTab}
              />

              {/* Automated Tariff Health & Anomaly Detector */}
              <AutomatedTariffHealthPanel
                activePartner={activePartner}
                zones={zones}
                slabs={slabs}
                allPartners={partners}
                globalConfig={globalConfig}
                onNavigateTab={setActiveTab}
                onRefresh={() => {
                  loadInitialData();
                  loadPartnerTables();
                }}
              />

              {/* Pricing Automations & Batch Operations */}
              <PricingAutomationsPanel
                onNavigateTab={setActiveTab}
                onOpenUploadModal={() => {
                  setUploadPartnerCode(activePartner?.code || partners[0]?.code || 'DHL');
                  setUploadFile(null);
                  setShowUploadModal(true);
                }}
                onOpenTestBench={() => setActiveTab('calculator')}
                onExportCsv={handleExportCsv}
                onBatchSyncFuel={() => setShowSyncFuelModal(true)}
                onOpenMarginAdjuster={() => {
                  setMarginModalValue(globalConfig.margin_percentage ?? 22);
                  setShowMarginModal(true);
                }}
              />
            </div>
          </div>
        </div>

        {/* Tab 2: Dedicated Live Rate Calculator Workspace */}
        <div className={activeTab === 'calculator' ? 'block space-y-6' : 'hidden'}>
          <RateCalculatorWorkspace
            partners={partners}
            activePartnerCode={activePartnerCode}
          />
          <EmbeddedRateSandboxPanel
            partners={partners}
            activePartnerCode={activePartnerCode}
            onNavigateTab={setActiveTab}
          />
        </div>

        {/* Tab 3: Carrier Rates, Zones & Multi-Mode Directory */}
        <div className={activeTab === 'rates' ? 'block space-y-6' : 'hidden'}>
          <RateDirectoryPanel
            partners={partners}
            onRatesChanged={() => {
              loadInitialData();
              loadPartnerTables();
            }}
          />
          {activePartner ? (
            <RatesAndZonesPanel
              partner={activePartner}
              zones={zones}
              slabs={slabs}
              loading={loadingTables}
              onRefresh={loadPartnerTables}
              onSelectPartner={handleVendorSelect}
              onNavigateTab={setActiveTab}
              onOpenEditPartner={() => {
                setEditVendorName(activePartner.name);
                setEditVendorMode(activePartner.pricing_mode || 'RATE_CARD');
                setEditVendorRef(activePartner.derived_reference || '');
                setShowEditVendorModal(true);
              }}
            />
          ) : (
            <div className="p-12 text-center rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)]">
              <Truck size={32} className="mx-auto text-[var(--text-muted)] mb-2" />
              <p className="font-bold text-[var(--text-primary)] text-sm">No delivery partners found.</p>
              <button
                onClick={() => setShowAddVendorModal(true)}
                className="mt-4 px-4 py-2 bg-[var(--brand-hover)] text-white text-xs font-bold rounded-xl"
              >
                Add New Vendor
              </button>
            </div>
          )}
        </div>

        {/* Tab 4: Pricing Rules & Automation */}
        <div className={activeTab === 'rules' ? 'block' : 'hidden'}>
          {activePartner ? (
            <PricingRulesPanel
              partner={activePartner}
              globalConfig={globalConfig}
              onGlobalConfigUpdated={(updated) => setGlobalConfig(updated)}
              onPartnerUpdated={loadInitialData}
              initialChip={activeRulesChip}
            />
          ) : null}
        </div>

        {/* Tab 5: Rate Sheet Importer, Versioning & Textract Extractor */}
        <div className={activeTab === 'import' ? 'block space-y-6' : 'hidden'}>
          <RateSheetImporterWorkspace
            partners={partners}
            defaultCarrierCode={activePartner?.code || 'DHL'}
            onImported={() => {
              loadInitialData();
              loadPartnerTables();
            }}
          />
          {activePartner ? (
            <ImportPanel
              partner={activePartner}
              onImportComplete={loadPartnerTables}
            />
          ) : null}
        </div>
      </div>

      {/* ── Centered Modal for Live Rate Test Bench ── */}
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

      {/* ── Modal: Batch Sync Jet Fuel Surcharge ── */}
      {showSyncFuelModal && (
        <PortalModal
          isOpen={showSyncFuelModal}
          onClose={() => setShowSyncFuelModal(false)}
          title="Batch Sync Jet Fuel Surcharge"
          subtitle="Update fuel surcharge index across all carriers in one click"
          maxWidth="max-w-md"
        >
          <div className="space-y-4 text-xs">
            <p className="text-[var(--text-secondary)] leading-relaxed">
              This will update the dynamic jet fuel surcharge across all <strong>{partners.length} registered carriers</strong> to match the active monthly aviation index.
            </p>

            <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
              <span>Standard Monthly Fuel Surcharge (%)</span>
              <div className="relative">
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={syncFuelValue}
                  onChange={(e) => setSyncFuelValue(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-lg font-bold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/20"
                />
                <span className="absolute right-3 top-2 text-[var(--text-muted)] font-bold">%</span>
              </div>
            </label>

            <div className="flex justify-end items-center gap-2 pt-3 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setShowSyncFuelModal(false)}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--bg-surface-hover)] hover:bg-slate-200 dark:bg-white/10 text-[var(--text-secondary)] font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={syncingFuel}
                onClick={handleExecuteBatchSyncFuel}
                className="px-4 py-1.5 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white font-bold disabled:opacity-50 cursor-pointer shadow-xs flex items-center gap-1.5"
              >
                {syncingFuel ? <Loader2 size={13} className="animate-spin" /> : <Fuel size={13} />}
                <span>{syncingFuel ? 'Syncing...' : 'Sync All Carriers'}</span>
              </button>
            </div>
          </div>
        </PortalModal>
      )}

      {/* ── Modal: Baseline Margin Quick-Shift ── */}
      {showMarginModal && (
        <PortalModal
          isOpen={showMarginModal}
          onClose={() => setShowMarginModal(false)}
          title="Baseline Margin Quick-Shift"
          subtitle="Adjust enterprise commercial margin floor across all active carriers"
          maxWidth="max-w-md"
        >
          <form onSubmit={handleUpdateGlobalMargin} className="space-y-4 text-xs">
            <p className="text-[var(--text-secondary)] leading-relaxed">
              Update the global system baseline margin. Carriers that inherit defaults will immediately reflect this margin in the live rate engine.
            </p>

            <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
              <span>Baseline Commercial Margin (%)</span>
              <div className="relative">
                <input
                  type="number"
                  step="0.5"
                  min="5"
                  max="80"
                  value={marginModalValue}
                  onChange={(e) => setMarginModalValue(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-lg font-bold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/20"
                />
                <span className="absolute right-3 top-2 text-[var(--text-muted)] font-bold">%</span>
              </div>
            </label>

            {/* Quick Presets */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] text-[var(--text-muted)] font-medium">Quick Presets:</span>
              {[18, 20, 22, 25, 28].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setMarginModalValue(pct)}
                  className={cn(
                    'px-2 py-0.5 rounded text-xs font-semibold cursor-pointer transition-all',
                    marginModalValue === pct
                      ? 'bg-[var(--brand-primary)] text-white'
                      : 'bg-[var(--bg-surface-hover)] hover:bg-slate-200 dark:bg-white/10 text-[var(--text-secondary)]'
                  )}
                >
                  {pct}%
                </button>
              ))}
            </div>

            <div className="flex justify-end items-center gap-2 pt-3 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setShowMarginModal(false)}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--bg-surface-hover)] hover:bg-slate-200 dark:bg-white/10 text-[var(--text-secondary)] font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={updatingMargin}
                className="px-4 py-1.5 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white font-bold disabled:opacity-50 cursor-pointer shadow-xs flex items-center gap-1.5"
              >
                {updatingMargin ? <Loader2 size={13} className="animate-spin" /> : <Percent size={13} />}
                <span>{updatingMargin ? 'Saving...' : 'Apply Margin Shift'}</span>
              </button>
            </div>
          </form>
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
            <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
              <span>Vendor Code *</span>
              <input
                type="text"
                required
                placeholder="e.g. SKYNET, DTDC, BLUEDART"
                value={newVendorCode}
                onChange={(e) => setNewVendorCode(e.target.value.toUpperCase())}
                className="px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-lg font-mono uppercase font-bold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/20"
              />
            </label>

            <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
              <span>Display Name *</span>
              <input
                type="text"
                required
                placeholder="e.g. Skynet Worldwide Express"
                value={newVendorName}
                onChange={(e) => setNewVendorName(e.target.value)}
                className="px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-lg font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/20"
              />
            </label>

            <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
              <span>Pricing Mode *</span>
              <select
                value={newVendorMode}
                onChange={(e) => setNewVendorMode(e.target.value as any)}
                className="px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-lg font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/20 cursor-pointer"
              >
                <option value="RATE_CARD">Dedicated Rate Card (Direct Tariffs)</option>
                <option value="DERIVED">Derived Partner (Calculated off another partner)</option>
              </select>
            </label>

            <div className="flex justify-end items-center gap-2 pt-3 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setShowAddVendorModal(false)}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--bg-surface-hover)] hover:bg-slate-200 dark:bg-white/10 text-[var(--text-secondary)] font-semibold cursor-pointer transition-colors"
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
            <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
              <span>Display Name</span>
              <input
                type="text"
                required
                value={editVendorName}
                onChange={(e) => setEditVendorName(e.target.value)}
                className="px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-lg font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/20"
              />
            </label>

            <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
              <span>Pricing Mode</span>
              <select
                value={editVendorMode}
                onChange={(e) => setNewVendorMode(e.target.value as any)}
                className="px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-lg font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/20 cursor-pointer"
              >
                <option value="RATE_CARD">Own Rate Card</option>
                <option value="DERIVED">Derived off reference vendor</option>
              </select>
            </label>

            {editVendorMode === 'DERIVED' && (
              <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
                <span>Reference Vendor Code</span>
                <input
                  type="text"
                  placeholder="e.g. DHL"
                  value={editVendorRef}
                  onChange={(e) => setEditVendorRef(e.target.value.toUpperCase())}
                  className="px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-lg font-mono uppercase text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/20"
                />
              </label>
            )}

            <div className="flex justify-end items-center gap-2 pt-3 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setShowEditVendorModal(false)}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--bg-surface-hover)] hover:bg-slate-200 dark:bg-white/10 text-[var(--text-secondary)] font-semibold cursor-pointer transition-colors"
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
            <p className="text-[var(--text-secondary)] leading-relaxed">
              Are you sure you want to delete <strong>{activePartner.name} ({activePartner.code})</strong>? This will permanently remove all associated zone mappings, rate slabs, and surcharge rules. This action cannot be undone.
            </p>
            <div className="flex justify-end items-center gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setShowDeleteVendorModal(false)}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--bg-surface-hover)] hover:bg-slate-200 dark:bg-white/10 text-[var(--text-secondary)] font-semibold cursor-pointer transition-colors"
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
            <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
              <span>Target Delivery Partner</span>
              <select
                value={uploadPartnerCode}
                onChange={(e) => setUploadPartnerCode(e.target.value)}
                className="px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-lg font-bold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/20 cursor-pointer"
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
              className="border-2 border-dashed border-[var(--border-strong)] hover:border-emerald-600 rounded-xl p-6 text-center cursor-pointer bg-[var(--bg-surface)] hover:bg-emerald-50/20 dark:bg-emerald-500/10 transition-all"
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
              <Upload size={24} className="mx-auto text-[var(--text-muted)] mb-2" />
              {uploadFile ? (
                <div>
                  <p className="font-bold text-[var(--text-primary)]">{uploadFile.name}</p>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{(uploadFile.size / 1024).toFixed(1)} KB · Click to change file</p>
                </div>
              ) : (
                <div>
                  <p className="font-semibold text-[var(--text-primary)]">Click to choose file (.xlsx, .csv, .pdf)</p>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">Standard rate sheet or tariff card format</p>
                </div>
              )}
            </div>

            {uploadModalError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-500/15 text-rose-800 border border-rose-200 rounded-xl font-medium flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0 text-rose-600" />
                <span>{uploadModalError}</span>
              </div>
            )}

            {uploadModalResult && (
              <div className="p-3.5 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-900 border border-emerald-200 rounded-xl space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <CheckCircle2 size={15} className="text-emerald-700" />
                  <span>{uploadModalResult.dry_run ? 'Dry Run Successful (0 DB writes)' : 'Import Committed Successfully!'}</span>
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Processed {uploadModalResult.zones_found ?? uploadModalResult.zones_imported ?? (uploadModalResult as any).zones_parsed ?? 0} zones · {uploadModalResult.slabs_found ?? uploadModalResult.slabs_imported ?? (uploadModalResult as any).slabs_parsed ?? 0} slabs
                </div>
              </div>
            )}

            <div className="flex justify-between items-center pt-3 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--bg-surface-hover)] hover:bg-slate-200 dark:bg-white/10 text-[var(--text-secondary)] font-semibold cursor-pointer transition-colors"
              >
                Close
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={uploadingRateCard || !uploadFile}
                  onClick={() => handleModalUpload(true)}
                  className="px-3.5 py-1.5 hover:bg-[var(--bg-surface)] font-bold text-[var(--text-secondary)] border border-[var(--border-soft)] rounded-xl disabled:opacity-50 cursor-pointer transition-colors flex items-center gap-1.5"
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
