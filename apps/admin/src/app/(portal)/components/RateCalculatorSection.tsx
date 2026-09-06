'use client';

import React, { useState } from 'react';
import { pricingApi, deliveryPartnersApi, CourierOption, PricingResponse } from '@/lib/api';
import { Loader2, Calculator, Search, Globe, Shield, RefreshCw, AlertCircle, CheckCircle, Package, ArrowRight, Sparkles, DollarSign } from 'lucide-react';
import PageIntro from './PageIntro';

const TOP_DESTINATIONS = [
  'United Kingdom',
  'United States',
  'United Arab Emirates',
  'Canada',
  'Australia',
  'Singapore',
  'Germany',
  'Saudi Arabia',
  'France',
  'Malaysia',
  'New Zealand',
  'Qatar',
];

export default function RateCalculatorSection() {
  const [destinationCountry, setDestinationCountry] = useState('United Kingdom');
  const [actualWeight, setActualWeight] = useState('1.0');
  const [category, setCategory] = useState('documents');
  const [length, setLength] = useState('');
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');
  const [isCommercial, setIsCommercial] = useState(false);
  const [isFoodHerbal, setIsFoodHerbal] = useState(false);
  const [isMedicine, setIsMedicine] = useState(false);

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
  const chargeablePreview = Math.max(grossWeight, volWeight);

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
      setError('Please enter a destination country.');
      setLoading(false);
      return;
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
      const breakdown = res?.breakdown || [];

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

  return (
    <div className="max-w-5xl space-y-6">
      <PageIntro
        icon={Calculator}
        title="Freight Rate Calculator"
        description="Simulate live carrier quotes, volumetric divisors, surcharges, and margin rules for customer inquiries."
      />

      {/* Main Calculator Card */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
        
        {/* Destination Shortcuts */}
        <div className="p-4 bg-emerald-50/50 border-b border-gray-200">
          <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2 flex items-center gap-1.5">
            <Globe size={13} className="text-[#2C6E35]" /> Popular Trade Lanes
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TOP_DESTINATIONS.map(c => (
              <button
                key={c}
                type="button"
                onClick={() => setDestinationCountry(c)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  destinationCountry.toLowerCase() === c.toLowerCase()
                    ? 'bg-[#2C6E35] text-white shadow-xs'
                    : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-100'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        {/* Input Form */}
        <form onSubmit={handleCalculate} className="p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            
            {/* Destination Country */}
            <div>
              <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                Destination Country *
              </label>
              <input 
                type="text" 
                required 
                value={destinationCountry} 
                onChange={e => setDestinationCountry(e.target.value)} 
                placeholder="e.g. United Kingdom"
                className="w-full px-3.5 py-2.5 border-2 border-gray-200 rounded-xl text-sm font-semibold text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]" 
              />
            </div>

            {/* Actual Weight */}
            <div>
              <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                Dead Weight (kg) *
              </label>
              <input 
                type="number" 
                step="0.05"
                min="0.05"
                required 
                value={actualWeight} 
                onChange={e => setActualWeight(e.target.value)} 
                className="w-full px-3.5 py-2.5 border-2 border-gray-200 rounded-xl text-sm font-semibold text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]" 
              />
            </div>

            {/* Category */}
            <div>
              <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                Package Category
              </label>
              <select 
                value={category} 
                onChange={e => setCategory(e.target.value)} 
                className="w-full px-3.5 py-2.5 border-2 border-gray-200 rounded-xl text-sm font-semibold text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#2C6E35]/30 focus:border-[#2C6E35]"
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
          <div className="bg-gray-50/80 border border-gray-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            
            {/* Box Dimensions */}
            <div>
              <span className="block text-[11px] font-bold text-gray-600 uppercase tracking-wider mb-2">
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
                    className="w-full px-3 py-1.5 border border-gray-200 rounded-lg text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-[#2C6E35]"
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
                    className="w-full px-3 py-1.5 border border-gray-200 rounded-lg text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-[#2C6E35]"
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
                    className="w-full px-3 py-1.5 border border-gray-200 rounded-lg text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-[#2C6E35]"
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
              <span className="block text-[11px] font-bold text-gray-600 uppercase tracking-wider mb-1">
                Special Item Clearances
              </span>
              <div className="flex flex-wrap gap-3 text-xs font-semibold text-gray-700">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isCommercial}
                    onChange={e => setIsCommercial(e.target.checked)}
                    className="rounded text-[#2C6E35] focus:ring-[#2C6E35]"
                  />
                  <span>Commercial CSB-V</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isFoodHerbal}
                    onChange={e => setIsFoodHerbal(e.target.checked)}
                    className="rounded text-[#2C6E35] focus:ring-[#2C6E35]"
                  />
                  <span>Food/Herbal Special</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isMedicine}
                    onChange={e => setIsMedicine(e.target.checked)}
                    className="rounded text-[#2C6E35] focus:ring-[#2C6E35]"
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
              disabled={loading} 
              className="px-8 py-3 bg-[#2C6E35] hover:bg-[#1A4A22] text-white font-bold rounded-xl transition-all flex items-center justify-center gap-2 shadow-sm disabled:opacity-50 cursor-pointer text-sm"
            >
              {loading ? <Loader2 size={16} className="animate-spin" /> : <Calculator size={16} />}
              <span>{loading ? 'Querying Carriers…' : 'Calculate Carrier Rates'}</span>
            </button>
          </div>
        </form>

        {/* Results Area */}
        <div className="p-6 border-t border-slate-100 bg-slate-50/50">
          
          {error && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs font-bold flex items-center gap-2 mb-4">
              <AlertCircle size={16} className="shrink-0 text-red-500" />
              <span>{error}</span>
            </div>
          )}

          {options.length > 0 && (
            <div className="space-y-4 animate-in fade-in duration-200">
              <div className="flex items-center justify-between">
                <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-1.5">
                  <Package size={16} className="text-emerald-600" />
                  Available Courier Options ({options.length})
                </h3>
                {response && (
                  <span className="text-[11px] font-semibold text-slate-500 bg-white px-3 py-1 rounded-full border border-slate-200 shadow-2xs">
                    Billed for {response.chargeable_weight} kg (GST 18% inclusive)
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {options.map((opt, i) => (
                  <div 
                    key={i} 
                    className="bg-white p-5 border border-slate-200 rounded-2xl flex flex-col justify-between hover:border-emerald-500 hover:shadow-lg hover:-translate-y-0.5 transition-all group"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div>
                          <div className="font-black text-base text-slate-900 group-hover:text-emerald-700 transition-colors">
                            {opt.courier_name}
                          </div>
                          <div className="text-xs text-slate-500 font-medium mt-0.5">
                            {opt.service_name} • Transit: <b className="text-slate-800">{opt.estimated_days}</b>
                          </div>
                        </div>
                        <span className="text-[10px] font-extrabold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200/80 shadow-2xs">
                          Verified Route
                        </span>
                      </div>

                      <div className="space-y-1.5 text-xs text-slate-600 pt-3 border-t border-slate-100">
                        <div className="flex justify-between">
                          <span>Base Tariff:</span>
                          <span className="font-bold text-slate-800">₹{opt.base_rate.toLocaleString('en-IN')}</span>
                        </div>
                        {opt.fuel_surcharge > 0 && (
                          <div className="flex justify-between text-slate-500">
                            <span>Fuel Surcharge:</span>
                            <span>+₹{opt.fuel_surcharge.toLocaleString('en-IN')}</span>
                          </div>
                        )}
                        {opt.gst > 0 && (
                          <div className="flex justify-between text-slate-500">
                            <span>GST (18%):</span>
                            <span>+₹{opt.gst.toLocaleString('en-IN')}</span>
                          </div>
                        )}
                        {opt.special_surcharges > 0 && (
                          <div className="flex justify-between text-[var(--brand-dark,#1A4A22)] font-medium">
                            <span>Special Handling:</span>
                            <span>+₹{opt.special_surcharges.toLocaleString('en-IN')}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="pt-4 mt-3 border-t border-slate-100 flex items-center justify-between">
                      <span className="text-xs text-slate-400 font-semibold uppercase tracking-wider">Total Invoiced</span>
                      <div className="font-black text-2xl text-emerald-700">
                        ₹{opt.total.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!loading && options.length === 0 && !error && (
            <div className="text-center py-12 text-slate-400">
              <Search size={36} className="mx-auto mb-3 text-slate-300" />
              <p className="text-xs font-semibold text-slate-500">
                Select destination country and enter package weight above to calculate live courier rates.
              </p>
            </div>
          )}

        </div>

      </div>
    </div>
  );
}
