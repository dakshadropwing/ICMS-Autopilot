'use client';

/**
 * Hub Inward Handover Modal (Client Correction Point 4):
 * Captures:
 * 1. Calibrated scale weight (kg) with live discrepancy detection vs booked weight.
 * 2. Parcel / Scale evidence photo capture or file upload.
 * 3. Seal number / hub inward notes.
 * Submits to POST /api/field/hub-inward.
 */

import { useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Loader2,
  Scale,
  UploadCloud,
  Warehouse,
  X,
} from 'lucide-react';
import { RunSheetJob } from '@/lib/api';

interface HubInwardModalProps {
  job: RunSheetJob;
  onClose: () => void;
  onDone: (message: string) => void;
}

export default function HubInwardModal({ job, onClose, onDone }: HubInwardModalProps) {
  const bookedWeight = Number(job.chargeable_weight || job.actual_weight || 1.0);
  const [scaleWeight, setScaleWeight] = useState<string>(bookedWeight > 0 ? bookedWeight.toFixed(2) : '1.00');
  const [hubNotes, setHubNotes] = useState('');
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoName, setPhotoName] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedWeight = parseFloat(scaleWeight) || 0;
  const isDiscrepancy = parsedWeight > bookedWeight + 0.05; // > 50g tolerance
  const diffKg = (parsedWeight - bookedWeight).toFixed(2);

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setPhotoPreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedWeight <= 0) {
      setError('Please enter a valid scale weight greater than 0.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('uniex_token') : null;
      const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
      
      const res = await fetch(`${apiBase}/api/field/hub-inward`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          booking_number: job.booking_number,
          hub_notes: `[Weight: ${parsedWeight} kg | Discrepancy: ${isDiscrepancy ? `+${diffKg}kg` : 'None'}] ${hubNotes}`.trim(),
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || 'Failed to complete hub inward scan.');
      }

      onDone(
        `Parcel ${job.booking_number} verified & received at hub (${parsedWeight} kg).${
          isDiscrepancy ? ' Flagged for weight discrepancy review.' : ''
        }`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to record hub inward.');
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-gray-100 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 bg-[#F9FBF9]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)] flex items-center justify-center">
              <Warehouse size={18} />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#171A17]">Hub Inward & Handover</h3>
              <p className="text-xs text-gray-500 font-normal">AWB / Booking #{job.booking_number}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-gray-200 text-gray-400 hover:text-gray-700 flex items-center justify-center transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Content Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-medium text-red-700 flex items-start gap-2">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Shipment Meta Card */}
          <div className="grid grid-cols-2 gap-3 p-3.5 bg-gray-50 rounded-2xl border border-gray-100 text-xs">
            <div>
              <span className="text-gray-400 uppercase font-medium text-[10px]">Sender / Origin</span>
              <p className="font-medium text-gray-800 mt-0.5 truncate">{job.contact_name || 'Customer'}</p>
              <p className="text-gray-500 text-[11px] truncate">{job.city || 'Origin Hub'}</p>
            </div>
            <div>
              <span className="text-gray-400 uppercase font-medium text-[10px]">Destination Country</span>
              <p className="font-medium text-gray-800 mt-0.5">{job.country || 'International'}</p>
              <p className="text-gray-500 text-[11px]">Booked Wt: <strong className="text-gray-700">{bookedWeight.toFixed(2)} kg</strong></p>
            </div>
          </div>

          {/* 1. Calibrated Scale Weight Input */}
          <div>
            <label className="flex items-center justify-between text-xs font-medium text-gray-700 mb-1.5">
              <span className="flex items-center gap-1.5">
                <Scale size={14} className="text-[var(--brand-dark,#1A4A22)]" />
                Calibrated Scale Weight (kg) *
              </span>
              <span className="text-[11px] text-gray-500 font-normal">Booked: {bookedWeight.toFixed(2)} kg</span>
            </label>
            <div className="relative">
              <input
                type="number"
                step="0.01"
                min="0.05"
                required
                value={scaleWeight}
                onChange={(e) => setScaleWeight(e.target.value)}
                className="w-full px-4 py-3 bg-white border border-gray-200 rounded-xl text-base font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-[var(--brand-dark,#1A4A22)]/25"
                placeholder="e.g. 2.50"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-medium text-gray-400">
                KG
              </span>
            </div>

            {/* Live Weight Discrepancy Indicator */}
            {isDiscrepancy ? (
              <div className="mt-2 p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs font-normal text-amber-800 flex items-start gap-2 animate-in fade-in duration-150">
                <AlertTriangle size={15} className="mt-0.5 text-amber-600 shrink-0" />
                <div>
                  <strong>Weight Discrepancy Detected:</strong> Measured weight is +{diffKg} kg higher than booked. This shipment will require extra freight settlement.
                </div>
              </div>
            ) : (
              <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-emerald-700 font-medium">
                <CheckCircle2 size={13} />
                <span>Weight verification compliant (matches declared range)</span>
              </div>
            )}
          </div>

          {/* 2. Parcel & Scale Evidence Photo Capture */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1.5">
              Parcel &amp; Scale Photo (Proof of Weight &amp; Condition)
            </label>

            {photoPreview ? (
              <div className="relative rounded-2xl overflow-hidden border border-gray-200 bg-gray-50 aspect-video flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoPreview} alt="Scale Evidence" className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => { setPhotoPreview(null); setPhotoName(null); }}
                  className="absolute top-2 right-2 p-1.5 bg-black/70 hover:bg-black text-white rounded-full transition-colors"
                  title="Remove Photo"
                >
                  <X size={14} />
                </button>
                <div className="absolute bottom-2 left-2 bg-black/60 backdrop-blur-xs text-white text-[10px] font-medium px-2.5 py-1 rounded-lg">
                  {photoName || 'Evidence Photo Attached'}
                </div>
              </div>
            ) : (
              <label className="flex flex-col items-center justify-center p-6 border-2 border-dashed border-gray-200 hover:border-[var(--brand-dark,#1A4A22)] rounded-2xl cursor-pointer bg-gray-50/70 hover:bg-gray-50 transition-colors">
                <div className="w-10 h-10 rounded-full bg-white shadow-xs flex items-center justify-center text-gray-500 mb-2">
                  <Camera size={20} />
                </div>
                <span className="text-xs font-medium text-gray-700">Capture or Upload Photo</span>
                <span className="text-[11px] text-gray-400 mt-0.5">Scale dial and packaging condition (PNG / JPG)</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={handlePhotoSelect}
                />
              </label>
            )}
          </div>

          {/* 3. Hub Notes & Seal Number */}
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Hub Inward Notes / Seal &amp; Security Bag ID
            </label>
            <input
              type="text"
              value={hubNotes}
              onChange={(e) => setHubNotes(e.target.value)}
              placeholder="e.g. Seal #UNX-9982 · Packaging sound · Counter scale #2"
              className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium text-gray-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--brand-dark,#1A4A22)]/25"
            />
          </div>

          {/* Actions */}
          <div className="pt-2 flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-medium transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 flex items-center justify-center gap-2 py-3 bg-[#1A4A22] hover:bg-[#143B1B] text-white rounded-xl text-xs font-medium shadow-md transition-colors disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>Verifying...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 size={14} />
                  <span>Confirm Hub Inward</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
