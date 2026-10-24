'use client';

import React, { useState, useEffect, useRef } from 'react';
import { deliveryPartnersApi, CourierOption, PricingResponse, ZoneResolutionResult } from '@/lib/api';
import { CANONICAL_COUNTRIES, resolveCanonicalCountry, getCountryFlag, getCountryIsoCode } from '@/lib/countries';
import { validatePostalCode } from '@/lib/validation';
import {
  Loader2, Calculator, Search, Globe, AlertCircle, Package,
  CheckCircle2, AlertTriangle, ChevronDown, Check, MapPin, Tag
} from 'lucide-react';
import PageIntro from './PageIntro';

export default function RateCalculatorSection() {
  const [destinationCountry, setDestinationCountry] = useState('United States');
  const [destinationPostalCode, setDestinationPostalCode] = useState('90210');
  const [postalError, setPostalError] = useState('');
  
  // Country dropdown state
  const [countryDropdownOpen, setCountryDropdownOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const countryPickerRef = useRef<HTMLDivElement>(null);

  // Reactive Zone Resolution State
  const [resolvingZone, setResolvingZone] = useState(false);
  const [resolvedZone, setResolvedZone] = useState<ZoneResolutionResult | null>(null);

  // Weight and dimensions
  const [actualWeight, setActualWeight] = useState('1.0');
  const [category, setCategory] = useState('documents');
  const [length, setLength] = useState('');
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');
  const [isCommercial, setIsCommercial] = useState(false);
  const [isFoodHerbal, setIsFoodHerbal] = useState(false);
  const [isMedicine, setIsMedicine] = useState(false);

  // Calculation state
  const [response, setResponse] = useState<PricingResponse | null>(null);
  const [options, setOptions] = useState<CourierOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Volumetric weight preview
  const l = parseFloat(length) || 0;
  const w = parseFloat(width) || 0;
  const h = parseFloat(height) || 0;
  const volWeight = l && w && h ? (l * w * h) / 5000 : 0;
  const grossWeight = parseFloat(actualWeight) || 0;
  const chargeablePreview = grossWeight;

  // Close country picker on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (countryPickerRef.current && !countryPickerRef.current.contains(e.target as Node)) {
        setCountryDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Invalidate previous quotes and zone immediately on country change
  const handleCountrySelect = (cName: string) => {
    setDestinationCountry(cName);
    setCountryDropdownOpen(false);
    setCountrySearch('');
    // Clear resolved zone & options immediately
    setResponse(null);
    setOptions([]);
    setResolvedZone(null);
    setError('');

    // Re-validate postcode under the new country context
    if (destinationPostalCode.trim()) {
      const v = validatePostalCode(destinationPostalCode.trim(), cName);
      if (!v.valid) {
        setPostalError(v.message || `Invalid postal code for ${cName}`);
      } else {
        setPostalError('');
      }
    } else {
      setPostalError('');
    }
  };

  // Invalidate previous quotes and zone immediately on postcode change
  const handlePostalCodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setDestinationPostalCode(val);
    setResponse(null);
    setOptions([]);
    setResolvedZone(null);
    setError('');

    if (val.trim()) {
      const v = validatePostalCode(val.trim(), destinationCountry);
      if (!v.valid) {
        setPostalError(v.message || `Invalid postal code for ${destinationCountry}`);
      } else {
        setPostalError('');
      }
    } else {
      setPostalError('');
    }
  };

  // Debounced reactive zone resolution against backend
  useEffect(() => {
    const canonical = resolveCanonicalCountry(destinationCountry);
    const countryName = canonical ? canonical.name : destinationCountry.trim();
    if (!countryName) {
      setResolvedZone(null);
      setResolvingZone(false);
      return;
    }

    let active = true;
    setResolvingZone(true);

    const timer = setTimeout(async () => {
      try {
        const res = await deliveryPartnersApi.resolveZone({
          code: 'DHL',
          country: countryName,
          postal_code: destinationPostalCode.trim() || undefined,
        });
        if (!active) return;
        setResolvedZone(res);
      } catch {
        if (!active) return;
        setResolvedZone(null);
      } finally {
        if (active) setResolvingZone(false);
      }
    }, 280);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [destinationCountry, destinationPostalCode]);

  const handleCalculate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setOptions([]);
    setResponse(null);

    const weightNum = parseFloat(actualWeight);
    if (isNaN(weightNum) || weightNum <= 0) {
      setError('Please enter a valid actual weight greater than 0 kg.');
      setLoading(false);
      return;
    }

    if (weightNum > 5000) {
      setError('Actual weight exceeds maximum allowed (5000 kg).');
      setLoading(false);
      return;
    }

    if (!destinationCountry.trim()) {
      setError('Please enter or select a destination country.');
      setLoading(false);
      return;
    }

    // Check postal code validity if provided
    if (destinationPostalCode.trim()) {
      const pValid = validatePostalCode(destinationPostalCode.trim(), destinationCountry);
      if (!pValid.valid) {
        setPostalError(pValid.message || `Invalid postal code for ${destinationCountry}`);
        setError(`Please correct destination postal code: ${pValid.message}`);
        setLoading(false);
        return;
      }
    }

    if (
      (length && (isNaN(l) || l < 0)) ||
      (width && (isNaN(w) || w < 0)) ||
      (height && (isNaN(h) || h < 0))
    ) {
      setError('Box dimensions must be positive numbers.');
      setLoading(false);
      return;
    }

    try {
      const res = await deliveryPartnersApi.calculateBreakdown({
        destination_country: destinationCountry.trim(),
        destination_postal_code: destinationPostalCode.trim() || undefined,
        actual_weight: weightNum,
        length: l > 0 ? l : undefined,
        width: w > 0 ? w : undefined,
        height: h > 0 ? h : undefined,
        category,
        is_commercial: isCommercial,
        is_food_herbal: isFoodHerbal,
        is_medicine: isMedicine,
      });

      const quote = res?.quote;
      setResponse(quote);
      setOptions(quote?.options || []);

      if (!quote?.options || quote.options.length === 0) {
        setError(`No active courier routes configured for "${destinationCountry}". Check Destination Lanes in settings.`);
      }
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Unable to connect to pricing engine.';
      setError(errMsg);
    } finally {
      setLoading(false);
    }
  };

  const canonicalCountry = resolveCanonicalCountry(destinationCountry);

  return (
    <div className="crm-smooth max-w-5xl flex flex-col gap-6">
      <PageIntro
        icon={Calculator}
        title="Freight Rate Calculator"
        description="Simulate live carrier quotes with strict country-aware postal code and zone matching, volumetric divisors, and surcharges."
      />

      {/* Main Calculator Card */}
      <div className="premium-bezel overflow-hidden">
        
        {/* Popular Destination Shortcuts */}
        <div className="p-4 bg-emerald-50/50 dark:bg-emerald-500/15 border-b border-gray-200 dark:border-white/10">
          <div className="text-[11px] font-bold text-gray-500 dark:text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
            <Globe size={13} className="text-[var(--brand-primary)]" /> Popular Trade Lanes (Click to Switch)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CANONICAL_COUNTRIES.filter(c => c.popular).map(c => {
              const isActive = destinationCountry.toLowerCase() === c.name.toLowerCase();
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => handleCountrySelect(c.name)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                      : 'bg-[var(--bg-card)] text-gray-700 dark:text-slate-300 border border-gray-200 dark:border-white/10 hover:bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10'
                  }`}
                >
                  <span>{c.flag}</span>
                  <span>{c.name}</span>
                  <span className={`text-[10px] font-bold ${isActive ? 'text-white/80' : 'text-gray-400 dark:text-slate-500'}`}>
                    {c.code}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Input Form */}
        <form onSubmit={handleCalculate} className="p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            
            {/* Destination Country Picker */}
            <div className="relative" ref={countryPickerRef}>
              <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                Destination Country *
              </label>
              
              <button
                type="button"
                onClick={() => setCountryDropdownOpen(!countryDropdownOpen)}
                className="w-full px-3.5 py-2.5 border-2 border-gray-200 dark:border-white/10 hover:border-gray-300 rounded-xl text-sm font-semibold text-gray-900 dark:text-white bg-[var(--bg-card)] flex items-center justify-between transition-colors shadow-2xs cursor-pointer focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]"
              >
                <div className="flex items-center gap-2 truncate">
                  <span className="text-lg">{getCountryFlag(destinationCountry)}</span>
                  <span className="truncate">{destinationCountry || 'Select country...'}</span>
                  {canonicalCountry && (
                    <span className="px-1.5 py-0.5 bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 text-gray-600 dark:text-slate-400 rounded text-[10px] font-mono font-bold">
                      {canonicalCountry.code}
                    </span>
                  )}
                </div>
                <ChevronDown size={16} className={`text-gray-400 dark:text-slate-500 transition-transform ${countryDropdownOpen ? 'rotate-180 text-emerald-700' : ''}`} />
              </button>

              {countryDropdownOpen && (
                <div className="premium-bezel absolute left-0 right-0 top-full mt-1.5 z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
                  <div className="p-2 border-b border-gray-100 dark:border-white/10 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5">
                    <div className="relative">
                      <Search size={14} className="absolute left-3 top-2.5 text-gray-400 dark:text-slate-500" />
                      <input
                        type="text"
                        autoFocus
                        placeholder="Search destination country (e.g. US, Canada, UK)..."
                        value={countrySearch}
                        onChange={e => setCountrySearch(e.target.value)}
                        className="w-full pl-9 pr-3 py-1.5 text-xs bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
                      />
                    </div>
                  </div>

                  <div className="max-h-60 overflow-y-auto divide-y divide-gray-50 dark:divide-white/10 text-xs">
                    {CANONICAL_COUNTRIES
                      .filter(c =>
                        c.name.toLowerCase().includes(countrySearch.toLowerCase()) ||
                        c.code.toLowerCase().includes(countrySearch.toLowerCase()) ||
                        c.aliases.some(a => a.includes(countrySearch.toLowerCase()))
                      )
                      .map(c => {
                        const isSelected = destinationCountry.toLowerCase() === c.name.toLowerCase();
                        return (
                          <button
                            key={c.code}
                            type="button"
                            onClick={() => handleCountrySelect(c.name)}
                            className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between transition-colors cursor-pointer ${
                              isSelected ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-900 font-bold' : 'hover:bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 text-gray-700 dark:text-slate-300'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <span className="text-base">{c.flag}</span>
                              <span className="font-semibold">{c.name}</span>
                              <span className="text-[10px] text-gray-400 dark:text-slate-500 font-mono">({c.code})</span>
                            </div>
                            {isSelected && <Check size={14} className="text-emerald-700" />}
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>

            {/* Destination Postal Code */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 uppercase tracking-wider">
                  Destination Postcode / ZIP <span className="text-[10px] text-gray-500 lowercase font-normal">(optional)</span>
                </label>
                <span className="text-[10px] text-gray-500 dark:text-slate-400 font-medium">
                  {canonicalCountry?.code ? `Scoped to ${canonicalCountry.code}` : 'Country-specific'}
                </span>
              </div>
              <div className="relative">
                <MapPin size={15} className="absolute left-3 top-3 text-gray-400 dark:text-slate-500" />
                <input
                  type="text"
                  value={destinationPostalCode}
                  onChange={handlePostalCodeChange}
                  placeholder={
                    destinationCountry.toLowerCase().includes('united states') ? 'e.g. 90210' :
                    destinationCountry.toLowerCase().includes('canada') ? 'e.g. M5V 2T6' :
                    destinationCountry.toLowerCase().includes('united kingdom') ? 'e.g. SW1A 1AA' :
                    destinationCountry.toLowerCase().includes('india') ? 'e.g. 600001' :
                    'e.g. 90210, M5V 2T6, etc.'
                  }
                  className={`w-full pl-9 pr-3.5 py-2.5 border-2 rounded-xl text-sm font-semibold text-gray-900 dark:text-white bg-[var(--bg-card)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 ${
                    postalError ? 'border-red-300 focus:border-red-500 bg-red-50/20 dark:bg-red-500/10' : 'border-gray-200 dark:border-white/10 focus:border-[var(--brand-primary)]'
                  }`}
                />
              </div>
              {postalError && (
                <p className="text-[11px] text-red-600 font-semibold mt-1 flex items-center gap-1">
                  <AlertCircle size={12} /> {postalError}
                </p>
              )}
            </div>

          </div>

          {/* Live Reactive Zone Resolution Feedback Banner */}
          <div className="rounded-xl border transition-all p-3 text-xs flex items-center justify-between bg-[var(--bg-surface)] border-[var(--border-soft)]">
            <div className="flex items-center gap-2">
              {resolvingZone ? (
                <>
                  <Loader2 size={14} className="animate-spin text-amber-600 shrink-0" />
                  <span className="font-semibold text-amber-800">
                    Resolving zone for {destinationCountry} {destinationPostalCode ? `(${destinationPostalCode})` : ''}...
                  </span>
                </>
              ) : resolvedZone?.is_matched ? (
                <>
                  <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                  <div>
                    <span className="font-bold text-gray-900 dark:text-white">{resolvedZone.message}</span>
                    <span className="text-[11px] text-gray-500 dark:text-slate-400 block">
                      Vendor: <strong>{resolvedZone.partner_code}</strong> · Target Country: <strong>{resolvedZone.country}</strong>
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <AlertTriangle size={15} className="text-amber-500 shrink-0" />
                  <span className="font-medium text-amber-900">
                    {resolvedZone?.message || `Ready to resolve zone for ${destinationCountry}`}
                  </span>
                </>
              )}
            </div>

            {resolvedZone?.is_matched && (
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800">
                  {resolvedZone.match_type?.replace('_', ' ') || 'COUNTRY'}
                </span>
                <span className="px-2.5 py-1 rounded-lg text-xs font-black bg-[var(--brand-primary)] text-white shadow-2xs">
                  Zone {resolvedZone.zone}
                </span>
              </div>
            )}
          </div>

          {/* Weight & Category */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Actual Weight */}
            <div>
              <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                Dead Weight (kg) *
              </label>
              <input 
                type="number" 
                step="0.05"
                min="0.05"
                required 
                value={actualWeight} 
                onChange={e => {
                  setActualWeight(e.target.value);
                  setResponse(null);
                  setOptions([]);
                }} 
                className="w-full px-3.5 py-2.5 border-2 border-gray-200 dark:border-white/10 rounded-xl text-sm font-semibold text-gray-900 dark:text-white bg-[var(--bg-card)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]" 
              />
            </div>

            {/* Category */}
            <div>
              <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                Package Category
              </label>
              <select 
                value={category} 
                onChange={e => {
                  setCategory(e.target.value);
                  setResponse(null);
                  setOptions([]);
                }} 
                className="w-full px-3.5 py-2.5 border-2 border-gray-200 dark:border-white/10 rounded-xl text-sm font-semibold text-gray-900 dark:text-white bg-[var(--bg-card)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30 focus:border-[var(--brand-primary)]"
              >
                <option value="documents">Documents & Printed Papers</option>
                <option value="parcel">Commercial Sample / Non-Document Parcel</option>
                <option value="food">Homemade Food Items & Sweets (FDA Compliant)</option>
                <option value="medicines">Prescription Medicines (Form 12B / Doctor Rx)</option>
                <option value="electronics">Electronics & Batteries (IATA UN3480 DGR)</option>
                <option value="cosmetics">Cosmetics, Powders & Liquids (MSDS)</option>
                <option value="garments">Readymade Garments & Textiles</option>
                <option value="excess_baggage">Personal Effects & Excess Baggage</option>
              </select>
            </div>
          </div>

          {/* Box Dimensions & Surcharge Toggles */}
          <div className="bg-gray-50/80 dark:bg-gray-500/20 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            
            {/* Box Dimensions */}
            <div>
              <span className="block text-[11px] font-bold text-gray-600 dark:text-slate-400 uppercase tracking-wider mb-2">
                Box Dimensions (Optional — for Volumetric Calculation)
              </span>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    placeholder="L (cm)"
                    value={length}
                    onChange={e => setLength(e.target.value)}
                    className="w-full px-3 py-1.5 border border-gray-200 dark:border-white/10 rounded-lg text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
                  />
                </div>
                <div>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    placeholder="W (cm)"
                    value={width}
                    onChange={e => setWidth(e.target.value)}
                    className="w-full px-3 py-1.5 border border-gray-200 dark:border-white/10 rounded-lg text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
                  />
                </div>
                <div>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    placeholder="H (cm)"
                    value={height}
                    onChange={e => setHeight(e.target.value)}
                    className="w-full px-3 py-1.5 border border-gray-200 dark:border-white/10 rounded-lg text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
                  />
                </div>
              </div>
              {volWeight > 0 && (
                <p className="text-[11px] text-emerald-800 font-bold mt-1.5">
                  Volumetric: {volWeight.toFixed(2)} kg ➔ Chargeable: {chargeablePreview.toFixed(2)} kg
                </p>
              )}
            </div>

            {/* Surcharge Flags */}
            <div className="space-y-2">
              <span className="block text-[11px] font-bold text-gray-600 dark:text-slate-400 uppercase tracking-wider mb-1">
                Special Item Clearances
              </span>
              <div className="flex flex-wrap gap-3 text-xs font-semibold text-gray-700 dark:text-slate-300">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isCommercial}
                    onChange={e => setIsCommercial(e.target.checked)}
                    className="rounded text-[var(--brand-primary)] focus:ring-[var(--brand-primary)]"
                  />
                  <span>Commercial CSB-V</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isFoodHerbal}
                    onChange={e => setIsFoodHerbal(e.target.checked)}
                    className="rounded text-[var(--brand-primary)] focus:ring-[var(--brand-primary)]"
                  />
                  <span>Food/Herbal Special</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isMedicine}
                    onChange={e => setIsMedicine(e.target.checked)}
                    className="rounded text-[var(--brand-primary)] focus:ring-[var(--brand-primary)]"
                  />
                  <span>Medicine / Pharma</span>
                </label>
              </div>
            </div>

          </div>

          {/* Submit Button */}
          <div className="flex justify-end">
            <button 
              type="submit" 
              disabled={loading || resolvingZone} 
              className="px-8 py-3 bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white font-bold rounded-xl transition-all flex items-center justify-center gap-2 shadow-sm disabled:opacity-50 cursor-pointer text-sm"
            >
              {loading ? <Loader2 size={16} className="animate-spin" /> : <Calculator size={16} />}
              <span>{loading ? 'Calculating Live Rates…' : 'Calculate Carrier Rates'}</span>
            </button>
          </div>
        </form>

        {/* Results Area */}
        <div className="p-6 border-t border-slate-100 dark:border-white/10 bg-[var(--bg-surface)]/50">
          
          {error && (
            <div className="p-4 bg-red-50 dark:bg-red-500/15 border border-red-200 rounded-xl text-red-700 text-xs font-bold flex items-center gap-2 mb-4">
              <AlertCircle size={16} className="shrink-0 text-red-500" />
              <span>{error}</span>
            </div>
          )}

          {options.length > 0 && (
            <div className="space-y-4 animate-in fade-in duration-200">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="font-extrabold text-sm text-[var(--text-primary)] flex items-center gap-1.5">
                  <Package size={16} className="text-emerald-600" />
                  Available Carrier Options ({options.length})
                </h3>
                {response && (
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)] bg-[var(--bg-card)] px-3 py-1 rounded-full border border-[var(--border-soft)] shadow-2xs">
                    Destination: <strong className="text-[var(--text-primary)]">{response.destination_country}</strong>
                    {response.destination_postal_code ? ` (${response.destination_postal_code})` : ''} · Billed for {response.chargeable_weight} kg
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {options.map((opt, i) => {
                  const displayZone = opt.zone || (resolvedZone?.zone ?? '—');
                  const matchType = opt.zone_match_type || resolvedZone?.match_type || 'COUNTRY';
                  const matchDesc = matchType === 'POSTCODE_PREFIX' ? 'Postcode Prefix' :
                                    matchType === 'POSTCODE_RANGE' ? 'Postcode Range' : 'Country Default';

                  return (
                    <div 
                      key={i} 
                      className="premium-bezel p-5 flex flex-col justify-between hover:border-emerald-500 hover: hover:-translate-y-0.5 transition-all group"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-black text-base text-[var(--text-primary)] group-hover:text-emerald-700 transition-colors">
                                {opt.courier_name}
                              </span>
                              {opt.carrier_code && (
                                <span className="px-2 py-0.5 bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 text-gray-700 dark:text-slate-300 rounded text-[10px] font-black uppercase">
                                  {opt.carrier_code}
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-[var(--text-muted)] font-medium mt-0.5">
                              {opt.service_name} • Transit: <b className="text-[var(--text-primary)]">{opt.estimated_days}</b>
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-1">
                            <span className="px-2.5 py-0.5 bg-emerald-50 dark:bg-emerald-500/15 text-[var(--brand-hover)] border border-emerald-200 font-black rounded-md text-xs shadow-2xs">
                              Zone {displayZone}
                            </span>
                            <span className="text-[10px] font-bold text-gray-500 dark:text-slate-400 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 px-2 py-0.5 rounded border border-gray-100 dark:border-white/10">
                              {matchDesc}
                            </span>
                          </div>
                        </div>

                        <div className="space-y-1.5 text-xs text-[var(--text-secondary)] pt-3 border-t border-slate-100 dark:border-white/10">
                          <div className="flex justify-between">
                            <span>Base Tariff:</span>
                            <span className="font-bold text-[var(--text-primary)]">₹{opt.base_rate.toLocaleString('en-IN')}</span>
                          </div>
                          {opt.fuel_surcharge > 0 && (
                            <div className="flex justify-between text-[var(--text-muted)]">
                              <span>Fuel Surcharge:</span>
                              <span>+₹{opt.fuel_surcharge.toLocaleString('en-IN')}</span>
                            </div>
                          )}
                          {opt.gst > 0 && (
                            <div className="flex justify-between text-[var(--text-muted)]">
                              <span>GST (18%):</span>
                              <span>+₹{opt.gst.toLocaleString('en-IN')}</span>
                            </div>
                          )}
                          {opt.special_surcharges > 0 && (
                            <div className="flex justify-between text-[var(--brand-hover)] font-medium">
                              <span>Special Handling:</span>
                              <span>+₹{opt.special_surcharges.toLocaleString('en-IN')}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="pt-4 mt-3 border-t border-slate-100 dark:border-white/10 flex items-center justify-between">
                        <span className="text-xs text-[var(--text-muted)] font-semibold uppercase tracking-wider">Total Invoiced</span>
                        <div className="font-black text-2xl text-emerald-700">
                          ₹{opt.total.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {!loading && options.length === 0 && !error && (
            <div className="text-center py-12 text-[var(--text-muted)]">
              <Search size={36} className="mx-auto mb-3 text-slate-300 dark:text-slate-700" />
              <p className="text-xs font-semibold text-[var(--text-muted)]">
                Select destination country, optional destination postcode, and package weight above to calculate live carrier rates.
              </p>
            </div>
          )}

        </div>

      </div>
    </div>
  );
}
