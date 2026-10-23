'use client';

/**
 * Hub Inward Handover Modal:
 * 1. Visual Verification of Photos submitted by the Pickup Executive (package photo & scale photo).
 * 2. Handover photo capture of the parcel while receiving at the hub.
 * 3. Calibrated scale weight (kg) with live discrepancy detection vs booked weight.
 * 4. Security seal number / hub inward notes.
 * Submits to POST /api/field/hub-inward via fieldApi.hubInward() and documentsApi.
 */

import { useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileCheck,
  Loader2,
  Package,
  Scale,
  Warehouse,
  X,
} from 'lucide-react';
import { documentsApi, fieldApi, RunSheetJob } from '@/lib/api';
import FullScreenPortal from '@/components/FullScreenPortal';
import { useAppTheme } from '@/contexts/AppThemeContext';

interface HubInwardModalProps {
  job: RunSheetJob;
  onClose: () => void;
  onDone: (message: string) => void;
}

export default function HubInwardModal({ job, onClose, onDone }: HubInwardModalProps) {
  const appTheme = useAppTheme();
  const bookedWeight = Number(job.chargeable_weight || job.actual_weight || 1.0);
  const [scaleWeight, setScaleWeight] = useState<string>(bookedWeight > 0 ? bookedWeight.toFixed(2) : '1.00');
  const [sealNumber, setSealNumber] = useState('');
  const [hubNotes, setHubNotes] = useState('');
  
  // Handover Photo State (captured while receiving at hub counter)
  const [handoverFile, setHandoverFile] = useState<File | null>(null);
  const [handoverPreview, setHandoverPreview] = useState<string | null>(job.handover_photo_url || null);
  const [handoverPhotoName, setHandoverPhotoName] = useState<string | null>(null);

  // Verification Checklist State
  const [photosVerified, setPhotosVerified] = useState(false);
  const [previewingPhoto, setPreviewingPhoto] = useState<{ url: string; title: string } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedWeight = parseFloat(scaleWeight) || 0;
  const isDiscrepancy = parsedWeight > bookedWeight + 0.05; // > 50g tolerance
  const diffKg = (parsedWeight - bookedWeight).toFixed(2);

  const hasPickupPhotos = Boolean(job.package_photo_url || job.scale_photo_url);

  const handleHandoverPhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setHandoverFile(file);
    setHandoverPhotoName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setHandoverPreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedWeight <= 0) {
      setError('Please enter a valid scale weight greater than 0.');
      return;
    }
    if (hasPickupPhotos && !photosVerified) {
      setError('Please check the verification acknowledgement confirming the parcel condition matches the pickup photos.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      let finalHandoverPhotoUrl = handoverPreview;

      // If a real file was selected, upload it directly to storage
      if (handoverFile) {
        try {
          const uploaded = await documentsApi.uploadHandoverPhoto(job.id, handoverFile);
          if (uploaded?.handover_photo_url) {
            finalHandoverPhotoUrl = uploaded.handover_photo_url;
          }
        } catch {
          // If dedicated upload fails, fallback to passing photo_data
        }
      }

      await fieldApi.hubInward({
        booking_number: job.booking_number,
        actual_weight: parsedWeight,
        seal_number: sealNumber.trim() || null,
        hub_notes: hubNotes.trim() || null,
        photo_data: finalHandoverPhotoUrl,
        handover_photo_url: finalHandoverPhotoUrl,
      });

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
    <FullScreenPortal>
      <div data-app-theme={appTheme} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
        <div className="bg-[#F8FAFC] dark:bg-[var(--bg-card)] relative w-full max-w-xl max-h-[92dvh] flex flex-col rounded-3xl shadow-2xl border border-gray-100 dark:border-white/10 overflow-hidden animate-in fade-in zoom-in-95 duration-200">

          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-white/10 bg-[var(--bg-card)] flex-shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 flex items-center justify-center border border-emerald-100">
                <Warehouse size={20} />
              </div>
              <div>
                <h3 className="text-base font-black text-[var(--text-primary)]">Hub Inward &amp; Parcel Handover</h3>
                <p className="text-xs text-gray-500 dark:text-slate-400 font-medium">AWB / Booking #{job.booking_number}</p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-full hover:bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 text-gray-400 hover:text-gray-700 dark:text-slate-300 flex items-center justify-center transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          {/* Content Form */}
          <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1">
            {error && (
              <div className="p-3 bg-red-50 dark:bg-red-500/15 border border-red-200 rounded-2xl text-xs font-semibold text-red-700 flex items-start gap-2">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Shipment Meta Card */}
            <div className="grid grid-cols-2 gap-3 p-3.5 bg-[var(--bg-card)] rounded-2xl border border-gray-200 dark:border-white/10 text-xs">
              <div>
                <span className="text-gray-400 dark:text-slate-500 uppercase font-bold text-[10px]">Sender / Origin</span>
                <p className="font-bold text-gray-800 dark:text-slate-200 mt-0.5 truncate">{job.contact_name || 'Customer'}</p>
                <p className="text-gray-500 dark:text-slate-400 text-[11px] truncate">{job.city || 'Origin City'}</p>
              </div>
              <div>
                <span className="text-gray-400 dark:text-slate-500 uppercase font-bold text-[10px]">Destination</span>
                <p className="font-bold text-gray-800 dark:text-slate-200 mt-0.5 truncate">{job.country || 'International'}</p>
                <p className="text-gray-500 dark:text-slate-400 text-[11px]">
                  Booked Wt: <strong className="text-gray-700 dark:text-slate-300">{bookedWeight.toFixed(2)} kg</strong>
                </p>
              </div>
            </div>

            {/* 1. VERIFY PICKUP EXECUTIVE EVIDENCE PHOTOS */}
            <div className="bg-[var(--bg-card)] rounded-2xl border border-gray-200 dark:border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileCheck size={16} className="text-emerald-700" />
                  <h4 className="text-xs font-black text-gray-900 dark:text-white uppercase tracking-wide">
                    1. Verify Pickup Executive Submission
                  </h4>
                </div>
                {hasPickupPhotos ? (
                  <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 px-2.5 py-0.5 rounded-full">
                    Photos Submitted
                  </span>
                ) : (
                  <span className="text-[10px] font-bold uppercase tracking-wider bg-amber-100 dark:bg-amber-500/15 text-amber-800 px-2.5 py-0.5 rounded-full">
                    No Pickup Photos
                  </span>
                )}
              </div>

              {hasPickupPhotos ? (
                <div>
                  <p className="text-xs text-gray-600 dark:text-slate-400 mb-2.5 leading-relaxed">
                    Review the photos submitted by the pickup executive at doorstep collection to verify condition and scale reading before accepting handover.
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    {/* Package Photo */}
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold text-gray-500 dark:text-slate-400 uppercase tracking-wider block">
                        Parcel Doorstep Photo
                      </span>
                      {job.package_photo_url ? (
                        <div
                          onClick={() => setPreviewingPhoto({ url: job.package_photo_url!, title: 'Pickup Executive Parcel Photo' })}
                          className="group relative rounded-xl overflow-hidden border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 aspect-video cursor-pointer hover:border-emerald-500 transition-colors"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={job.package_photo_url}
                            alt="Pickup parcel"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold gap-1">
                            <Eye size={14} /> View
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-xl border border-dashed border-gray-200 dark:border-white/10 p-4 text-center text-[11px] text-gray-400 dark:text-slate-500 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5">
                          No parcel photo recorded
                        </div>
                      )}
                    </div>

                    {/* Scale Photo */}
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold text-gray-500 dark:text-slate-400 uppercase tracking-wider block">
                        Pickup Scale Photo
                      </span>
                      {job.scale_photo_url ? (
                        <div
                          onClick={() => setPreviewingPhoto({ url: job.scale_photo_url!, title: 'Pickup Executive Scale Reading' })}
                          className="group relative rounded-xl overflow-hidden border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 aspect-video cursor-pointer hover:border-emerald-500 transition-colors"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={job.scale_photo_url}
                            alt="Pickup scale"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold gap-1">
                            <Eye size={14} /> View
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-xl border border-dashed border-gray-200 dark:border-white/10 p-4 text-center text-[11px] text-gray-400 dark:text-slate-500 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5">
                          No scale photo recorded
                        </div>
                      )}
                    </div>
                  </div>

                  {job.pickup_notes && (
                    <div className="mt-2.5 p-2 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl text-xs text-[var(--text-secondary)]">
                      <span className="font-bold text-[var(--text-primary)]">Rider Notes: </span>
                      <span>{job.pickup_notes}</span>
                    </div>
                  )}

                  {/* Verification Checkbox */}
                  <label className="mt-3 flex items-start gap-2.5 p-2.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-500/15 border border-emerald-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={photosVerified}
                      onChange={(e) => setPhotosVerified(e.target.checked)}
                      className="mt-0.5 rounded border-gray-300 dark:border-white/15 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="text-xs font-bold text-emerald-950">
                      I have verified that the physical parcel condition matches the pickup executive&apos;s photos and seal is intact.
                    </span>
                  </label>
                </div>
              ) : (
                <div className="text-xs text-amber-800 bg-amber-50 dark:bg-amber-500/15 p-3 rounded-xl border border-amber-200">
                  The pickup executive did not submit doorstep evidence photos for this job. Inspect parcel carefully and capture the handover photo below.
                </div>
              )}
            </div>

            {/* 2. CAPTURE PHOTO OF PARCEL WHILE HANDOVER */}
            <div className="bg-[var(--bg-card)] rounded-2xl border border-gray-200 dark:border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Camera size={16} className="text-indigo-600" />
                  <h4 className="text-xs font-black text-gray-900 dark:text-white uppercase tracking-wide">
                    2. Capture Photo of Parcel While Handover
                  </h4>
                </div>
                {handoverPreview && (
                  <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 px-2 py-0.5 rounded-full flex items-center gap-1">
                    <CheckCircle2 size={10} /> Attached
                  </span>
                )}
              </div>

              <p className="text-xs text-gray-600 dark:text-slate-400 leading-relaxed">
                Photograph the parcel on the hub receiving counter or scale to establish custody and condition at inward.
              </p>

              {handoverPreview ? (
                <div className="relative rounded-2xl overflow-hidden border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 aspect-video flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={handoverPreview} alt="Hub Handover Evidence" className="w-full h-full object-cover" />
                  <div className="absolute top-2 right-2 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => { setHandoverPreview(null); setHandoverFile(null); setHandoverPhotoName(null); }}
                      className="p-1.5 bg-black/70 hover:bg-black text-white rounded-full transition-colors"
                      title="Remove Photo"
                    >
                      <X size={14} />
                    </button>
                  </div>
                  <div className="absolute bottom-2 left-2 bg-black/60 backdrop-blur-xs text-white text-[10px] font-bold px-2.5 py-1 rounded-lg">
                    {handoverPhotoName || 'Hub Handover Photo Attached'}
                  </div>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center p-6 border-2 border-dashed border-gray-200 dark:border-white/10 hover:border-emerald-600 rounded-2xl cursor-pointer bg-gray-50/70 dark:bg-gray-500/20 hover:bg-gray-50 dark:bg-gray-500/15 dark:bg-white/5 transition-colors">
                  <div className="w-10 h-10 rounded-full bg-[var(--bg-card)] shadow-xs flex items-center justify-center text-gray-500 dark:text-slate-400 mb-2">
                    <Camera size={20} />
                  </div>
                  <span className="text-xs font-bold text-gray-900 dark:text-white">Take or Upload Handover Photo</span>
                  <span className="text-[11px] text-gray-400 dark:text-slate-500 mt-0.5">Capture parcel at the hub receiving counter (PNG / JPG)</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={handleHandoverPhotoSelect}
                  />
                </label>
              )}
            </div>

            {/* 3. CALIBRATED SCALE WEIGHT INPUT */}
            <div className="bg-[var(--bg-card)] rounded-2xl border border-gray-200 dark:border-white/10 p-4 space-y-3">
              <label className="flex items-center justify-between text-xs font-bold text-gray-700 dark:text-slate-300">
                <span className="flex items-center gap-1.5">
                  <Scale size={14} className="text-emerald-700" />
                  Hub Calibrated Scale Weight (kg) *
                </span>
                <span className="text-[11px] text-gray-500 dark:text-slate-400 font-normal">
                  Booked: {bookedWeight.toFixed(2)} kg
                </span>
              </label>

              <div className="relative">
                <input
                  type="number"
                  step="0.01"
                  min="0.05"
                  required
                  value={scaleWeight}
                  onChange={(e) => setScaleWeight(e.target.value)}
                  className="w-full px-4 py-3 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl text-base font-black text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  placeholder="e.g. 2.50"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400 dark:text-slate-500">
                  KG
                </span>
              </div>

              {/* Weight Discrepancy Alert */}
              {isDiscrepancy ? (
                <div className="p-2.5 bg-amber-50 dark:bg-amber-500/15 border border-amber-200 rounded-xl text-xs font-medium text-amber-800 flex items-start gap-2 animate-in fade-in duration-150">
                  <AlertTriangle size={15} className="mt-0.5 text-amber-600 shrink-0" />
                  <div>
                    <strong>Weight Discrepancy:</strong> Measured weight is +{diffKg} kg heavier than booked. Extra freight invoice will be generated.
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 font-semibold">
                  <CheckCircle2 size={13} />
                  <span>Weight is compliant with booked parameters</span>
                </div>
              )}
            </div>

            {/* 4. HUB NOTES & SECURITY SEAL */}
            <div className="bg-[var(--bg-card)] rounded-2xl border border-gray-200 dark:border-white/10 p-4 space-y-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                  Security Seal # / Barcode Tag
                </label>
                <input
                  type="text"
                  value={sealNumber}
                  onChange={(e) => setSealNumber(e.target.value)}
                  placeholder="e.g. SEAL-9842"
                  className="w-full px-3.5 py-2.5 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl text-xs font-semibold text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                  Hub Inward Notes &amp; Packaging Remarks
                </label>
                <input
                  type="text"
                  value={hubNotes}
                  onChange={(e) => setHubNotes(e.target.value)}
                  placeholder="e.g. Packaging intact, verified at Counter #1"
                  className="w-full px-3.5 py-2.5 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl text-xs font-semibold text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {/* Submit / Action Bar */}
            <div className="pt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-3 bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 hover:bg-gray-200 text-gray-700 dark:text-slate-300 rounded-xl text-xs font-bold transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 flex items-center justify-center gap-2 py-3 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold shadow-md transition-colors disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Inwarding Parcel…</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={14} />
                    <span>Confirm Hub Handover</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Photo Preview Modal Lightbox */}
          {previewingPhoto && (
            <div className="fixed inset-0 z-60 bg-black/80 flex items-center justify-center p-4">
              <div className="relative max-w-2xl w-full bg-black rounded-2xl overflow-hidden border border-white/20">
                <div className="flex items-center justify-between p-3 bg-[var(--bg-card)]/10 text-white text-xs font-bold">
                  <span>{previewingPhoto.title}</span>
                  <button
                    onClick={() => setPreviewingPhoto(null)}
                    className="p-1 rounded-full hover:bg-[var(--bg-card)]/20 text-white transition-colors"
                  >
                    <X size={16} />
                  </button>
                </div>
                <div className="p-2 flex items-center justify-center max-h-[75dvh]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={previewingPhoto.url} alt="Preview" className="max-h-[70dvh] object-contain rounded-lg" />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </FullScreenPortal>
  );
}
