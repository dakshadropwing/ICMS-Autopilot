'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  deliveryPartnersApi,
  pricingApi,
  DeliveryPartner,
  PartnerZone,
  PartnerRateSlab,
  PartnerZoneRule,
  ImportResult,
  CourierOption,
  ZoneResolutionResult,
} from '@/lib/api';
import {
  CANONICAL_COUNTRIES,
  resolveCanonicalCountry,
  getCountryFlag,
  validatePostalCode,
} from '@/lib/countries';
import {
  Truck, Upload, Loader2, RefreshCw, Trash2, Plus, ChevronDown, ChevronRight,
  AlertTriangle, CheckCircle2, Calculator, Search, Globe, ShieldCheck, Tag,
  Layers, Percent, DollarSign, Clock, Calendar, Check, SlidersHorizontal, Info, Sparkles, Pencil, X
} from 'lucide-react';
import PageIntro from './PageIntro';
import PortalModal from './PortalModal';
import SearchableCountrySelect from './SearchableCountrySelect';

const CATEGORY_OPTIONS: { value: string; label: string }[] = [
  { value: 'CLOTHING', label: 'Clothing' },
  { value: 'DOC', label: 'Documents' },
  { value: 'ELECTRONICS', label: 'Electronics' },
  { value: 'OTHER', label: 'Other' },
  { value: 'PARCEL', label: 'Parcel (general)' },
].sort((a, b) => a.label.localeCompare(b.label));

function NumberField({
  label, value, onChange, step = '0.01', placeholder = '0', min = '0', max
}: { label: string; value: number | null | undefined; onChange: (v: number) => void; step?: string; placeholder?: string, min?: string, max?: string }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-semibold text-gray-700">
      <span>{label}</span>
      <input
        type="number"
        step={step}
        min={min}
        max={max}
        placeholder={placeholder}
        value={value ?? ''}
        onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
        className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm font-semibold text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1A4A22]/30 transition-all"
      />
    </label>
  );
}

function ZonePreviewTable({ rows }: { rows: any[] }) {
  if (!rows || rows.length === 0) return null;
  const conflictCount = rows.filter(r => r.status === 'DUPLICATE_CONFLICT').length;
  const crossCountryCount = rows.filter(r => r.status === 'CROSS_COUNTRY_SAFE').length;

  return (
    <div className="mt-3 space-y-2 border-t border-gray-200 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-bold text-gray-900 text-xs">
            Country &amp; Postcode Mappings Preview ({rows.length} rows)
          </span>
          {conflictCount > 0 && (
            <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 text-[10px] font-black flex items-center gap-1">
              <AlertTriangle size={11} /> {conflictCount} Conflict{conflictCount > 1 ? 's' : ''} Detected
            </span>
          )}
          {crossCountryCount > 0 && (
            <span className="px-2 py-0.5 rounded-md bg-sky-100 text-sky-800 text-[10px] font-bold">
              {crossCountryCount} Cross-Country Safe
            </span>
          )}
        </div>
      </div>
      <div className="max-h-60 overflow-y-auto border border-gray-200 rounded-xl bg-white shadow-inner">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="bg-gray-100/90 text-gray-600 font-semibold sticky top-0 border-b border-gray-200 z-10">
            <tr>
              <th className="p-2.5">Status</th>
              <th className="p-2.5">Country</th>
              <th className="p-2.5">Type</th>
              <th className="p-2.5">Postcode / Pattern</th>
              <th className="p-2.5">Zone</th>
              <th className="p-2.5">Details / Conflict Resolution</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 text-[11px]">
            {rows.map((row, idx) => (
              <tr
                key={idx}
                className={
                  row.status === 'DUPLICATE_CONFLICT'
                    ? 'bg-rose-50/70 text-rose-950 font-medium'
                    : row.status === 'CROSS_COUNTRY_SAFE'
                    ? 'bg-sky-50/50 text-sky-950'
                    : 'hover:bg-gray-50/80 text-gray-800'
                }
              >
                <td className="p-2.5">
                  {row.status === 'VALID' && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-extrabold text-[10px]">
                      Valid
                    </span>
                  )}
                  {row.status === 'CROSS_COUNTRY_SAFE' && (
                    <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 font-extrabold text-[10px]" title="Same postcode exists in another country, safe to map independently">
                      Cross-Country Safe
                    </span>
                  )}
                  {row.status === 'DUPLICATE_CONFLICT' && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-extrabold text-[10px] flex items-center gap-1 w-fit">
                      <AlertTriangle size={10} /> Conflict
                    </span>
                  )}
                  {row.status === 'INVALID_MISSING_COUNTRY' && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-extrabold text-[10px]">
                      Missing Country
                    </span>
                  )}
                </td>
                <td className="p-2.5 font-bold">
                  {row.country}
                </td>
                <td className="p-2.5 text-gray-500 font-medium">{row.match_type}</td>
                <td className="p-2.5 font-mono font-bold text-gray-900">{row.match_value}</td>
                <td className="p-2.5 font-extrabold text-[#1A4A22]">Zone {row.zone}</td>
                <td className="p-2.5 text-gray-600">
                  {row.conflict_detail || (row.status === 'CROSS_COUNTRY_SAFE' ? 'Postcode exists in another country but resolves independently' : '—')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function VendorPricingMasterSection() {
  const [partners, setPartners] = useState<DeliveryPartner[]>([]);
  const [activePartnerCode, setActivePartnerCode] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Active Partner Details
  const activePartner = partners.find(p => p.code === activePartnerCode) || partners[0];
  const [draft, setDraft] = useState<DeliveryPartner | null>(null);
  const [savingRubric, setSavingRubric] = useState(false);
  const [rubricMsg, setRubricMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Sub-tabs for active vendor
  const [activeTab, setActiveTab] = useState<'slabs' | 'zones' | 'rubric' | 'rules' | 'import'>('slabs');

  // Zones & Slabs State
  const [zones, setZones] = useState<PartnerZone[]>([]);
  const [slabs, setSlabs] = useState<PartnerRateSlab[]>([]);
  const [zoneRules, setZoneRules] = useState<PartnerZoneRule[]>([]);
  const [loadingTables, setLoadingTables] = useState(false);
  const [zoneQuery, setZoneQuery] = useState('');
  const [slabSearch, setSlabSearch] = useState('');

  // Add Zone State
  const [newZone, setNewZone] = useState({ match_type: 'COUNTRY', match_value: '', country: '', zone: '', service: '' });
  const [zoneLoading, setZoneLoading] = useState(false);
  const [zoneError, setZoneError] = useState<string | null>(null);
  const [zoneSuccess, setZoneSuccess] = useState<string | null>(null);
  const [deletingZoneId, setDeletingZoneId] = useState<number | null>(null);
  
  // Add / Edit Slab State
  const [newSlab, setNewSlab] = useState({
    zone: '', from_weight_kg: '0', upto_weight_kg: '', rate: '', rate_basis: 'FLAT',
    base_rate: '', base_weight_kg: '', increment_step_kg: '1.0', min_charge: '', min_weight_kg: '',
    service: '', category: 'PARCEL', effective_from: '', effective_to: '',
  });
  const [editingSlabId, setEditingSlabId] = useState<number | null>(null);
  const [slabError, setSlabError] = useState('');
  const [slabSuccess, setSlabSuccess] = useState<string | null>(null);
  const [slabLoading, setSlabLoading] = useState(false);

  // Inline edit state for zones
  const [editingZoneId, setEditingZoneId] = useState<number | null>(null);
  const [editZoneValue, setEditZoneValue] = useState('');

  // Add Zone Rule State
  const [newZoneRule, setNewZoneRule] = useState({
    zone: '', percentage_surcharge: '', per_kg_surcharge: '', min_cost: '', margin_percentage: '',
    margin_flat_inr: '', margin_per_kg_inr: '',
  });
  const [zoneRuleError, setZoneRuleError] = useState('');
  const [zoneRuleSuccess, setZoneRuleSuccess] = useState<string | null>(null);
  const [zoneRuleLoading, setZoneRuleLoading] = useState(false);

  // Import State
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);

  // Seed State
  const [seedingDoc, setSeedingDoc] = useState(false);
  const [seedMsg, setSeedMsg] = useState<string | null>(null);

  // Upload Rate Card from PC Modal State
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadPartnerCode, setUploadPartnerCode] = useState<string>('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadDryRun, setUploadDryRun] = useState(false);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [uploadModalResult, setUploadModalResult] = useState<ImportResult | null>(null);
  const [uploadModalError, setUploadModalError] = useState<string | null>(null);

  // Add New Vendor Modal
  const [showAddVendorModal, setShowAddVendorModal] = useState(false);
  const [newVendorCode, setNewVendorCode] = useState('');
  const [newVendorName, setNewVendorName] = useState('');
  const [newVendorMode, setNewVendorMode] = useState<'RATE_CARD' | 'DERIVED'>('RATE_CARD');
  const [creatingVendor, setCreatingVendor] = useState(false);

  // Edit / Delete Vendor Modal
  const [showEditVendorModal, setShowEditVendorModal] = useState(false);
  const [editVendorName, setEditVendorName] = useState('');
  const [editVendorMode, setEditVendorMode] = useState<'RATE_CARD' | 'DERIVED'>('RATE_CARD');
  const [editVendorRef, setEditVendorRef] = useState('');
  const [updatingVendor, setUpdatingVendor] = useState(false);
  const [deletingVendor, setDeletingVendor] = useState(false);

  // Live Test Bench State
  const [testForm, setTestForm] = useState({
    destination_country: 'United States',
    destination_postal_code: '',
    actual_weight: 2.5,
    length: 10,
    width: 10,
    height: 10,
    category: 'documents',
    target_vendor: 'ALL',
  });
  const [isCustomCountry, setIsCustomCountry] = useState(false);
  const [countryDropdownOpen, setCountryDropdownOpen] = useState(false);
  const [countrySearchFilter, setCountrySearchFilter] = useState('');
  const [testResults, setTestResults] = useState<CourierOption[] | null>(null);
  const [testingRate, setTestingRate] = useState(false);
  const [testError, setTestError] = useState('');
  const [testZoneInfo, setTestZoneInfo] = useState<ZoneResolutionResult | null>(null);
  const [resolvingTestZone, setResolvingTestZone] = useState(false);

  const loadPartners = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await deliveryPartnersApi.list();
      setPartners(data || []);
      if (data && data.length > 0 && !activePartnerCode) {
        setActivePartnerCode(data[0].code);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to fetch vendor delivery partners.');
    } finally {
      setLoading(false);
    }
  }, [activePartnerCode]);

  useEffect(() => {
    loadPartners();
  }, [loadPartners]);

  useEffect(() => {
    if (activePartner) {
      setDraft(activePartner);
    }
  }, [activePartner]);

  // Load zones, slabs, zone rules when active partner changes
  const loadPartnerTables = useCallback(async () => {
    if (!activePartnerCode) return;
    setLoadingTables(true);
    try {
      const [z, s, zr] = await Promise.all([
        deliveryPartnersApi.listZones(activePartnerCode, { q: zoneQuery || undefined, limit: 100 }),
        deliveryPartnersApi.listSlabs(activePartnerCode, { limit: 200 }),
        deliveryPartnersApi.listZoneRules(activePartnerCode),
      ]);
      setZones(z.rows || []);
      setSlabs(s.rows || []);
      setZoneRules(zr || []);
    } catch (e: any) {
      // silent handle table load errors
    } finally {
      setLoadingTables(false);
    }
  }, [activePartnerCode, zoneQuery]);

  useEffect(() => {
    loadPartnerTables();
  }, [loadPartnerTables]);

  // Reactively resolve zone for Live Rate Test Bench whenever country, postal code, or target vendor changes
  useEffect(() => {
    const partnerToResolve = testForm.target_vendor !== 'ALL'
      ? testForm.target_vendor
      : (activePartnerCode || (partners[0]?.code || 'DHL'));

    if (!testForm.destination_country || !partnerToResolve) {
      setTestZoneInfo(null);
      setResolvingTestZone(false);
      return;
    }

    let active = true;
    setResolvingTestZone(true);

    const timer = setTimeout(async () => {
      try {
        const res = await deliveryPartnersApi.resolveZone(
          partnerToResolve,
          testForm.destination_country,
          testForm.destination_postal_code.trim() || undefined
        );
        if (!active) return;
        setTestZoneInfo(res);
      } catch {
        if (!active) return;
        setTestZoneInfo(null);
      } finally {
        if (active) setResolvingTestZone(false);
      }
    }, 250);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [testForm.destination_country, testForm.destination_postal_code, testForm.target_vendor, activePartnerCode, partners]);

  const handleSaveRubric = async () => {
    if (!draft || !activePartnerCode) return;
    
    // Frontend Validation
    if (
      (draft.fuel_percentage ?? 0) < 0 || (draft.fuel_percentage ?? 0) > 100 ||
      (draft.gst_percentage ?? 0) < 0 || (draft.gst_percentage ?? 0) > 100 ||
      (draft.margin_percentage ?? 0) < 0 || (draft.margin_percentage ?? 0) > 100 ||
      (draft.percentage_surcharge ?? 0) < 0 || (draft.percentage_surcharge ?? 0) > 100
    ) {
      setRubricMsg({ type: 'error', text: 'Percentages must be between 0 and 100.' });
      return;
    }
    
    if (
      (draft.awb_fee ?? 0) < 0 || (draft.covid_surcharge ?? 0) < 0 || (draft.per_kg_surcharge ?? 0) < 0 ||
      (draft.margin_flat_inr ?? 0) < 0 || (draft.margin_per_kg_inr ?? 0) < 0 || 
      (draft.min_chargeable_weight_kg ?? 0) < 0 || (draft.min_cost ?? 0) < 0 || (draft.derived_multiplier ?? 0) < 0
    ) {
      setRubricMsg({ type: 'error', text: 'Fees, multipliers, and minimums cannot be negative.' });
      return;
    }

    setSavingRubric(true);
    setRubricMsg(null);
    try {
      await deliveryPartnersApi.update(activePartnerCode, {
        is_active: draft.is_active,
        fuel_percentage: draft.fuel_percentage,
        gst_percentage: draft.gst_percentage,
        awb_fee: draft.awb_fee,
        covid_surcharge: draft.covid_surcharge,
        percentage_surcharge: draft.percentage_surcharge,
        per_kg_surcharge: draft.per_kg_surcharge,
        margin_percentage: draft.margin_percentage,
        margin_flat_inr: draft.margin_flat_inr,
        margin_per_kg_inr: draft.margin_per_kg_inr,
        min_chargeable_weight_kg: draft.min_chargeable_weight_kg,
        min_cost: draft.min_cost,
        derived_multiplier: draft.derived_multiplier,
        estimated_days: draft.estimated_days,
      });
      setRubricMsg({ type: 'success', text: `Vendor pricing rubric for ${draft.name} saved successfully!` });
      loadPartners();
    } catch (err: any) {
      setRubricMsg({ type: 'error', text: err.message || 'Failed to save vendor pricing rubric.' });
    } finally {
      setSavingRubric(false);
    }
  };

  const handleCreatePartner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVendorCode || !newVendorName) return;
    setCreatingVendor(true);
    try {
      const p = await deliveryPartnersApi.create(newVendorCode.toUpperCase(), newVendorName, newVendorMode);
      setShowAddVendorModal(false);
      setNewVendorCode('');
      setNewVendorName('');
      await loadPartners();
      setActivePartnerCode(p.code);
    } catch (e: any) {
      alert(e.message || 'Failed to create vendor partner');
    } finally {
      setCreatingVendor(false);
    }
  };

  const handleUpdateVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePartnerCode || !editVendorName) return;
    setUpdatingVendor(true);
    try {
      await deliveryPartnersApi.update(activePartnerCode, {
        name: editVendorName,
        pricing_mode: editVendorMode,
        derived_reference: editVendorRef || undefined,
      });
      setShowEditVendorModal(false);
      await loadPartners();
    } catch (e: any) {
      alert(e.message || 'Failed to update vendor');
    } finally {
      setUpdatingVendor(false);
    }
  };

  const handleDeleteVendor = async () => {
    if (!activePartnerCode) return;
    if (!confirm(`Are you sure you want to completely delete ${activePartner?.name}? This cannot be undone.`)) return;
    setDeletingVendor(true);
    try {
      await deliveryPartnersApi.delete(activePartnerCode);
      setActivePartnerCode('');
      await loadPartners();
    } catch (e: any) {
      alert(e.message || 'Failed to delete vendor');
    } finally {
      setDeletingVendor(false);
    }
  };

  const handleAddZone = async () => {
    setZoneError(null);
    setZoneSuccess(null);
    if (!newZone.match_value.trim()) {
      setZoneError('Please enter a country name or postal code.');
      return;
    }
    if (newZone.match_type !== 'COUNTRY' && !newZone.country.trim()) {
      setZoneError('Country is required for postcode prefix and range rules.');
      return;
    }
    if (!newZone.zone.trim()) {
      setZoneError('Please enter a zone number or name.');
      return;
    }
    let cleanZone = newZone.zone.trim();
    if (cleanZone.toLowerCase().startsWith('zone ')) {
      cleanZone = cleanZone.slice(5).trim();
    }
    const rawCountry = newZone.match_type === 'COUNTRY' ? newZone.match_value.trim() : newZone.country.trim();
    const canonical = resolveCanonicalCountry(rawCountry);
    const resolvedCountryName = canonical ? canonical.name : rawCountry;

    setZoneLoading(true);
    try {
      await deliveryPartnersApi.createZone(activePartnerCode, {
        match_type: newZone.match_type,
        match_value: newZone.match_type === 'COUNTRY' ? resolvedCountryName : newZone.match_value.trim(),
        country: resolvedCountryName,
        zone: cleanZone,
        service: newZone.service?.trim() || undefined,
      } as any);
      setZoneSuccess(`Successfully mapped "${newZone.match_type === 'COUNTRY' ? resolvedCountryName : newZone.match_value.trim()}" (${resolvedCountryName}) to Zone ${cleanZone}!`);
      setNewZone({ match_type: 'COUNTRY', match_value: '', country: '', zone: '', service: '' });
      await Promise.all([loadPartnerTables(), loadPartners()]);
    } catch (err: any) {
      setZoneError(err?.message || 'Failed to map country zone.');
    } finally {
      setZoneLoading(false);
    }
  };

  const handleImportFile = async (file: File, dryRun: boolean) => {
    if (!activePartnerCode) return;
    setImporting(true);
    setImportResult(null);
    try {
      const res = await deliveryPartnersApi.importRateCard(activePartnerCode, file, dryRun);
      setImportResult(res);
      if (!dryRun) {
        loadPartners();
        loadPartnerTables();
      }
    } catch (e: any) {
      setImportResult({ dry_run: dryRun, warnings: [e?.message || 'Import failed'] });
    } finally {
      setImporting(false);
    }
  };

  const handleSeedFromDoc = async () => {
    setSeedingDoc(true);
    setSeedMsg(null);
    try {
      const res = await deliveryPartnersApi.seedFromDoc();
      setSeedMsg(res.message || 'Successfully seeded rate sheets from /doc');
      loadPartners();
      loadPartnerTables();
    } catch (err: any) {
      setSeedMsg(`Seeding failed: ${err?.message || 'Error parsing doc rate sheets'}`);
    } finally {
      setSeedingDoc(false);
    }
  };

  const handleFileSelection = (file: File) => {
    setSelectedFile(file);
    setUploadModalResult(null);
    setUploadModalError(null);
    const nameLower = file.name.toLowerCase();
    if (nameLower.endsWith('.md') || nameLower.endsWith('.markdown') || nameLower.includes('rate_calculation') || nameLower.includes('guide')) {
      setUploadPartnerCode('ALL');
    } else if (nameLower.includes('dhl')) {
      setUploadPartnerCode('DHL');
    } else if (nameLower.includes('fedex') || nameLower.endsWith('.pdf')) {
      setUploadPartnerCode('FEDEX');
    } else if (nameLower.includes('atlantic')) {
      setUploadPartnerCode('ATLANTIC');
    } else if (nameLower.includes('ups')) {
      setUploadPartnerCode('UPS');
    } else if (nameLower.includes('aramex')) {
      setUploadPartnerCode('ARAMEX');
    }
  };

  const handleModalImport = async (dryRun: boolean) => {
    if (!selectedFile || !uploadPartnerCode) return;
    setUploadLoading(true);
    setUploadDryRun(dryRun);
    setUploadModalError(null);
    try {
      const res = await deliveryPartnersApi.importRateCard(uploadPartnerCode, selectedFile, dryRun);
      setUploadModalResult(res);
      if (!dryRun) {
        setSeedMsg(`Successfully imported rate card from "${selectedFile.name}" for ${uploadPartnerCode}!`);
        await loadPartners();
        await loadPartnerTables();
      }
    } catch (err: any) {
      setUploadModalError(err?.message || 'Failed to import rate card file.');
    } finally {
      setUploadLoading(false);
    }
  };

  const handleTestRateEngine = async (e: React.FormEvent) => {
    e.preventDefault();
    setTestingRate(true);
    setTestError('');
    try {
      const res = await pricingApi.calculate({
        destination_country: testForm.destination_country,
        destination_postal_code: testForm.destination_postal_code.trim() || undefined,
        actual_weight: Number(testForm.actual_weight),
        length: Number(testForm.length) || undefined,
        width: Number(testForm.width) || undefined,
        height: Number(testForm.height) || undefined,
        category: testForm.category,
      });
      let opts = res.options || [];
      if (testForm.target_vendor !== 'ALL') {
        opts = opts.filter(opt =>
          (opt.carrier_code || opt.courier_code || opt.courier_name || '').toUpperCase() === testForm.target_vendor.toUpperCase()
        );
      }
      setTestResults(opts);
    } catch (err: any) {
      setTestError(err.message || 'Failed to test rate calculation.');
    } finally {
      setTestingRate(false);
    }
  };

  const filteredSlabs = slabs.filter(s =>
    s.zone.toString().includes(slabSearch) ||
    s.category.toLowerCase().includes(slabSearch.toLowerCase()) ||
    (s.service || '').toLowerCase().includes(slabSearch.toLowerCase())
  );

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto pb-12">
      <PageIntro
        icon={Truck}
        title="Vendor Rate Management"
        description="Unified master control for all courier vendors (DHL, FedEx, UPS, Aramex, Atlantic, Skynet). Manage base rate slabs, zones, fuel/GST surcharges, margin rules, and bulk Excel imports."
        stat={`${partners.length} active vendors`}
        actions={
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setUploadPartnerCode(activePartnerCode || (partners[0]?.code || 'DHL'));
                setSelectedFile(null);
                setUploadModalResult(null);
                setUploadModalError(null);
                setShowUploadModal(true);
              }}
              className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
            >
              <Upload size={14} />
              <span>Upload Rate Card (from PC)</span>
            </button>
            <button
              onClick={() => setShowAddVendorModal(true)}
              className="btn-primary"
            >
              <Plus size={15} />
              <span>Add New Vendor</span>
            </button>
          </div>
        }
      />

      {seedMsg && (
        <div className={`p-4 rounded-xl text-xs font-bold flex items-center justify-between ${
          seedMsg.includes('failed') ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
        }`}>
          <div className="flex items-center gap-2">
            {seedMsg.includes('failed') ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
            <span>{seedMsg}</span>
          </div>
          <button onClick={() => setSeedMsg(null)} className="text-gray-400 hover:text-gray-600">×</button>
        </div>
      )}

      {/* Vendor Navigation Tabs */}
      <div className="bg-white p-3 rounded-2xl border border-gray-100 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {partners.map((p) => {
            const isActive = p.code === activePartnerCode;
            return (
              <button
                key={p.code}
                onClick={() => setActivePartnerCode(p.code)}
                className={`px-4 py-2.5 rounded-xl text-xs font-extrabold transition-all flex items-center gap-2 border ${
                  isActive
                    ? 'bg-[#1A4A22] text-white border-[#1A4A22] shadow-md scale-[1.02]'
                    : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100 hover:text-gray-900'
                }`}
              >
                <span>{p.name}</span>
                <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                  isActive ? 'bg-white/20 text-white' : 'bg-gray-200 text-gray-700'
                }`}>
                  {p.code}
                </span>
                {!p.is_active && (
                  <span className="w-2 h-2 rounded-full bg-red-400" title="Vendor inactive" />
                )}
              </button>
            );
          })}
        </div>

        <button
          onClick={loadPartners}
          className="px-3 py-2 text-xs font-bold text-gray-600 bg-gray-50 hover:bg-gray-100 border border-gray-200 rounded-xl flex items-center gap-1.5 transition-colors"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {activePartner && draft && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

          {/* Main Vendor Management Area */}
          <div className="lg:col-span-8 xl:col-span-9 space-y-6 min-w-0">

            {/* Vendor Header Summary Card */}
            <div className="bg-white rounded-2xl border border-gray-100 p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 className="text-xl font-extrabold text-gray-900">{activePartner.name}</h2>
                  <span className="px-2.5 py-0.5 bg-[var(--brand-light,#EAF5EB)] text-[#1A4A22] border border-[var(--brand-tint-border,#C6E6C9)] rounded-md text-xs font-black uppercase">
                    {activePartner.code}
                  </span>
                  <span className={`px-2.5 py-0.5 rounded-md text-xs font-bold ${
                    activePartner.pricing_mode === 'RATE_CARD'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)] border border-[var(--brand-tint-border,#C6E6C9)]'
                  }`}>
                    {activePartner.pricing_mode === 'RATE_CARD' ? 'Own Rate Card' : `Derived off ${activePartner.derived_reference}`}
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-1 flex items-center gap-4">
                  <span>Zones Configured: <strong className="text-gray-800">{activePartner.zone_count}</strong></span>
                  <span>Weight Slabs: <strong className="text-gray-800">{activePartner.slab_count}</strong></span>
                  <span>Status: <strong className={activePartner.is_active ? 'text-emerald-600' : 'text-red-600'}>
                    {activePartner.is_active ? 'Active' : 'Disabled'}
                  </strong></span>
                </p>
              </div>

              {/* Status Toggle & Actions */}
              <div className="flex items-center gap-3">
                <button
                  onClick={() => {
                    setEditVendorName(activePartner.name);
                    setEditVendorMode(activePartner.pricing_mode);
                    setEditVendorRef(activePartner.derived_reference || '');
                    setShowEditVendorModal(true);
                  }}
                  className="px-3 py-1.5 text-xs font-bold text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors shadow-sm"
                >
                  Edit Details
                </button>
                <button
                  onClick={handleDeleteVendor}
                  disabled={deletingVendor}
                  className="px-3 py-1.5 text-xs font-bold text-red-600 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors shadow-sm disabled:opacity-50"
                >
                  {deletingVendor ? 'Deleting...' : 'Delete'}
                </button>
                
                <div className="w-px h-6 bg-gray-200 mx-1"></div>

                <label className="flex items-center gap-2 text-xs font-bold text-gray-700 cursor-pointer bg-gray-50 px-3 py-2 rounded-xl border border-gray-200">
                  <input
                    type="checkbox"
                    checked={draft.is_active}
                    onChange={(e) => setDraft({ ...draft, is_active: e.target.checked })}
                    className="rounded text-[#1A4A22] focus:ring-[#1A4A22]"
                  />
                  <span>Active in Engine</span>
                </label>
              </div>
            </div>

            {/* Sub-Tab Navigation Bar */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden divide-y divide-gray-100">
              <div className="flex border-b border-gray-100 overflow-x-auto scrollbar-thin scrollbar-thumb-gray-200">
                {[
                  { id: 'slabs', label: 'Weight Slabs & Base Tariff', icon: Layers, count: slabs.length },
                  { id: 'zones', label: 'Country & Zone Map', icon: Globe, count: zones.length },
                  { id: 'rubric', label: 'Fuel, GST & Margins', icon: Percent },
                  { id: 'rules', label: 'Zone Surcharges', icon: SlidersHorizontal, count: zoneRules.length },
                  { id: 'import', label: 'Bulk Rate Sheet Import', icon: Upload },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id as any)}
                      className={`px-4 py-3 text-xs font-bold transition-colors flex items-center gap-2 border-b-2 whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'border-[#1A4A22] text-[#1A4A22] bg-[var(--brand-light,#EAF5EB)]/40'
                          : 'border-transparent text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                      }`}
                    >
                      <Icon size={14} className="shrink-0" />
                      <span>{tab.label}</span>
                      {tab.count !== undefined && (
                        <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                          isActive ? 'bg-[var(--brand-light,#EAF5EB)] text-[#1A4A22]' : 'bg-gray-100 text-gray-600'
                        }`}>
                          {tab.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Tab 1: Weight Slabs & Base Tariffs */}
              {activeTab === 'slabs' && (
                <div className="p-6 space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-gray-100">
                    <div>
                      <h3 className="text-sm font-extrabold text-gray-900">Vendor Weight Rate Matrix</h3>
                      <p className="text-xs text-gray-500">Base cost rates charged by {activePartner.name} for each zone &amp; weight range.</p>
                    </div>
                    <div className="w-full sm:w-60 relative">
                      <Search size={13} className="absolute left-3 top-2.5 text-gray-400" />
                      <input
                        type="text"
                        placeholder="Filter zone, category..."
                        value={slabSearch}
                        onChange={(e) => setSlabSearch(e.target.value)}
                        className="w-full pl-8 pr-3 py-1.5 text-xs bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1A4A22]/30"
                      />
                    </div>
                  </div>

                  {/* Slabs List Table */}
                  <div className="max-h-72 overflow-y-auto border border-gray-200 rounded-xl divide-y divide-gray-100 bg-white">
                    {filteredSlabs.length > 0 ? (
                      filteredSlabs.map((s) => (
                        <div key={s.id} className={`p-3 text-xs flex items-center justify-between gap-3 hover:bg-gray-50/80 transition-colors ${editingSlabId === s.id ? 'bg-amber-50/60 border-l-4 border-amber-500 pl-2' : ''}`}>
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="px-2.5 py-1 bg-slate-900 text-white rounded-lg text-xs font-black shrink-0">
                              Zone {s.zone}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-gray-900">
                                  {s.from_weight_kg > 0 ? `${s.from_weight_kg} – ` : 'Up to '}
                                  {s.upto_weight_kg} kg
                                </span>
                                <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider ${
                                  s.rate_basis === 'FLAT' ? 'bg-blue-100 text-blue-800' :
                                  s.rate_basis === 'PER_KG' ? 'bg-emerald-100 text-emerald-800' :
                                  'bg-purple-100 text-purple-800'
                                }`}>
                                  {s.rate_basis}
                                </span>
                              </div>
                              <div className="text-[11px] text-gray-500 font-medium flex items-center gap-1.5 flex-wrap mt-0.5">
                                <span>Category: <strong>{s.category}</strong></span>
                                {s.service && <span>· Service: <strong>{s.service}</strong></span>}
                                {s.min_charge ? <span className="text-amber-700 font-semibold">· Min: ₹{s.min_charge}</span> : null}
                                {s.min_weight_kg ? <span className="text-indigo-700 font-semibold">· Min Wt: {s.min_weight_kg}kg</span> : null}
                                {s.increment_step_kg && s.increment_step_kg !== 1.0 ? <span className="text-purple-700 font-semibold">· Step: {s.increment_step_kg}kg</span> : null}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <div className="text-right">
                              <span className="text-sm font-black text-[#1A4A22] block">
                                {s.rate_basis === 'FLAT' ? `₹${s.rate}` :
                                 s.rate_basis === 'PER_KG' ? `₹${s.rate}/kg` :
                                 `+₹${s.rate}/step`}
                              </span>
                              <span className="text-[10px] text-gray-500 block font-semibold">
                                {s.rate_basis === 'FLAT' ? 'flat tariff' :
                                 s.rate_basis === 'PER_KG' ? 'linear per-kg' :
                                 (s.base_rate != null ? `Base ₹${s.base_rate} (${s.base_weight_kg || s.from_weight_kg}kg)` : 'incremental extrapolation')}
                              </span>
                            </div>

                            <button
                              onClick={() => {
                                if (editingSlabId === s.id) {
                                  setEditingSlabId(null);
                                  setNewSlab({
                                    zone: '', from_weight_kg: '0', upto_weight_kg: '', rate: '', rate_basis: 'FLAT',
                                    base_rate: '', base_weight_kg: '', increment_step_kg: '1.0', min_charge: '', min_weight_kg: '',
                                    service: '', category: 'PARCEL', effective_from: '', effective_to: '',
                                  });
                                } else {
                                  setEditingSlabId(s.id);
                                  setNewSlab({
                                    zone: s.zone,
                                    from_weight_kg: String(s.from_weight_kg ?? '0'),
                                    upto_weight_kg: String(s.upto_weight_kg ?? ''),
                                    rate: String(s.rate ?? ''),
                                    rate_basis: s.rate_basis,
                                    base_rate: s.base_rate != null ? String(s.base_rate) : '',
                                    base_weight_kg: s.base_weight_kg != null ? String(s.base_weight_kg) : '',
                                    increment_step_kg: s.increment_step_kg != null ? String(s.increment_step_kg) : '1.0',
                                    min_charge: s.min_charge != null ? String(s.min_charge) : '',
                                    min_weight_kg: s.min_weight_kg != null ? String(s.min_weight_kg) : '',
                                    service: s.service || '',
                                    category: s.category || 'PARCEL',
                                    effective_from: s.effective_from ? s.effective_from.split('T')[0] : '',
                                    effective_to: s.effective_to ? s.effective_to.split('T')[0] : '',
                                  });
                                }
                              }}
                              className={`p-1.5 rounded-lg transition-colors ${editingSlabId === s.id ? 'bg-amber-100 text-amber-800' : 'text-gray-400 hover:text-amber-700 hover:bg-amber-50'}`}
                              title={editingSlabId === s.id ? "Cancel editing" : "Edit slab parameters"}
                            >
                              <Pencil size={14} />
                            </button>

                            <button
                              onClick={async () => {
                                await deliveryPartnersApi.deleteSlab(s.id);
                                if (editingSlabId === s.id) setEditingSlabId(null);
                                loadPartnerTables();
                              }}
                              className="text-gray-400 hover:text-red-600 p-1.5 rounded-lg hover:bg-red-50 transition-colors"
                              title="Delete slab"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="p-8 text-center text-gray-400 text-xs font-medium">
                        No weight rate slabs configured for {activePartner.name}. Add one below or use bulk sheet import.
                      </div>
                    )}
                  </div>

                  {/* Add / Edit Slab Form with Dynamic Rate Basis Parameters */}
                  <div className={`border rounded-xl p-4 space-y-4 ${editingSlabId ? 'bg-amber-50/40 border-amber-300 ring-2 ring-amber-400/20' : 'bg-slate-50 border-slate-200'}`}>
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                        {editingSlabId ? (
                          <>
                            <Pencil size={14} className="text-amber-600" /> Edit Rate Slab (ID #{editingSlabId})
                          </>
                        ) : (
                          <>
                            <Plus size={14} className="text-[#1A4A22]" /> Add New Weight Rate Slab
                          </>
                        )}
                      </h4>
                      {editingSlabId && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSlabId(null);
                            setNewSlab({
                              zone: '', from_weight_kg: '0', upto_weight_kg: '', rate: '', rate_basis: 'FLAT',
                              base_rate: '', base_weight_kg: '', increment_step_kg: '1.0', min_charge: '', min_weight_kg: '',
                              service: '', category: 'PARCEL', effective_from: '', effective_to: '',
                            });
                          }}
                          className="text-[11px] font-bold text-gray-500 hover:text-gray-800 flex items-center gap-1"
                        >
                          <X size={12} /> Cancel Edit
                        </button>
                      )}
                    </div>

                    {slabError && (
                      <div className="p-3 bg-red-50 text-red-700 border border-red-200 rounded-xl text-xs font-semibold flex items-center justify-between">
                        <span>{slabError}</span>
                        <button type="button" onClick={() => setSlabError('')} className="text-red-400 hover:text-red-700 font-bold ml-2">✕</button>
                      </div>
                    )}

                    {slabSuccess && (
                      <div className="p-3 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-semibold flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                          <span>{slabSuccess}</span>
                        </div>
                        <button type="button" onClick={() => setSlabSuccess(null)} className="text-emerald-500 hover:text-emerald-800 font-bold ml-2">✕</button>
                      </div>
                    )}

                    {/* Step 1: Select Rate Basis */}
                    <div className="bg-white border border-gray-200 rounded-xl p-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                        <label className="block text-[11px] font-bold text-gray-800">
                          Select Rate Basis (Pricing Model) *
                        </label>
                        <span className="text-[10px] text-gray-500 font-medium">
                          {newSlab.rate_basis === 'FLAT' && 'Fixed total cost for any weight up to the ceiling.'}
                          {newSlab.rate_basis === 'PER_KG' && 'Linearly multiplied per chargeable kg with optional min gates.'}
                          {newSlab.rate_basis === 'INCREMENTAL_PER_KG' && 'Base charge + rate per incremental weight step.'}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { id: 'FLAT', label: 'FLAT', desc: 'Total Slab Tariff' },
                          { id: 'PER_KG', label: 'PER_KG', desc: 'Linear Rate / KG' },
                          { id: 'INCREMENTAL_PER_KG', label: 'INCREMENTAL', desc: 'Base + Step Rate' },
                        ].map((rb) => (
                          <button
                            key={rb.id}
                            type="button"
                            onClick={() => setNewSlab({ ...newSlab, rate_basis: rb.id })}
                            className={`p-2.5 rounded-lg text-left transition-all border ${
                              newSlab.rate_basis === rb.id
                                ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                                : 'bg-gray-50 hover:bg-gray-100 text-gray-700 border-gray-200'
                            }`}
                          >
                            <div className="text-xs font-black">{rb.label}</div>
                            <div className={`text-[10px] font-medium ${newSlab.rate_basis === rb.id ? 'text-gray-300' : 'text-gray-500'}`}>
                              {rb.desc}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Step 2: Weight Bounds & Core Scope */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">Zone *</label>
                        <input
                          type="text"
                          placeholder="e.g. 1, 3, A"
                          value={newSlab.zone}
                          onChange={(e) => setNewSlab({ ...newSlab, zone: e.target.value })}
                          className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">From Weight (kg)</label>
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          placeholder="0.0"
                          value={newSlab.from_weight_kg}
                          onChange={(e) => setNewSlab({ ...newSlab, from_weight_kg: e.target.value })}
                          className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">Up to Weight (kg) *</label>
                        <input
                          type="number"
                          step="0.1"
                          min="0.001"
                          placeholder="e.g. 5.0 or 999.0"
                          value={newSlab.upto_weight_kg}
                          onChange={(e) => setNewSlab({ ...newSlab, upto_weight_kg: e.target.value })}
                          className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">Category</label>
                        <select
                          value={newSlab.category}
                          onChange={(e) => setNewSlab({ ...newSlab, category: e.target.value })}
                          className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-semibold"
                        >
                          {CATEGORY_OPTIONS.map((c) => (
                            <option key={c.value} value={c.value}>{c.label}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Step 3: Dynamic Configurable Pricing Parameters */}
                    <div className="p-3.5 bg-white border border-gray-200 rounded-xl space-y-3">
                      <div className="text-[11px] font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                        <SlidersHorizontal size={13} className="text-[#1A4A22]" />
                        {newSlab.rate_basis === 'FLAT' && 'Flat Pricing Parameters'}
                        {newSlab.rate_basis === 'PER_KG' && 'Weight-Based (Per-KG) Parameters'}
                        {newSlab.rate_basis === 'INCREMENTAL_PER_KG' && 'Incremental & Stepped Parameters'}
                      </div>

                      {/* FLAT PARAMETERS */}
                      {newSlab.rate_basis === 'FLAT' && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-gray-700 mb-1">Flat Rate / Tariff (₹) *</label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="e.g. 1000.00"
                              value={newSlab.rate}
                              onChange={(e) => setNewSlab({ ...newSlab, rate: e.target.value })}
                              className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold text-gray-900 focus:bg-white"
                            />
                            <span className="text-[10px] text-gray-500 mt-0.5 block">Total vendor base cost for the entire slab ceiling.</span>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-gray-700 mb-1">Min Charge Floor (₹) [Optional]</label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="e.g. 500.00"
                              value={newSlab.min_charge}
                              onChange={(e) => setNewSlab({ ...newSlab, min_charge: e.target.value })}
                              className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold text-gray-900 focus:bg-white"
                            />
                            <span className="text-[10px] text-gray-500 mt-0.5 block">Enforce a minimum base cost gate floor.</span>
                          </div>
                        </div>
                      )}

                      {/* PER_KG PARAMETERS */}
                      {newSlab.rate_basis === 'PER_KG' && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-gray-700 mb-1">Rate Per KG (₹/kg) *</label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="e.g. 250.00"
                              value={newSlab.rate}
                              onChange={(e) => setNewSlab({ ...newSlab, rate: e.target.value })}
                              className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold text-gray-900 focus:bg-white"
                            />
                            <span className="text-[10px] text-gray-500 mt-0.5 block">Cost = Rate/kg × Chargeable Weight.</span>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-gray-700 mb-1">Min Charge Floor (₹) [Optional]</label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="e.g. 500.00"
                              value={newSlab.min_charge}
                              onChange={(e) => setNewSlab({ ...newSlab, min_charge: e.target.value })}
                              className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold text-gray-900 focus:bg-white"
                            />
                            <span className="text-[10px] text-gray-500 mt-0.5 block">Minimum cost floor for this slab.</span>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-gray-700 mb-1">Min Chargeable Weight (kg) [Optional]</label>
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              placeholder="e.g. 5.0"
                              value={newSlab.min_weight_kg}
                              onChange={(e) => setNewSlab({ ...newSlab, min_weight_kg: e.target.value })}
                              className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold text-gray-900 focus:bg-white"
                            />
                            <span className="text-[10px] text-gray-500 mt-0.5 block">Weight floor applied before multiplying.</span>
                          </div>
                        </div>
                      )}

                      {/* INCREMENTAL_PER_KG PARAMETERS */}
                      {newSlab.rate_basis === 'INCREMENTAL_PER_KG' && (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="block text-[11px] font-bold text-gray-700 mb-1">Base / Starting Charge (₹) [Optional]</label>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                placeholder="e.g. 500.00"
                                value={newSlab.base_rate}
                                onChange={(e) => setNewSlab({ ...newSlab, base_rate: e.target.value })}
                                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold text-gray-900 focus:bg-white"
                              />
                              <span className="text-[10px] text-gray-500 mt-0.5 block">Fixed charge for the initial base weight.</span>
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-gray-700 mb-1">Base Weight (kg) [Optional]</label>
                              <input
                                type="number"
                                step="0.1"
                                min="0"
                                placeholder="e.g. 1.0"
                                value={newSlab.base_weight_kg}
                                onChange={(e) => setNewSlab({ ...newSlab, base_weight_kg: e.target.value })}
                                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold text-gray-900 focus:bg-white"
                              />
                              <span className="text-[10px] text-gray-500 mt-0.5 block">Weight threshold covered by Base Charge.</span>
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-gray-700 mb-1">Additional Increment Rate (₹) *</label>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                placeholder="e.g. 100.00"
                                value={newSlab.rate}
                                onChange={(e) => setNewSlab({ ...newSlab, rate: e.target.value })}
                                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold text-gray-900 focus:bg-white"
                              />
                              <span className="text-[10px] text-gray-500 mt-0.5 block">Rate charged per incremental step.</span>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] font-bold text-gray-700 mb-1">Weight Step / Increment (kg)</label>
                              <input
                                type="number"
                                step="0.1"
                                min="0.001"
                                placeholder="1.0 (or 0.5)"
                                value={newSlab.increment_step_kg}
                                onChange={(e) => setNewSlab({ ...newSlab, increment_step_kg: e.target.value })}
                                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold text-gray-900 focus:bg-white"
                              />
                              <span className="text-[10px] text-gray-500 mt-0.5 block">Step rounding (e.g. 0.5kg or 1.0kg increments).</span>
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-gray-700 mb-1">Min Charge Floor (₹) [Optional]</label>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                placeholder="e.g. 500.00"
                                value={newSlab.min_charge}
                                onChange={(e) => setNewSlab({ ...newSlab, min_charge: e.target.value })}
                                className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold text-gray-900 focus:bg-white"
                              />
                              <span className="text-[10px] text-gray-500 mt-0.5 block">Overall minimum floor charge.</span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Step 4: Action Buttons */}
                    <div className="flex items-center justify-end gap-3 pt-1">
                      {editingSlabId && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSlabId(null);
                            setNewSlab({
                              zone: '', from_weight_kg: '0', upto_weight_kg: '', rate: '', rate_basis: 'FLAT',
                              base_rate: '', base_weight_kg: '', increment_step_kg: '1.0', min_charge: '', min_weight_kg: '',
                              service: '', category: 'PARCEL', effective_from: '', effective_to: '',
                            });
                          }}
                          className="px-4 py-2 border border-gray-300 hover:bg-gray-100 text-gray-700 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={slabLoading}
                        onClick={async () => {
                          setSlabError('');
                          setSlabSuccess(null);
                          const from = parseFloat(newSlab.from_weight_kg || '0');
                          const upto = parseFloat(newSlab.upto_weight_kg);
                          const rate = parseFloat(newSlab.rate);
                          if (!newSlab.zone || !newSlab.upto_weight_kg || newSlab.rate === '' || isNaN(rate)) {
                            setSlabError('Zone, Up to weight, and Rate are required.');
                            return;
                          }
                          if (from < 0 || upto <= 0 || rate < 0) {
                            setSlabError('Weights and rates cannot be negative.');
                            return;
                          }
                          if (newSlab.base_rate !== '' && parseFloat(newSlab.base_rate) < 0) {
                            setSlabError('Base charge cannot be negative.');
                            return;
                          }
                          if (newSlab.min_charge !== '' && parseFloat(newSlab.min_charge) < 0) {
                            setSlabError('Min charge floor cannot be negative.');
                            return;
                          }
                          if (newSlab.min_weight_kg !== '' && parseFloat(newSlab.min_weight_kg) < 0) {
                            setSlabError('Min weight cannot be negative.');
                            return;
                          }
                          if (newSlab.increment_step_kg !== '' && parseFloat(newSlab.increment_step_kg) <= 0) {
                            setSlabError('Increment step must be greater than 0.');
                            return;
                          }
                          if (upto <= from) {
                            setSlabError('"Up to weight" must be greater than "from weight".');
                            return;
                          }
                          setSlabLoading(true);
                          try {
                            const payload: any = {
                              zone: newSlab.zone,
                              from_weight_kg: from,
                              upto_weight_kg: upto,
                              rate,
                              rate_basis: newSlab.rate_basis,
                              service: newSlab.service,
                              category: newSlab.category,
                              base_rate: newSlab.base_rate !== '' && !isNaN(parseFloat(newSlab.base_rate)) ? parseFloat(newSlab.base_rate) : null,
                              base_weight_kg: newSlab.base_weight_kg !== '' && !isNaN(parseFloat(newSlab.base_weight_kg)) ? parseFloat(newSlab.base_weight_kg) : null,
                              increment_step_kg: newSlab.increment_step_kg !== '' && !isNaN(parseFloat(newSlab.increment_step_kg)) ? parseFloat(newSlab.increment_step_kg) : 1.0,
                              min_charge: newSlab.min_charge !== '' && !isNaN(parseFloat(newSlab.min_charge)) ? parseFloat(newSlab.min_charge) : null,
                              min_weight_kg: newSlab.min_weight_kg !== '' && !isNaN(parseFloat(newSlab.min_weight_kg)) ? parseFloat(newSlab.min_weight_kg) : null,
                            };
                            if (editingSlabId) {
                              await deliveryPartnersApi.updateSlab(activePartnerCode, editingSlabId, payload);
                              setSlabSuccess(`Updated slab #${editingSlabId} (${newSlab.rate_basis} Zone ${newSlab.zone}) successfully!`);
                              setEditingSlabId(null);
                            } else {
                              await deliveryPartnersApi.createSlab(activePartnerCode, payload);
                              setSlabSuccess(`Added slab: Zone ${newSlab.zone} (${from}–${upto} kg @ ₹${rate}) to matrix!`);
                            }
                            setNewSlab({
                              zone: '', from_weight_kg: '0', upto_weight_kg: '', rate: '', rate_basis: 'FLAT',
                              base_rate: '', base_weight_kg: '', increment_step_kg: '1.0', min_charge: '', min_weight_kg: '',
                              service: '', category: 'PARCEL', effective_from: '', effective_to: '',
                            });
                            await Promise.all([loadPartnerTables(), loadPartners()]);
                          } catch (e: any) {
                            setSlabError(e.message || 'Failed to save slab.');
                          } finally {
                            setSlabLoading(false);
                          }
                        }}
                        className={`px-5 py-2 text-white rounded-lg text-xs font-bold transition-colors shadow-sm flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer ${
                          editingSlabId ? 'bg-amber-600 hover:bg-amber-700' : 'bg-[#1A4A22] hover:bg-[#14501C]'
                        }`}
                      >
                        {slabLoading ? <Loader2 size={13} className="animate-spin" /> : editingSlabId ? <Check size={13} /> : <Plus size={13} />}
                        <span>{editingSlabId ? 'Save Slab Changes' : 'Add Rate Slab'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 2: Country & Zone Map */}
              {activeTab === 'zones' && (
                <div className="p-6 space-y-6">
                  <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                    <div>
                      <h3 className="text-sm font-extrabold text-gray-900">Country &amp; Pincode Zone Mapping</h3>
                      <p className="text-xs text-gray-500">Maps destination countries/regions to {activePartner.name}'s specific pricing zones.</p>
                    </div>
                    <div className="relative w-48">
                      <Search size={13} className="absolute left-3 top-2 text-gray-400" />
                      <input
                        type="text"
                        placeholder="Search country..."
                        value={zoneQuery}
                        onChange={(e) => setZoneQuery(e.target.value)}
                        className="w-full pl-8 pr-3 py-1 text-xs bg-gray-50 border border-gray-200 rounded-lg"
                      />
                    </div>
                  </div>

                  {zoneError && (
                    <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-700 flex items-center justify-between shadow-sm">
                      <div className="flex items-center gap-2">
                        <AlertTriangle size={15} className="text-red-500 shrink-0" />
                        <span>{zoneError}</span>
                      </div>
                      <button onClick={() => setZoneError(null)} className="text-red-400 hover:text-red-700 font-bold ml-2 text-sm">✕</button>
                    </div>
                  )}

                  {zoneSuccess && (
                    <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-semibold text-emerald-800 flex items-center justify-between shadow-sm">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                        <span>{zoneSuccess}</span>
                      </div>
                      <button onClick={() => setZoneSuccess(null)} className="text-emerald-500 hover:text-emerald-800 font-bold ml-2 text-sm">✕</button>
                    </div>
                  )}

                  {/* Zones List */}
                  <div className="max-h-72 overflow-y-auto border border-gray-200 rounded-xl divide-y divide-gray-100 bg-white shadow-sm">
                    {zones.length > 0 ? (
                      zones.map((z) => (
                        <div key={z.id} className="p-3 text-xs flex items-center justify-between gap-3 hover:bg-gray-50/60 transition-colors">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-gray-900 capitalize">{z.country || z.match_value}</span>
                            {z.match_type !== 'COUNTRY' && (
                              <span className="text-gray-600 bg-gray-100 px-1.5 py-0.5 rounded font-mono text-[11px]">
                                {z.match_value}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-gray-500 text-[11px] font-medium">{z.match_type} {z.service ? `· ${z.service}` : ''}</span>
                            {editingZoneId === z.id ? (
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  autoFocus
                                  value={editZoneValue}
                                  onChange={(e) => setEditZoneValue(e.target.value)}
                                  onKeyDown={(e) => { if (e.key === 'Escape') setEditingZoneId(null); }}
                                  className="w-16 px-2 py-0.5 border border-[#1A4A22]/40 rounded-md text-xs font-bold text-center focus:outline-none focus:ring-2 focus:ring-[#1A4A22]/30"
                                />
                                <button
                                  onClick={async () => {
                                    if (!editZoneValue.trim()) return;
                                    try {
                                      await deliveryPartnersApi.updateZone(z.id, { zone: editZoneValue.trim() });
                                      setEditingZoneId(null);
                                      await Promise.all([loadPartnerTables(), loadPartners()]);
                                    } catch (err: any) {
                                      setZoneError(err?.message || 'Failed to update zone mapping.');
                                    }
                                  }}
                                  className="p-1 text-emerald-600 hover:bg-emerald-50 rounded"
                                  title="Save zone"
                                >
                                  <CheckCircle2 size={13} />
                                </button>
                                <button
                                  onClick={() => setEditingZoneId(null)}
                                  className="p-1 text-gray-400 hover:bg-gray-100 rounded"
                                  title="Cancel"
                                >
                                  <X size={13} />
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => { setEditingZoneId(z.id); setEditZoneValue(z.zone); }}
                                className="px-2.5 py-0.5 bg-[var(--brand-light,#EAF5EB)] text-[#1A4A22] font-extrabold rounded-md border border-[var(--brand-tint-border,#C6E6C9)] hover:border-[#1A4A22]/50 inline-flex items-center gap-1 cursor-pointer"
                                title="Click to edit zone"
                              >
                                Zone {z.zone}
                                <Pencil size={10} className="opacity-50" />
                              </button>
                            )}
                            <button
                              onClick={async () => {
                                try {
                                  setDeletingZoneId(z.id);
                                  await deliveryPartnersApi.deleteZone(z.id);
                                  await Promise.all([loadPartnerTables(), loadPartners()]);
                                } catch (err: any) {
                                  setZoneError(err?.message || 'Failed to delete zone mapping.');
                                } finally {
                                  setDeletingZoneId(null);
                                }
                              }}
                              disabled={deletingZoneId === z.id}
                              className="text-gray-400 hover:text-red-600 p-1 rounded transition-colors disabled:opacity-40"
                              title="Delete mapping"
                            >
                              {deletingZoneId === z.id ? <Loader2 size={13} className="animate-spin text-red-500" /> : <Trash2 size={13} />}
                            </button>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="p-8 text-center text-gray-400 text-xs">
                        No country zone mappings configured yet. Use the form below to add one.
                      </div>
                    )}
                  </div>

                  {/* Add Zone Form */}
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                    <div className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                      <Plus size={13} className="text-[#1A4A22]" />
                      <span>Map New Destination Country or Pincode to Zone</span>
                    </div>
                    <div className="flex items-center gap-3 flex-wrap">
                      <select
                        value={newZone.match_type}
                        onChange={(e) => setNewZone({ ...newZone, match_type: e.target.value })}
                        className="px-3 py-2 bg-white border border-gray-200 rounded-lg text-xs font-semibold text-gray-700 focus:outline-none focus:ring-1 focus:ring-[#1A4A22]"
                      >
                        <option value="COUNTRY">Country</option>
                        <option value="POSTCODE_PREFIX">Postcode Prefix</option>
                        <option value="POSTCODE_RANGE">Postcode Range</option>
                      </select>
                      {newZone.match_type !== 'COUNTRY' && (
                        <div className="w-56">
                          <SearchableCountrySelect
                            value={newZone.country}
                            onChange={(name) => setNewZone({ ...newZone, country: name })}
                            placeholder="Select Target Country..."
                          />
                        </div>
                      )}
                      {newZone.match_type === 'COUNTRY' ? (
                        <div className="flex-1 min-w-[200px]">
                          <SearchableCountrySelect
                            value={newZone.match_value}
                            onChange={(name) => setNewZone({ ...newZone, match_value: name })}
                            placeholder="Select Destination Country..."
                          />
                        </div>
                      ) : (
                        <input
                          placeholder="Pincode prefix / range (e.g. 902* or 90200-90299)"
                          value={newZone.match_value}
                          onChange={(e) => setNewZone({ ...newZone, match_value: e.target.value })}
                          onKeyDown={(e) => { if (e.key === 'Enter') handleAddZone(); }}
                          className="px-3 py-2 bg-white border border-gray-200 rounded-lg text-xs font-semibold flex-1 min-w-[180px] font-mono focus:outline-none focus:ring-1 focus:ring-[#1A4A22]"
                        />
                      )}
                      <input
                        placeholder="Zone # (e.g. 7)"
                        value={newZone.zone}
                        onChange={(e) => setNewZone({ ...newZone, zone: e.target.value })}
                        onKeyDown={(e) => { if (e.key === 'Enter') handleAddZone(); }}
                        className="px-3 py-2 bg-white border border-gray-200 rounded-lg text-xs font-semibold w-28 focus:outline-none focus:ring-1 focus:ring-[#1A4A22]"
                      />
                      <input
                        placeholder="Service (optional)"
                        value={newZone.service}
                        onChange={(e) => setNewZone({ ...newZone, service: e.target.value })}
                        onKeyDown={(e) => { if (e.key === 'Enter') handleAddZone(); }}
                        className="px-3 py-2 bg-white border border-gray-200 rounded-lg text-xs font-semibold w-32 focus:outline-none focus:ring-1 focus:ring-[#1A4A22]"
                      />
                      <button
                        onClick={handleAddZone}
                        disabled={zoneLoading}
                        className="px-4 py-2 bg-[#1A4A22] hover:bg-[#14501C] text-white rounded-lg text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shadow-sm transition-all"
                      >
                        {zoneLoading ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                        <span>Map Country Zone</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 3: Fuel, GST & Margins Rubric */}
              {activeTab === 'rubric' && (
                <div className="p-6 space-y-6">
                  <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                    <div>
                      <h3 className="text-sm font-extrabold text-gray-900">Vendor Pricing Rubric &amp; Profit Margins</h3>
                      <p className="text-xs text-gray-500">Configure surcharges, taxes, and margin percentages for {activePartner.name}.</p>
                    </div>
                  </div>

                  {rubricMsg && (
                    <div className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                      rubricMsg.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'
                    }`}>
                      {rubricMsg.type === 'success' ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                      <span>{rubricMsg.text}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                    <NumberField label="Fuel Surcharge %" value={draft.fuel_percentage} onChange={(v) => setDraft({ ...draft, fuel_percentage: v })} />
                    <NumberField label="GST % (blank = 18%)" value={draft.gst_percentage} onChange={(v) => setDraft({ ...draft, gst_percentage: v })} />
                    <NumberField label="AWB Fee (₹)" value={draft.awb_fee} onChange={(v) => setDraft({ ...draft, awb_fee: v })} />
                    <NumberField label="COVID/Emergency Surcharge (₹)" value={draft.covid_surcharge} onChange={(v) => setDraft({ ...draft, covid_surcharge: v })} />
                    <NumberField label="Percentage Surcharge %" value={draft.percentage_surcharge} onChange={(v) => setDraft({ ...draft, percentage_surcharge: v })} />
                    <NumberField label="Per-KG Surcharge (₹)" value={draft.per_kg_surcharge} onChange={(v) => setDraft({ ...draft, per_kg_surcharge: v })} />
                    <NumberField label="Min Chargeable Weight Gate (KG)" value={draft.min_chargeable_weight_kg} onChange={(v) => setDraft({ ...draft, min_chargeable_weight_kg: v })} />
                    <NumberField label="Min Cost Gate (₹)" value={draft.min_cost} onChange={(v) => setDraft({ ...draft, min_cost: v })} />
                    <NumberField label="Configured Gross Margin %" value={draft.margin_percentage} onChange={(v) => setDraft({ ...draft, margin_percentage: v })} />
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      onClick={handleSaveRubric}
                      disabled={savingRubric}
                      className="px-6 py-2.5 bg-[#1A4A22] hover:bg-[#14501C] text-white rounded-xl text-xs font-bold shadow-md transition-colors flex items-center gap-2 disabled:opacity-50"
                    >
                      {savingRubric && <Loader2 size={14} className="animate-spin" />}
                      <span>Save Pricing Rubric</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Tab 4: Zone Surcharges & Rules */}
              {activeTab === 'rules' && (
                <div className="p-6 space-y-6">
                  <div className="pb-2 border-b border-gray-100">
                    <h3 className="text-sm font-extrabold text-gray-900">Zone-Specific Surcharges &amp; Override Margins</h3>
                    <p className="text-xs text-gray-500">Apply custom surcharges or margins for specific high-cost zones.</p>
                  </div>

                  <div className="max-h-56 overflow-y-auto border border-gray-200 rounded-xl divide-y divide-gray-100 bg-white shadow-sm">
                    {zoneRules.length > 0 ? (
                      zoneRules.map((zr) => (
                        <div key={zr.id} className="p-3 text-xs flex items-center justify-between gap-4 hover:bg-gray-50/80 transition-colors">
                          <span className="font-extrabold text-gray-900 bg-gray-100 px-2.5 py-1 rounded-md">Zone {zr.zone}</span>
                          <div className="text-gray-600 flex flex-wrap gap-x-4 gap-y-1 font-semibold text-[11px]">
                            {zr.percentage_surcharge !== null && zr.percentage_surcharge !== undefined && (
                              <span><span className="text-gray-400">Pct Surcharge:</span> <strong className="text-amber-700">{zr.percentage_surcharge}%</strong></span>
                            )}
                            {zr.per_kg_surcharge !== null && zr.per_kg_surcharge !== undefined && (
                              <span><span className="text-gray-400">Per-KG:</span> <strong className="text-purple-700">₹{zr.per_kg_surcharge}/kg</strong></span>
                            )}
                            {zr.min_cost !== null && zr.min_cost !== undefined && (
                              <span><span className="text-gray-400">Min Cost Gate:</span> <strong className="text-blue-700">₹{zr.min_cost}</strong></span>
                            )}
                            {zr.margin_percentage !== null && zr.margin_percentage !== undefined && (
                              <span><span className="text-gray-400">Margin:</span> <strong className="text-emerald-700">{zr.margin_percentage}%</strong></span>
                            )}
                            {zr.margin_flat_inr !== null && zr.margin_flat_inr !== undefined && (
                              <span><span className="text-gray-400">Flat Margin:</span> <strong className="text-emerald-700">₹{zr.margin_flat_inr}</strong></span>
                            )}
                            {zr.margin_per_kg_inr !== null && zr.margin_per_kg_inr !== undefined && (
                              <span><span className="text-gray-400">Per-KG Margin:</span> <strong className="text-emerald-700">₹{zr.margin_per_kg_inr}/kg</strong></span>
                            )}
                          </div>
                          <button
                            onClick={async () => {
                              await deliveryPartnersApi.deleteZoneRule(zr.id);
                              loadPartnerTables();
                            }}
                            className="text-gray-400 hover:text-red-600 p-1.5 rounded-lg hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                            title="Delete zone surcharge rule"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))
                    ) : (
                      <div className="p-8 text-center text-gray-400 text-xs">
                        No zone-specific rules configured. Default vendor rubric applies.
                      </div>
                    )}
                  </div>

                  {/* Add Zone Rule / Surcharge Form */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Plus size={15} className="text-[#1A4A22]" />
                        <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider">Add Zone Surcharge &amp; Margin Override</h4>
                      </div>
                      <span className="text-[10px] text-gray-400">Specific rule takes precedence over default rubric</span>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">Target Zone *</label>
                        <input
                          type="text"
                          placeholder="e.g. 1 or USA"
                          value={newZoneRule.zone}
                          onChange={(e) => setNewZoneRule({ ...newZoneRule, zone: e.target.value })}
                          className="w-full px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#1A4A22]/30"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">Pct Surcharge (%)</label>
                        <input
                          type="number"
                          step="0.1"
                          placeholder="e.g. 5.0"
                          value={newZoneRule.percentage_surcharge}
                          onChange={(e) => setNewZoneRule({ ...newZoneRule, percentage_surcharge: e.target.value })}
                          className="w-full px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#1A4A22]/30"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">Per-KG Surcharge (₹)</label>
                        <input
                          type="number"
                          step="0.01"
                          placeholder="e.g. 25.0"
                          value={newZoneRule.per_kg_surcharge}
                          onChange={(e) => setNewZoneRule({ ...newZoneRule, per_kg_surcharge: e.target.value })}
                          className="w-full px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#1A4A22]/30"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">Min Cost Gate (₹)</label>
                        <input
                          type="number"
                          step="0.01"
                          placeholder="e.g. 500"
                          value={newZoneRule.min_cost}
                          onChange={(e) => setNewZoneRule({ ...newZoneRule, min_cost: e.target.value })}
                          className="w-full px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#1A4A22]/30"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">Margin Override (%)</label>
                        <input
                          type="number"
                          step="0.1"
                          placeholder="e.g. 15.0"
                          value={newZoneRule.margin_percentage}
                          onChange={(e) => setNewZoneRule({ ...newZoneRule, margin_percentage: e.target.value })}
                          className="w-full px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#1A4A22]/30"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">Flat Margin (₹)</label>
                        <input
                          type="number"
                          step="0.01"
                          placeholder="e.g. 100"
                          value={newZoneRule.margin_flat_inr}
                          onChange={(e) => setNewZoneRule({ ...newZoneRule, margin_flat_inr: e.target.value })}
                          className="w-full px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#1A4A22]/30"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">Per-KG Margin (₹)</label>
                        <input
                          type="number"
                          step="0.01"
                          placeholder="e.g. 10"
                          value={newZoneRule.margin_per_kg_inr}
                          onChange={(e) => setNewZoneRule({ ...newZoneRule, margin_per_kg_inr: e.target.value })}
                          className="w-full px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#1A4A22]/30"
                        />
                      </div>

                      <div className="flex items-end">
                        <button
                          type="button"
                          disabled={zoneRuleLoading}
                          onClick={async () => {
                            setZoneRuleError('');
                            setZoneRuleSuccess(null);
                            if (!newZoneRule.zone.trim()) {
                              setZoneRuleError('Target Zone is required.');
                              return;
                            }
                            setZoneRuleLoading(true);
                            try {
                              let cleanZone = newZoneRule.zone.trim();
                              if (cleanZone.toLowerCase().startsWith('zone ')) {
                                cleanZone = cleanZone.slice(5).trim();
                              }
                              await deliveryPartnersApi.createZoneRule(activePartnerCode, {
                                partner_code: activePartnerCode,
                                zone: cleanZone,
                                percentage_surcharge: newZoneRule.percentage_surcharge ? parseFloat(newZoneRule.percentage_surcharge) : null,
                                per_kg_surcharge: newZoneRule.per_kg_surcharge ? parseFloat(newZoneRule.per_kg_surcharge) : null,
                                min_cost: newZoneRule.min_cost ? parseFloat(newZoneRule.min_cost) : null,
                                margin_percentage: newZoneRule.margin_percentage ? parseFloat(newZoneRule.margin_percentage) : null,
                                margin_flat_inr: newZoneRule.margin_flat_inr ? parseFloat(newZoneRule.margin_flat_inr) : null,
                                margin_per_kg_inr: newZoneRule.margin_per_kg_inr ? parseFloat(newZoneRule.margin_per_kg_inr) : null,
                              } as any);
                              setZoneRuleSuccess(`Zone surcharge rule for Zone ${cleanZone} saved!`);
                              setNewZoneRule({
                                zone: '', percentage_surcharge: '', per_kg_surcharge: '', min_cost: '', margin_percentage: '',
                                margin_flat_inr: '', margin_per_kg_inr: '',
                              });
                              await loadPartnerTables();
                            } catch (e: any) {
                              setZoneRuleError(e?.message || 'Failed to add zone surcharge rule.');
                            } finally {
                              setZoneRuleLoading(false);
                            }
                          }}
                          className="w-full px-3 py-2 bg-[#1A4A22] hover:bg-[#14501C] text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-sm disabled:opacity-50"
                        >
                          {zoneRuleLoading ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                          <span>Add Surcharge Rule</span>
                        </button>
                      </div>
                    </div>

                    {zoneRuleError && (
                      <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 font-semibold flex items-center gap-1.5">
                        <AlertTriangle size={13} />
                        <span>{zoneRuleError}</span>
                      </div>
                    )}

                    {zoneRuleSuccess && (
                      <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-700 font-semibold flex items-center gap-1.5">
                        <CheckCircle2 size={13} />
                        <span>{zoneRuleSuccess}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Tab 5: Bulk Excel / PDF Import */}
              {activeTab === 'import' && (
                <div className="p-6 space-y-6">
                  <div className="pb-2 border-b border-gray-100">
                    <h3 className="text-sm font-extrabold text-gray-900">Rule-Based Rate Sheet Import</h3>
                    <p className="text-xs text-gray-500">Upload official {activePartner.name} rate sheet (Excel / PDF). Automatically parsed by weight &amp; zone.</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <label className="px-4 py-2.5 bg-white border border-gray-300 rounded-xl text-xs font-bold text-gray-800 cursor-pointer hover:bg-gray-50 flex items-center gap-2 shadow-sm">
                      <Upload size={14} className="text-gray-500" />
                      <span>Dry-Run Preview</span>
                      <input
                        type="file"
                        className="hidden"
                        accept=".xlsx,.xls,.pdf,.csv"
                        onChange={(e) => e.target.files?.[0] && handleImportFile(e.target.files[0], true)}
                      />
                    </label>

                    <label className="px-4 py-2.5 bg-[#1A4A22] hover:bg-[#14501C] text-white rounded-xl text-xs font-bold cursor-pointer flex items-center gap-2 shadow-md">
                      <Upload size={14} />
                      <span>Import &amp; Commit Rate Card</span>
                      <input
                        type="file"
                        className="hidden"
                        accept=".xlsx,.xls,.pdf,.csv"
                        onChange={(e) => e.target.files?.[0] && handleImportFile(e.target.files[0], false)}
                      />
                    </label>

                    {importing && <Loader2 size={16} className="animate-spin text-[#1A4A22]" />}
                  </div>

                  {importResult && (
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-2">
                      <div className="font-bold text-slate-900 flex items-center gap-2">
                        {importResult.warnings.length === 0 ? <CheckCircle2 size={15} className="text-emerald-600" /> : <AlertTriangle size={15} className="text-[var(--brand-dark,#1A4A22)]" />}
                        <span>{importResult.dry_run ? 'Dry-Run Preview Result' : 'Import Committed Successfully'}</span>
                      </div>
                      <p className="text-slate-600">
                        Found {importResult.zones_found ?? importResult.zones_imported ?? 0} zones and {importResult.slabs_found ?? importResult.slabs_imported ?? 0} rate slabs in file.
                      </p>
                      {importResult.warnings.map((w, i) => (
                        <div key={i} className="text-[var(--brand-dark,#1A4A22)] font-semibold">⚠ {w}</div>
                      ))}
                      {importResult.preview_rows && (
                        <ZonePreviewTable rows={importResult.preview_rows} />
                      )}
                    </div>
                  )}
                </div>
              )}

            </div>
          </div>

          {/* Side Column: Live Rate Test Bench */}
          <div className="lg:col-span-4 xl:col-span-3 space-y-6">
            <div className="bg-white rounded-2xl border border-gray-100 p-6 shadow-sm space-y-5">
              <div className="flex items-center gap-2.5 pb-3 border-b border-gray-100">
                <div className="p-2 bg-[var(--brand-light,#EAF5EB)] text-[#1A4A22] rounded-xl">
                  <Calculator size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-gray-900">Live Rate Test Bench</h3>
                  <p className="text-xs text-gray-500">Test live output with country-aware postal code &amp; zones</p>
                </div>
              </div>

              {testError && (
                <div className="p-3 bg-red-50 text-red-700 border border-red-200 rounded-xl text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle size={14} />
                  <span>{testError}</span>
                </div>
              )}

              <form onSubmit={handleTestRateEngine} className="space-y-3.5">
                {/* Vendor Selector */}
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Target Courier Vendor</label>
                  <select
                    value={testForm.target_vendor}
                    onChange={(e) => {
                      setTestForm(prev => ({ ...prev, target_vendor: e.target.value }));
                      setTestResults(null);
                    }}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700/30"
                  >
                    <option value="ALL">🌐 All Active Vendors (Compare All)</option>
                    {partners.map(p => (
                      <option key={p.code} value={p.code}>
                        {p.name} ({p.code}) — {p.pricing_mode === 'RATE_CARD' ? 'Own Card' : 'Derived'}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Destination Country */}
                <div className="relative">
                  <div className="flex justify-between items-center mb-1">
                    <label className="block text-[11px] font-bold text-gray-700">Destination Country *</label>
                    <button
                      type="button"
                      onClick={() => {
                        setIsCustomCountry(!isCustomCountry);
                        setCountryDropdownOpen(false);
                        setTestResults(null);
                        setTestZoneInfo(null);
                        if (isCustomCountry) {
                          setTestForm(prev => ({ ...prev, destination_country: 'United States' }));
                        } else {
                          setTestForm(prev => ({ ...prev, destination_country: '' }));
                        }
                      }}
                      className="text-[10px] text-emerald-700 hover:text-emerald-800 font-bold underline cursor-pointer"
                    >
                      {isCustomCountry ? 'Choose from canonical list' : 'Type custom'}
                    </button>
                  </div>

                  {isCustomCountry ? (
                    <input
                      type="text"
                      required
                      placeholder="Type country name (e.g. Iceland, Monaco)..."
                      value={testForm.destination_country}
                      onChange={(e) => {
                        setTestForm(prev => ({ ...prev, destination_country: e.target.value }));
                        setTestResults(null);
                        setTestZoneInfo(null);
                      }}
                      className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700/30"
                    />
                  ) : (
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setCountryDropdownOpen(!countryDropdownOpen)}
                        className="w-full px-3 py-2 bg-gray-50 hover:bg-white border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 flex items-center justify-between transition-colors shadow-sm cursor-pointer text-left focus:ring-2 focus:ring-emerald-700/30"
                      >
                        <span className="truncate flex items-center gap-2">
                          <span>{getCountryFlag(testForm.destination_country)}</span>
                          <span>{testForm.destination_country || 'Select destination country...'}</span>
                        </span>
                        <ChevronDown size={14} className={`text-gray-500 shrink-0 transition-transform ${countryDropdownOpen ? 'rotate-180 text-emerald-700' : ''}`} />
                      </button>

                      {countryDropdownOpen && (
                        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white border border-gray-200 rounded-xl shadow-2xl overflow-hidden">
                          <div className="p-2 border-b border-gray-100 bg-gray-50/80">
                            <div className="relative">
                              <Search size={13} className="absolute left-2.5 top-2.5 text-gray-400" />
                              <input
                                type="text"
                                autoFocus
                                placeholder="Search country name or ISO code..."
                                value={countrySearchFilter}
                                onChange={(e) => setCountrySearchFilter(e.target.value)}
                                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-700 font-medium"
                              />
                            </div>
                          </div>

                          <div className="max-h-56 overflow-y-auto divide-y divide-gray-50 text-xs">
                            {CANONICAL_COUNTRIES
                              .filter((c) =>
                                c.name.toLowerCase().includes(countrySearchFilter.toLowerCase()) ||
                                c.code.toLowerCase().includes(countrySearchFilter.toLowerCase())
                              )
                              .map((c) => {
                                const isSelected = testForm.destination_country === c.name;
                                return (
                                  <button
                                    key={c.code}
                                    type="button"
                                    onClick={() => {
                                      const canonical = resolveCanonicalCountry(c.name);
                                      const destCountry = canonical ? canonical.name : c.name;
                                      setTestForm(prev => {
                                        const isPcValid = validatePostalCode(destCountry, prev.destination_postal_code).valid;
                                        return {
                                          ...prev,
                                          destination_country: destCountry,
                                          destination_postal_code: isPcValid ? prev.destination_postal_code : '',
                                        };
                                      });
                                      setCountryDropdownOpen(false);
                                      setCountrySearchFilter('');
                                      setTestResults(null);
                                      setTestZoneInfo(null);
                                    }}
                                    className={`w-full px-3 py-2 text-left flex items-center justify-between transition-colors cursor-pointer ${
                                      isSelected
                                        ? 'bg-emerald-50 text-emerald-900 font-bold'
                                        : 'hover:bg-gray-50 text-gray-700 font-medium'
                                    }`}
                                  >
                                    <span className="flex items-center gap-2">
                                      <span>{c.flag}</span>
                                      <span>{c.name}</span>
                                      <span className="text-[10px] text-gray-400 font-mono">({c.code})</span>
                                    </span>
                                    {isSelected && <Check size={13} className="text-emerald-700" />}
                                  </button>
                                );
                              })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Destination Postal Code */}
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">
                    Destination Postal / Zip Code <span className="text-gray-400 font-normal">(optional for country-wide, required for remote/prefix zones)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 90210, M5V 2T6, SW1A 1AA..."
                    value={testForm.destination_postal_code}
                    onChange={(e) => {
                      setTestForm(prev => ({ ...prev, destination_postal_code: e.target.value }));
                      setTestResults(null);
                    }}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700/30 uppercase placeholder:normal-case font-mono"
                  />
                  {testForm.destination_postal_code && (
                    (() => {
                      const pcCheck = validatePostalCode(testForm.destination_country, testForm.destination_postal_code);
                      if (!pcCheck.valid) {
                        return (
                          <p className="text-[10px] text-amber-600 font-medium mt-1">
                            Format hint: {pcCheck.hint} {pcCheck.example ? `(e.g. ${pcCheck.example})` : ''}
                          </p>
                        );
                      }
                      return null;
                    })()
                  )}
                </div>

                {/* Reactive Debounced Zone Resolution Indicator */}
                <div className="p-2.5 rounded-xl bg-gray-50 border border-gray-200 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <Globe size={14} className="text-gray-500 shrink-0" />
                    <span className="font-semibold text-gray-700">Resolved Zone:</span>
                  </div>
                  {resolvingTestZone ? (
                    <span className="flex items-center gap-1.5 text-[11px] text-gray-500 font-medium">
                      <Loader2 size={12} className="animate-spin text-emerald-700" />
                      <span>Resolving...</span>
                    </span>
                  ) : testZoneInfo ? (
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-black text-[11px]">
                        Zone {testZoneInfo.zone}
                      </span>
                      <span className="text-[10px] text-gray-500">
                        via {testZoneInfo.match_type}{testZoneInfo.match_value ? ` (${testZoneInfo.match_value})` : ''}
                      </span>
                    </div>
                  ) : (
                    <span className="text-[11px] text-gray-400 italic">No zone mapped</span>
                  )}
                </div>

                {/* Weight & Category */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">Scale Weight (kg) *</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      required
                      value={testForm.actual_weight}
                      onChange={(e) => {
                        setTestForm(prev => ({ ...prev, actual_weight: Number(e.target.value) }));
                        setTestResults(null);
                      }}
                      className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700/30"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">Category *</label>
                    <select
                      value={testForm.category}
                      onChange={(e) => {
                        setTestForm(prev => ({ ...prev, category: e.target.value }));
                        setTestResults(null);
                      }}
                      className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700/30"
                    >
                      <option value="documents">Documents</option>
                      <option value="parcel">Parcel</option>
                      <option value="clothing">Clothing</option>
                      <option value="electronics">Electronics</option>
                    </select>
                  </div>
                </div>

                {/* Package Dimensions (L x W x H in cm) */}
                <div className="space-y-1">
                  <div className="flex justify-between items-center">
                    <label className="block text-[11px] font-bold text-gray-700">Dimensions (L × W × H cm)</label>
                    {(() => {
                      const volWeight = ((Number(testForm.length) || 0) * (Number(testForm.width) || 0) * (Number(testForm.height) || 0)) / 5000;
                      const chgWeight = Math.max(Number(testForm.actual_weight) || 0, volWeight);
                      return (
                        <span className="text-[10px] font-mono text-gray-500 font-bold">
                          Vol: {volWeight.toFixed(2)}kg • Chg: {chgWeight.toFixed(2)}kg
                        </span>
                      );
                    })()}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="number"
                      placeholder="L"
                      min="1"
                      value={testForm.length || ''}
                      onChange={(e) => {
                        setTestForm(prev => ({ ...prev, length: Number(e.target.value) || 0 }));
                        setTestResults(null);
                      }}
                      className="px-2.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 text-center focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700/30"
                    />
                    <input
                      type="number"
                      placeholder="W"
                      min="1"
                      value={testForm.width || ''}
                      onChange={(e) => {
                        setTestForm(prev => ({ ...prev, width: Number(e.target.value) || 0 }));
                        setTestResults(null);
                      }}
                      className="px-2.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 text-center focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700/30"
                    />
                    <input
                      type="number"
                      placeholder="H"
                      min="1"
                      value={testForm.height || ''}
                      onChange={(e) => {
                        setTestForm(prev => ({ ...prev, height: Number(e.target.value) || 0 }));
                        setTestResults(null);
                      }}
                      className="px-2.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 text-center focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700/30"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={testingRate}
                  className="w-full py-2.5 bg-slate-900 hover:bg-black text-white rounded-xl text-xs font-bold transition-all shadow-md flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {testingRate ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                  <span>{testingRate ? 'Computing Live Carrier Rates...' : 'Calculate Live Test Rate'}</span>
                </button>
              </form>

              {testResults && (
                <div className="space-y-3 pt-3 border-t border-gray-100">
                  <div className="flex items-center justify-between">
                    <h4 className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                      Engine Rate Outputs ({testResults.length})
                    </h4>
                    <span className="text-[10px] text-gray-500 font-medium">
                      Route: India ➔ {testForm.destination_country} {testForm.destination_postal_code ? `(${testForm.destination_postal_code})` : ''}
                    </span>
                  </div>

                  {testResults.length === 0 ? (
                    <div className="p-4 text-center text-xs text-gray-500 bg-gray-50 rounded-xl border border-gray-200">
                      No rates found for {testForm.destination_country}. Ensure zone mappings and rate slabs are configured.
                    </div>
                  ) : (
                    <div className="space-y-2.5 max-h-80 overflow-y-auto">
                      {testResults.map((opt, i) => (
                        <div key={i} className="p-3.5 bg-gray-50 hover:bg-white border border-gray-200 rounded-xl text-xs space-y-2 transition-all shadow-xs">
                          <div className="flex justify-between items-start">
                            <div>
                              <div className="font-extrabold text-gray-900 text-sm flex items-center gap-1.5">
                                <span>{opt.courier_name}</span>
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-gray-200/80 text-gray-700">
                                  {opt.service_name}
                                </span>
                              </div>
                              <div className="text-[11px] text-gray-500 mt-0.5">
                                Transit: <span className="font-bold text-gray-700">{opt.estimated_days}</span> • Chg: {opt.chargeable_weight}kg
                              </div>
                            </div>
                            <div className="text-right">
                              <span className="text-base font-black text-[#1A4A22]">₹{opt.total.toLocaleString()}</span>
                            </div>
                          </div>

                          {/* Zone & Carrier Resolution Badge */}
                          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-gray-200/70 text-[10px]">
                            <div className="flex items-center gap-1.5">
                              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-extrabold">
                                Zone {opt.zone || testZoneInfo?.zone || 'N/A'}
                              </span>
                              <span className="font-mono text-gray-600 font-bold">
                                {opt.carrier_code || opt.courier_code || 'CARRIER'}
                              </span>
                            </div>
                            <span className="text-gray-500">
                              Matched via: <strong className="text-gray-700">{opt.zone_match_type || 'Standard'}</strong> {opt.zone_match_value ? `(${opt.zone_match_value})` : ''}
                            </span>
                          </div>

                          {/* Surcharge & Margin Breakdown */}
                          <div className="grid grid-cols-3 gap-1 pt-1 text-[10px] text-gray-500 bg-white/70 p-1.5 rounded-lg border border-gray-100">
                            <div>Base: <span className="font-bold text-gray-800">₹{opt.base_rate}</span></div>
                            <div>Fuel: <span className="font-bold text-gray-800">₹{opt.fuel_surcharge}</span></div>
                            <div>GST: <span className="font-bold text-gray-800">₹{opt.gst_amount || 0}</span></div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

        </div>
      )}

      {/* Upload Rate Card from PC Modal */}
      {showUploadModal && (
        <PortalModal onClose={() => setShowUploadModal(false)}>
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-3 border-b border-gray-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center">
                  <Upload size={18} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">Upload Rate Card from PC</h3>
                  <p className="text-xs text-gray-500">Select courier vendor and upload rate sheet from your computer</p>
                </div>
              </div>
              <button onClick={() => setShowUploadModal(false)} className="text-gray-400 hover:text-gray-600 text-lg leading-none">×</button>
            </div>

            {/* Vendor Selector */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-gray-700">Target Courier Vendor *</label>
              <select
                value={uploadPartnerCode}
                onChange={(e) => setUploadPartnerCode(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-700/30"
              >
                <option value="ALL">
                  🌐 All Courier Vendors (Master Rate Guide .md)
                </option>
                {partners.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name} ({p.code}) — {p.pricing_mode === 'RATE_CARD' ? 'Own Rate Card' : 'Derived'}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-gray-500">
                Supported formats: <strong>Master Guide</strong> (.md), <strong>DHL</strong> (.xlsx), <strong>FedEx</strong> (.pdf / .xlsx), <strong>Atlantic</strong> (.xlsx).
              </p>
            </div>

            {/* File Dropzone / Picker */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-gray-700">Select File from Your PC *</label>
              <label className={`border-2 border-dashed rounded-xl p-6 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all ${
                selectedFile ? 'border-emerald-500 bg-emerald-50/40' : 'border-gray-200 hover:border-emerald-600 bg-gray-50/50 hover:bg-gray-50'
              }`}>
                <input
                  type="file"
                  accept=".xlsx,.xls,.pdf,.csv,.md,.markdown"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileSelection(f);
                  }}
                />
                <div className="w-11 h-11 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center">
                  <Upload size={22} />
                </div>
                {selectedFile ? (
                  <div className="text-center">
                    <p className="text-sm font-bold text-gray-900">{selectedFile.name}</p>
                    <p className="text-xs text-gray-500 font-medium mt-0.5">
                      {(selectedFile.size / 1024).toFixed(1)} KB • Click to choose another file
                    </p>
                  </div>
                ) : (
                  <div className="text-center">
                    <p className="text-sm font-bold text-gray-800">Click to browse or drag & drop</p>
                    <p className="text-xs text-gray-500 mt-0.5">Rate Card Sheet (.xlsx, .pdf) or Master Rate Guide (.md)</p>
                  </div>
                )}
              </label>
            </div>

            {uploadModalError && (
              <div className="p-3.5 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-medium flex items-start gap-2">
                <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                <span>{uploadModalError}</span>
              </div>
            )}

            {/* Result Preview Box if available */}
            {uploadModalResult && (
              <div className="p-4 bg-gray-50 border border-gray-200 rounded-xl text-xs space-y-2.5">
                <div className="flex items-center gap-2 font-bold text-gray-900">
                  {uploadModalResult.warnings.length === 0 ? (
                    <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle size={16} className="text-amber-600 shrink-0" />
                  )}
                  <span>
                    {(uploadModalResult as any).message || (uploadModalResult.dry_run ? 'Dry-Run Verification Passed' : 'Rates Committed to Database!')}
                  </span>
                </div>
                {(uploadModalResult as any).partners_updated && (uploadModalResult as any).partners_updated.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 text-[11px] text-gray-600">
                    <span className="font-semibold text-gray-700">Couriers Updated:</span>
                    {(uploadModalResult as any).partners_updated.map((code: string) => (
                      <span key={code} className="px-1.5 py-0.5 bg-emerald-100/70 text-emerald-800 font-bold rounded">
                        {code}
                      </span>
                    ))}
                  </div>
                )}
                <p className="text-gray-600">
                  Found <strong>{uploadModalResult.zones_found ?? uploadModalResult.zones_imported ?? 0} zones</strong> and{' '}
                  <strong>{uploadModalResult.slabs_found ?? uploadModalResult.slabs_imported ?? 0} rate slabs</strong>.
                </p>
                {(uploadModalResult as any).sample_quotes && (uploadModalResult as any).sample_quotes.length > 0 && (
                  <div className="mt-2 border-t border-gray-200 pt-2 space-y-1">
                    <p className="font-bold text-[11px] text-gray-700">Sample Live Quotes Verified:</p>
                    <div className="grid grid-cols-2 gap-1.5 max-h-28 overflow-y-auto font-mono text-[10px]">
                      {(uploadModalResult as any).sample_quotes.slice(0, 6).map((q: any, i: number) => (
                        <div key={i} className="bg-white p-1.5 rounded border border-gray-200">
                          <span className="font-bold capitalize">{q.destination}</span> ({q.weight_kg}kg): ₹{q.customer_total?.toLocaleString()}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {uploadModalResult.warnings.length > 0 && (
                  <div className="text-amber-800 font-mono text-[11px] bg-amber-50 p-2 rounded border border-amber-200 space-y-1 max-h-32 overflow-y-auto">
                    {uploadModalResult.warnings.map((w, i) => (
                      <p key={i}>• {w}</p>
                    ))}
                  </div>
                )}
                {uploadModalResult.preview_rows && (
                  <ZonePreviewTable rows={uploadModalResult.preview_rows} />
                )}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                className="px-4 py-2.5 border border-gray-200 text-gray-700 rounded-xl text-xs font-semibold hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedFile || uploadLoading}
                onClick={() => handleModalImport(true)}
                className="flex-1 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-800 rounded-xl text-xs font-bold transition-all disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                {uploadLoading && uploadDryRun ? <Loader2 size={14} className="animate-spin" /> : null}
                <span>Preview (Dry Run)</span>
              </button>
              <button
                type="button"
                disabled={!selectedFile || uploadLoading}
                onClick={() => handleModalImport(false)}
                className="flex-1 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold shadow-md transition-all disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                {uploadLoading && !uploadDryRun ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                <span>Import & Save Rates</span>
              </button>
            </div>

            {/* Server seed fallback link */}
            <div className="pt-3 border-t border-gray-100 text-center">
              <span className="text-xs text-gray-500">Need to restore standard defaults? </span>
              <button
                type="button"
                onClick={async () => {
                  await handleSeedFromDoc();
                  setShowUploadModal(false);
                }}
                disabled={seedingDoc}
                className="text-xs text-emerald-700 hover:text-emerald-800 font-bold underline cursor-pointer disabled:opacity-50"
              >
                {seedingDoc ? 'Seeding from /doc...' : 'Seed rate cards from server (/doc) folder'}
              </button>
            </div>
          </div>
        </PortalModal>
      )}

      {/* Add New Vendor Modal */}
      {showAddVendorModal && (
        <PortalModal onClose={() => setShowAddVendorModal(false)}>
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-5">
            <div className="flex justify-between items-center pb-3 border-b border-gray-100">
              <h3 className="text-lg font-bold text-gray-900">Add New Courier Vendor</h3>
              <button onClick={() => setShowAddVendorModal(false)} className="text-gray-400 hover:text-gray-600">×</button>
            </div>

            <form onSubmit={handleCreatePartner} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Vendor Code *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. SKYNET"
                  value={newVendorCode}
                  onChange={(e) => setNewVendorCode(e.target.value.toUpperCase())}
                  className="w-full px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm font-semibold uppercase"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Display Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Skynet Express Worldwide"
                  value={newVendorName}
                  onChange={(e) => setNewVendorName(e.target.value)}
                  className="w-full px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Pricing Mode</label>
                <select
                  value={newVendorMode}
                  onChange={(e) => setNewVendorMode(e.target.value as any)}
                  className="w-full px-3.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm font-semibold"
                >
                  <option value="RATE_CARD">Own Rate Card Sheet</option>
                  <option value="DERIVED">Derived (Multiplier off another partner)</option>
                </select>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddVendorModal(false)}
                  className="flex-1 py-2.5 border border-gray-200 text-gray-700 rounded-xl text-xs font-semibold hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingVendor}
                  className="flex-1 py-2.5 bg-[#1A4A22] hover:bg-[#14501C] text-white rounded-xl text-xs font-bold shadow-md disabled:opacity-50"
                >
                  {creatingVendor ? 'Adding...' : 'Add Vendor'}
                </button>
              </div>
            </form>
          </div>
        </PortalModal>
      )}

      {/* Edit Vendor Modal */}
      {showEditVendorModal && activePartner && (
        <PortalModal onClose={() => setShowEditVendorModal(false)}>
          <div className="p-6 bg-white rounded-2xl max-w-md w-full shadow-2xl">
            <h3 className="text-lg font-extrabold text-gray-900 mb-4">Edit Vendor Details: {activePartner.code}</h3>
            <form onSubmit={handleUpdateVendor} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Vendor Name</label>
                <input
                  type="text"
                  required
                  value={editVendorName}
                  onChange={(e) => setEditVendorName(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1A4A22]/30 transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Pricing Mode</label>
                <select
                  value={editVendorMode}
                  onChange={(e) => setEditVendorMode(e.target.value as any)}
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1A4A22]/30 transition-all"
                >
                  <option value="RATE_CARD">RATE_CARD (Has own pricing sheets)</option>
                  <option value="DERIVED">DERIVED (Based on another vendor)</option>
                </select>
              </div>

              {editVendorMode === 'DERIVED' && (
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Reference Vendor Code</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. DHL"
                    value={editVendorRef}
                    onChange={(e) => setEditVendorRef(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1A4A22]/30 transition-all"
                  />
                  <p className="text-[10px] text-gray-500 mt-1">Which RATE_CARD vendor should this be based on?</p>
                </div>
              )}

              <div className="pt-4 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowEditVendorModal(false)}
                  className="px-4 py-2 text-xs font-bold text-gray-600 hover:text-gray-900 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updatingVendor}
                  className="px-6 py-2 bg-[#1A4A22] hover:bg-[#14501C] text-white rounded-xl text-xs font-bold transition-colors shadow-sm disabled:opacity-50 flex items-center gap-2"
                >
                  {updatingVendor && <Loader2 size={14} className="animate-spin" />}
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </PortalModal>
      )}
    </div>
  );
}
