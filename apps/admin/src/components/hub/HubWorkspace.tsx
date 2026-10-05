'use client';

/**
 * Hub Workspace — Complete Operations Management:
 * 1. Parcel Handover & Inward Queue: Verify photos submitted by Pickup Executive,
 *    capture photo of parcel while handover, verify calibrated scale weight & seal.
 * 2. In-Hub Inventory & Dispatch Console: Dispatch verified parcels via 3PL carrier,
 *    inter-hub linehaul transfer, or local last-mile delivery.
 * 3. Outward & Dispatched Linehaul tracking.
 * 4. Staff roster & assignment management.
 */

import { useEffect, useState, useMemo } from 'react';
import {
  hubsApi,
  documentsApi,
  HubDetailOut,
  HubOut,
  UserOut,
  ShipmentAdminOut,
} from '@/lib/api';
import { validateEmail, validatePassword, validatePhone, validateFullName } from '@/lib/validation';
import {
  UserPlus,
  UserMinus,
  Plus,
  AlertCircle,
  AlertTriangle,
  Save,
  Package,
  MapPin,
  Phone,
  Clock,
  Gauge,
  Search,
  CheckCircle2,
  Truck,
  TrendingUp,
  Boxes,
  Banknote,
  Send,
  X,
  Trash2,
  Camera,
  Scale,
  FileCheck,
  Eye,
  ArrowRight,
  ExternalLink,
  ShieldCheck,
  Plane,
  Navigation,
  Loader2,
  Warehouse,
} from 'lucide-react';
import PortalModal from '@/app/(portal)/components/PortalModal';

const HUB_STAFF_ROLES = ['pickup_executive', 'driver'];

function MetricCard({
  icon: Icon,
  label,
  value,
  sublabel,
  accent,
  onClick,
  active,
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  label: string;
  value: string | number;
  sublabel?: string;
  accent?: string;
  onClick?: () => void;
  active?: boolean;
}) {
  return (
    <div
      onClick={onClick}
      className={`crm-card p-4 flex items-start gap-3.5 transition-all ${
        onClick ? 'cursor-pointer hover:border-[var(--brand-primary)]/40 hover:-translate-y-0.5' : ''
      } ${active ? 'ring-2 ring-[var(--brand-primary)] border-transparent' : ''}`}
    >
      <div className={`p-2.5 rounded-xl shrink-0 ${accent || 'bg-[var(--brand-primary)]/10 text-[var(--brand-primary)]'}`}>
        <Icon size={20} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-xl font-extrabold text-[var(--text-primary)] tracking-tight">{value}</div>
        <div className="text-xs font-semibold text-[var(--text-secondary)] mt-0.5">{label}</div>
        {sublabel && <div className="text-[10px] text-[var(--text-muted)] mt-0.5">{sublabel}</div>}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MODAL: Hub Handover Verification (Verify Pickup Photos & Capture Handover Photo)
// ─────────────────────────────────────────────────────────────────────────────
function HubHandoverModal({
  shipment,
  hubId,
  hubName,
  onClose,
  onSaved,
}: {
  shipment: ShipmentAdminOut;
  hubId: number;
  hubName: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const bookedWeight = Number(shipment.chargeable_weight || shipment.actual_weight || 1.0);
  const [scaleWeight, setScaleWeight] = useState<string>(
    shipment.verified_scale_weight ? shipment.verified_scale_weight.toFixed(2) : (bookedWeight > 0 ? bookedWeight.toFixed(2) : '1.00')
  );
  const [sealNumber, setSealNumber] = useState('');
  const [hubNotes, setHubNotes] = useState('');

  // Handover Photo State (captured while receiving at hub counter)
  const [handoverFile, setHandoverFile] = useState<File | null>(null);
  const [handoverPreview, setHandoverPreview] = useState<string | null>(shipment.handover_photo_url || null);
  const [handoverPhotoName, setHandoverPhotoName] = useState<string | null>(null);

  // Verification Checklist State
  const [photosVerified, setPhotosVerified] = useState(false);
  const [previewingPhoto, setPreviewingPhoto] = useState<{ url: string; title: string } | null>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const parsedWeight = parseFloat(scaleWeight) || 0;
  const isDiscrepancy = parsedWeight > bookedWeight + 0.05; // > 50g tolerance
  const diffKg = (parsedWeight - bookedWeight).toFixed(2);
  const hasPickupPhotos = Boolean(shipment.package_photo_url || shipment.scale_photo_url);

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

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (parsedWeight <= 0) {
      setError('Please enter a valid scale weight greater than 0.');
      return;
    }
    if (hasPickupPhotos && !photosVerified) {
      setError('Please check the verification acknowledgement confirming the parcel condition matches the pickup photos.');
      return;
    }

    setSaving(true);
    try {
      let finalHandoverPhotoUrl = handoverPreview;

      // If a real file was selected, upload it directly
      if (handoverFile) {
        try {
          const uploaded = await documentsApi.uploadHandoverPhoto(shipment.id, handoverFile);
          if (uploaded?.handover_photo_url) {
            finalHandoverPhotoUrl = uploaded.handover_photo_url;
          }
        } catch {
          // If dedicated upload fails, fallback to passing photo data
        }
      }

      await hubsApi.inwardHandover(hubId, {
        shipment_id: shipment.id,
        booking_number: shipment.booking_number,
        verified_scale_weight: parsedWeight,
        handover_photo_url: finalHandoverPhotoUrl || undefined,
        seal_number: sealNumber.trim() || undefined,
        hub_notes: hubNotes.trim() || undefined,
        verify_pickup_photos: true,
      });

      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to record hub handover.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalModal onClose={onClose} title={`Hub Handover & Inward — ${shipment.booking_number}`} maxWidth="max-w-2xl">
      <form onSubmit={submit} className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-red-50 text-red-700 text-xs font-semibold border border-red-200">
            <AlertCircle size={14} className="shrink-0" /> {error}
          </div>
        )}

        {/* Parcel summary banner */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs">
          <div>
            <span className="text-[10px] font-bold uppercase text-slate-400">Sender / Origin</span>
            <p className="font-bold text-slate-800 mt-0.5 truncate">{shipment.sender_name}</p>
            <p className="text-[11px] text-slate-500 truncate">{shipment.sender_city || 'Origin'}</p>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase text-slate-400">Destination</span>
            <p className="font-bold text-slate-800 mt-0.5 truncate">{shipment.receiver_name}</p>
            <p className="text-[11px] text-slate-500 truncate">{shipment.receiver_country}</p>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <span className="text-[10px] font-bold uppercase text-slate-400">Rider / Booked Weight</span>
            <p className="font-bold text-slate-800 mt-0.5">{shipment.assigned_rider_name || 'Rider Handover'}</p>
            <p className="text-[11px] text-emerald-700 font-semibold">{bookedWeight.toFixed(2)} kg declared</p>
          </div>
        </div>

        {/* 1. VERIFY PICKUP EXECUTIVE EVIDENCE PHOTOS */}
        <div className="p-4 bg-white border border-slate-200 rounded-2xl space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileCheck size={16} className="text-emerald-700" />
              <h4 className="text-xs font-black text-slate-900 uppercase tracking-wide">
                1. Inspect Photos Submitted by Pickup Executive
              </h4>
            </div>
            {hasPickupPhotos ? (
              <span className="text-[10px] font-bold uppercase bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                Photos on File
              </span>
            ) : (
              <span className="text-[10px] font-bold uppercase bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                No Doorstep Photos
              </span>
            )}
          </div>

          {hasPickupPhotos ? (
            <div>
              <p className="text-xs text-slate-600 mb-2 leading-relaxed">
                Compare physical parcel against the doorstep condition and scale photos uploaded by the rider:
              </p>
              <div className="grid grid-cols-2 gap-3">
                {/* Parcel Condition Photo */}
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                    Doorstep Parcel Photo
                  </span>
                  {shipment.package_photo_url ? (
                    <div
                      onClick={() => setPreviewingPhoto({ url: shipment.package_photo_url!, title: 'Pickup Executive Parcel Photo' })}
                      className="group relative rounded-xl overflow-hidden border border-slate-200 bg-slate-50 aspect-video cursor-pointer hover:border-emerald-500 transition-colors"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={shipment.package_photo_url}
                        alt="Doorstep condition"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold gap-1">
                        <Eye size={13} /> View Large
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-slate-200 p-3 text-center text-[11px] text-slate-400 bg-slate-50">
                      No parcel photo
                    </div>
                  )}
                </div>

                {/* Scale Weight Photo */}
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                    Doorstep Scale Reading
                  </span>
                  {shipment.scale_photo_url ? (
                    <div
                      onClick={() => setPreviewingPhoto({ url: shipment.scale_photo_url!, title: 'Pickup Executive Scale Reading' })}
                      className="group relative rounded-xl overflow-hidden border border-slate-200 bg-slate-50 aspect-video cursor-pointer hover:border-emerald-500 transition-colors"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={shipment.scale_photo_url}
                        alt="Doorstep scale"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold gap-1">
                        <Eye size={13} /> View Large
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-slate-200 p-3 text-center text-[11px] text-slate-400 bg-slate-50">
                      No scale photo
                    </div>
                  )}
                </div>
              </div>

              {shipment.pickup_notes && (
                <div className="mt-2.5 p-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700">
                  <span className="font-bold text-slate-900">Rider Doorstep Notes: </span>
                  <span>{shipment.pickup_notes}</span>
                </div>
              )}

              {/* Verification Checklist */}
              <label className="mt-3 flex items-start gap-2.5 p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={photosVerified}
                  onChange={(e) => setPhotosVerified(e.target.checked)}
                  className="mt-0.5 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span className="text-xs font-bold text-emerald-950">
                  I have physically examined the parcel and verified its packaging condition matches the pickup photos.
                </span>
              </label>
            </div>
          ) : (
            <div className="text-xs text-amber-800 bg-amber-50 p-2.5 rounded-xl border border-amber-200">
              No doorstep photos were submitted for this parcel. Conduct strict visual inspection before accepting handover.
            </div>
          )}
        </div>

        {/* 2. CAPTURE PHOTO OF PARCEL WHILE HANDOVER */}
        <div className="p-4 bg-white border border-slate-200 rounded-2xl space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Camera size={16} className="text-indigo-600" />
              <h4 className="text-xs font-black text-slate-900 uppercase tracking-wide">
                2. Capture Photo of Parcel While Handover
              </h4>
            </div>
            {handoverPreview && (
              <span className="text-[10px] font-bold uppercase bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full flex items-center gap-1">
                <CheckCircle2 size={10} /> Attached
              </span>
            )}
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            Photograph the parcel at the {hubName} receiving counter or scale to establish custody and condition.
          </p>

          {handoverPreview ? (
            <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 aspect-video flex items-center justify-center">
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
            <label className="flex flex-col items-center justify-center p-5 border-2 border-dashed border-slate-200 hover:border-emerald-600 rounded-2xl cursor-pointer bg-slate-50/70 hover:bg-slate-50 transition-colors">
              <Camera size={20} className="text-slate-500 mb-1.5" />
              <span className="text-xs font-bold text-slate-800">Capture or Upload Handover Photo</span>
              <span className="text-[11px] text-slate-400 mt-0.5">Live camera photo of parcel at receiving counter (PNG / JPG)</span>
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

        {/* 3. CALIBRATED SCALE WEIGHT & SEAL */}
        <div className="p-4 bg-white border border-slate-200 rounded-2xl space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <Scale size={14} className="text-emerald-700" />
              Calibrated Scale Weight (kg) *
            </label>
            <span className="text-[11px] text-slate-500">Booked: {bookedWeight.toFixed(2)} kg</span>
          </div>

          <div className="relative">
            <input
              type="number"
              step="0.01"
              min="0.05"
              required
              value={scaleWeight}
              onChange={(e) => setScaleWeight(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              placeholder="e.g. 2.50"
            />
            <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">KG</span>
          </div>

          {isDiscrepancy ? (
            <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs font-medium text-amber-800 flex items-start gap-2">
              <AlertTriangle size={15} className="mt-0.5 text-amber-600 shrink-0" />
              <div>
                <strong>Weight Discrepancy:</strong> Measured weight is +{diffKg} kg higher than booked. Extra freight invoice will be generated.
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 font-semibold">
              <CheckCircle2 size={13} />
              <span>Weight verified compliant</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="text-xs font-bold text-slate-600 block mb-1">Security Seal # / Bag Tag</label>
              <input
                type="text"
                value={sealNumber}
                onChange={(e) => setSealNumber(e.target.value)}
                placeholder="e.g. SEAL-8841"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-600 block mb-1">Inward Remarks / Counter ID</label>
              <input
                type="text"
                value={hubNotes}
                onChange={(e) => setHubNotes(e.target.value)}
                placeholder="e.g. Counter #2, packaging sound"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="btn-primary !text-xs !py-2.5"
          >
            {saving ? (
              <>
                <Loader2 size={14} className="animate-spin" /> Inwarding…
              </>
            ) : (
              <>
                <CheckCircle2 size={14} /> Confirm Hub Handover
              </>
            )}
          </button>
        </div>
      </form>

      {/* Lightbox photo viewer */}
      {previewingPhoto && (
        <div className="fixed inset-0 z-60 bg-black/80 flex items-center justify-center p-4">
          <div className="relative max-w-2xl w-full bg-black rounded-2xl overflow-hidden border border-white/20">
            <div className="flex items-center justify-between p-3 bg-white/10 text-white text-xs font-bold">
              <span>{previewingPhoto.title}</span>
              <button
                onClick={() => setPreviewingPhoto(null)}
                className="p-1 rounded-full hover:bg-white/20 text-white transition-colors"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-2 flex items-center justify-center max-h-[75vh]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previewingPhoto.url} alt="Preview" className="max-h-[70vh] object-contain rounded-lg" />
            </div>
          </div>
        </div>
      )}
    </PortalModal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MODAL: Hub Dispatch Modal (3PL Carrier, Inter-Hub Transfer, or Last-Mile)
// ─────────────────────────────────────────────────────────────────────────────
function HubDispatchModal({
  shipments,
  hubId,
  hubName,
  allHubs,
  staff,
  onClose,
  onSaved,
}: {
  shipments: ShipmentAdminOut[];
  hubId: number;
  hubName: string;
  allHubs: HubOut[];
  staff: UserOut[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [dispatchType, setDispatchType] = useState<'3pl_carrier' | 'inter_hub' | 'last_mile'>('3pl_carrier');
  const [carrierName, setCarrierName] = useState('DHL Express');
  const [carrierAwb, setCarrierAwb] = useState('');
  const [destinationHubId, setDestinationHubId] = useState<number | undefined>(
    allHubs.find((h) => h.id !== hubId)?.id
  );
  const [driverId, setDriverId] = useState<number | undefined>(
    staff.find((s) => s.role === 'driver' || s.role === 'pickup_executive')?.id
  );
  const [manifestNo, setManifestNo] = useState(`MAN-${Date.now().toString().slice(-6)}`);
  const [vehicleNo, setVehicleNo] = useState('');
  const [dispatchNotes, setDispatchNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const totalWeight = shipments.reduce((sum, s) => sum + (s.actual_weight || s.chargeable_weight || 0), 0);
  const totalValue = shipments.reduce((sum, s) => sum + (s.total_price || 0), 0);

  const availableDestHubs = allHubs.filter((h) => h.id !== hubId);
  const drivers = staff.filter((s) => s.role === 'driver' || s.role === 'pickup_executive');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (dispatchType === '3pl_carrier' && !carrierName.trim()) {
      setError('Please provide carrier name.');
      return;
    }
    if (dispatchType === 'inter_hub' && !destinationHubId) {
      setError('Please select destination hub.');
      return;
    }
    if (dispatchType === 'last_mile' && !driverId) {
      setError('Please assign a delivery associate/driver.');
      return;
    }

    setSaving(true);
    try {
      await hubsApi.dispatchShipments(hubId, {
        shipment_ids: shipments.map((s) => s.id),
        dispatch_type: dispatchType,
        carrier_name: dispatchType === '3pl_carrier' ? carrierName.trim() : undefined,
        carrier_awb: dispatchType === '3pl_carrier' ? carrierAwb.trim() || undefined : undefined,
        destination_hub_id: dispatchType === 'inter_hub' ? destinationHubId : undefined,
        driver_id: dispatchType === 'last_mile' ? driverId : undefined,
        manifest_no: manifestNo.trim() || undefined,
        vehicle_no: vehicleNo.trim() || undefined,
        dispatch_notes: dispatchNotes.trim() || undefined,
      });

      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to dispatch shipments.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalModal onClose={onClose} title={`Dispatch Shipments from ${hubName}`} maxWidth="max-w-xl">
      <form onSubmit={submit} className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-red-50 text-red-700 text-xs font-semibold border border-red-200">
            <AlertCircle size={14} className="shrink-0" /> {error}
          </div>
        )}

        {/* Batch summary */}
        <div className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-2xl flex items-center justify-between text-xs">
          <div>
            <span className="font-extrabold text-emerald-950 text-sm">
              {shipments.length} Shipment{shipments.length === 1 ? '' : 's'} Selected
            </span>
            <p className="text-emerald-700 text-[11px] mt-0.5">
              Total Weight: <strong>{totalWeight.toFixed(2)} kg</strong> · Value: ₹{totalValue.toLocaleString('en-IN')}
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-emerald-200 text-emerald-900">
            Outward Dispatch
          </span>
        </div>

        {/* Dispatch Channel Selector */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700 uppercase tracking-wide">
            Select Dispatch Route / Handover Type *
          </label>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: '3pl_carrier', label: '3PL Partner Handover', desc: 'DHL / FedEx / Linehaul', icon: Plane },
              { id: 'inter_hub', label: 'Inter-Hub Transfer', desc: 'Linehaul to Gateway Hub', icon: Warehouse },
              { id: 'last_mile', label: 'Out for Delivery', desc: 'Assign local driver', icon: Truck },
            ].map((opt) => {
              const Icon = opt.icon;
              const active = dispatchType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDispatchType(opt.id as any)}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    active
                      ? 'border-emerald-600 bg-emerald-50/70 text-emerald-950 ring-1 ring-emerald-600'
                      : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <Icon size={16} className={active ? 'text-emerald-700' : 'text-slate-500'} />
                  <div className="font-bold text-xs mt-1.5">{opt.label}</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">{opt.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3PL Mode Inputs */}
        {dispatchType === '3pl_carrier' && (
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-3 animate-in fade-in duration-150">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Carrier Partner *</label>
                <select
                  value={carrierName}
                  onChange={(e) => setCarrierName(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                >
                  <option value="DHL Express">DHL Express</option>
                  <option value="FedEx International">FedEx International</option>
                  <option value="Aramex">Aramex</option>
                  <option value="Atlantic Courier">Atlantic Courier</option>
                  <option value="UPS Express">UPS Express</option>
                  <option value="Self Linehaul Fleet">Self Linehaul Fleet</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Carrier AWB / Tracking #</label>
                <input
                  type="text"
                  value={carrierAwb}
                  onChange={(e) => setCarrierAwb(e.target.value)}
                  placeholder="e.g. 7842910492"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>
            </div>
          </div>
        )}

        {/* Inter-Hub Transfer Inputs */}
        {dispatchType === 'inter_hub' && (
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-3 animate-in fade-in duration-150">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Destination Hub *</label>
                <select
                  value={destinationHubId || ''}
                  onChange={(e) => setDestinationHubId(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                >
                  {availableDestHubs.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} ({h.code || h.city || 'Hub'})
                    </option>
                  ))}
                  {availableDestHubs.length === 0 && <option value="">No other hubs registered</option>}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Transit Vehicle / Truck #</label>
                <input
                  type="text"
                  value={vehicleNo}
                  onChange={(e) => setVehicleNo(e.target.value)}
                  placeholder="e.g. TN-09-AK-9842"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>
            </div>
          </div>
        )}

        {/* Last Mile Driver Inputs */}
        {dispatchType === 'last_mile' && (
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-3 animate-in fade-in duration-150">
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Assign Local Driver / Courier *</label>
              <select
                value={driverId || ''}
                onChange={(e) => setDriverId(Number(e.target.value))}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              >
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.full_name || d.email} ({d.role.replace(/_/g, ' ')})
                  </option>
                ))}
                {drivers.length === 0 && <option value="">No drivers on roster</option>}
              </select>
            </div>
          </div>
        )}

        {/* Manifest & Notes */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-bold text-slate-700 block mb-1">Manifest Reference #</label>
            <input
              type="text"
              value={manifestNo}
              onChange={(e) => setManifestNo(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700 block mb-1">Dispatch Notes</label>
            <input
              type="text"
              value={dispatchNotes}
              onChange={(e) => setDispatchNotes(e.target.value)}
              placeholder="e.g. Bag seal verified"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="btn-primary !text-xs !py-2.5"
          >
            {saving ? (
              <>
                <Loader2 size={14} className="animate-spin" /> Dispatching…
              </>
            ) : (
              <>
                <Send size={14} /> Confirm Dispatch Handover
              </>
            )}
          </button>
        </div>
      </form>
    </PortalModal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MODAL: Evidence Photo Dossier Modal (Pickup Photos vs Handover Photos)
// ─────────────────────────────────────────────────────────────────────────────
function PhotoDossierModal({
  shipment,
  onClose,
}: {
  shipment: ShipmentAdminOut;
  onClose: () => void;
}) {
  return (
    <PortalModal onClose={onClose} title={`Parcel Photo Evidence Dossier — ${shipment.booking_number}`} maxWidth="max-w-3xl">
      <div className="space-y-4">
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-between text-xs">
          <div>
            <span className="font-bold text-slate-900">{shipment.booking_number}</span>
            {shipment.awb_number && <span className="text-slate-500 font-mono ml-2">AWB: {shipment.awb_number}</span>}
            <div className="text-slate-500 text-[11px] mt-0.5">
              {shipment.sender_name} → {shipment.receiver_name} ({shipment.receiver_country})
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-emerald-100 text-emerald-800">
            {shipment.status.replace(/_/g, ' ')}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Pickup Executive Evidence Column */}
          <div className="p-4 bg-white border border-slate-200 rounded-2xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase text-slate-900 tracking-wide flex items-center gap-1.5">
                <FileCheck size={14} className="text-emerald-700" />
                Pickup Executive Submission
              </span>
              <span className="text-[10px] text-slate-500 font-bold uppercase">At Sender Doorstep</span>
            </div>

            <div className="space-y-2">
              <span className="text-[11px] font-bold text-slate-600 block">Parcel Condition:</span>
              {shipment.package_photo_url ? (
                <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50 aspect-video flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={shipment.package_photo_url} alt="Pickup parcel" className="w-full h-full object-cover" />
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400 bg-slate-50">
                  No doorstep parcel photo recorded
                </div>
              )}
            </div>

            <div className="space-y-2">
              <span className="text-[11px] font-bold text-slate-600 block">Scale Weight Evidence:</span>
              {shipment.scale_photo_url ? (
                <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50 aspect-video flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={shipment.scale_photo_url} alt="Pickup scale" className="w-full h-full object-cover" />
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400 bg-slate-50">
                  No doorstep scale photo recorded
                </div>
              )}
            </div>

            {shipment.pickup_notes && (
              <div className="p-2.5 bg-slate-50 rounded-xl text-xs text-slate-700">
                <span className="font-bold text-slate-900">Rider Notes: </span>
                {shipment.pickup_notes}
              </div>
            )}
          </div>

          {/* Hub Handover Evidence Column */}
          <div className="p-4 bg-white border border-slate-200 rounded-2xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase text-slate-900 tracking-wide flex items-center gap-1.5">
                <Warehouse size={14} className="text-indigo-600" />
                Hub Inward Handover Evidence
              </span>
              <span className="text-[10px] text-slate-500 font-bold uppercase">At Operations Counter</span>
            </div>

            <div className="space-y-2">
              <span className="text-[11px] font-bold text-slate-600 block">Handover Parcel Photo:</span>
              {shipment.handover_photo_url ? (
                <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50 aspect-video flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={shipment.handover_photo_url} alt="Hub handover" className="w-full h-full object-cover" />
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400 bg-slate-50">
                  No hub handover photo captured
                </div>
              )}
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Verified Scale Weight:</span>
                <strong className="text-slate-900">
                  {shipment.verified_scale_weight ? `${shipment.verified_scale_weight} kg` : (shipment.actual_weight ? `${shipment.actual_weight} kg` : '—')}
                </strong>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Weight Discrepancy:</span>
                <span className={shipment.weight_mismatch_pct ? 'text-amber-700 font-bold' : 'text-emerald-700'}>
                  {shipment.weight_mismatch_pct ? `+${shipment.weight_mismatch_pct}% mismatch` : '0% (compliant)'}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-slate-100">
          <button onClick={onClose} className="btn-primary">
            Close Dossier
          </button>
        </div>
      </div>
    </PortalModal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MODAL: Staff Assignment & Creation modals
// ─────────────────────────────────────────────────────────────────────────────
function AssignStaffModal({
  hubId,
  onClose,
  onSaved,
}: {
  hubId: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [candidates, setCandidates] = useState<UserOut[]>([]);
  const [loadingCandidates, setLoadingCandidates] = useState(true);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    hubsApi
      .assignableStaff(hubId)
      .then((list) => {
        setCandidates(list);
        if (list.length) setSelectedIds([list[0].id]);
      })
      .catch((err: any) => setError(err?.message || 'Failed to load staff list.'))
      .finally(() => setLoadingCandidates(false));
  }, [hubId]);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const submit = async () => {
    if (selectedIds.length === 0) {
      setError('Select at least one staff member to assign.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      if (selectedIds.length === 1) {
        await hubsApi.assignStaff(hubId, selectedIds[0]);
      } else {
        await hubsApi.bulkAssignStaff(hubId, { user_ids: selectedIds });
      }
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to assign staff.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalModal onClose={onClose} title="Assign Staff to Hub" maxWidth="max-w-md">
      <div className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">
            <AlertCircle size={14} /> {error}
          </div>
        )}
        <div className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
          <p className="font-semibold text-slate-800 mb-0.5">1 Hub Per Staff Policy</p>
          <p className="text-slate-500">
            Field staff and drivers can belong to only one hub at a time. Only unassigned eligible staff are listed below.
          </p>
        </div>

        {loadingCandidates ? (
          <div className="p-6 text-center text-slate-400 text-xs">Loading eligible staff…</div>
        ) : candidates.length === 0 ? (
          <div className="p-6 text-center text-slate-500 text-xs bg-slate-50 rounded-xl border border-slate-200">
            No unassigned staff available. All registered field executives are currently assigned to hubs, or none exist in your organization.
          </div>
        ) : (
          <div className="max-h-60 overflow-y-auto space-y-2 border border-slate-200 rounded-xl p-2">
            {candidates.map((c) => {
              const checked = selectedIds.includes(c.id);
              return (
                <div
                  key={c.id}
                  onClick={() => toggleSelect(c.id)}
                  className={`p-2.5 rounded-lg border text-xs flex items-center justify-between cursor-pointer transition-colors ${
                    checked
                      ? 'bg-emerald-50/70 border-emerald-300 text-emerald-950 font-medium'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <div className="font-semibold text-slate-900">{c.full_name || c.email}</div>
                    <div className="text-[11px] text-slate-500">{c.email}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-600">
                      {c.role.replace(/_/g, ' ')}
                    </span>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {}}
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
          <div className="text-xs text-slate-500">
            {selectedIds.length} staff selected
          </div>
          <div className="flex items-center gap-2">
            <button onClick={onClose} className="btn-ghost">
              Cancel
            </button>
            <button
              onClick={submit}
              disabled={saving || loadingCandidates || selectedIds.length === 0}
              className="btn-primary"
            >
              <Save size={14} /> {saving ? 'Assigning…' : `Assign (${selectedIds.length})`}
            </button>
          </div>
        </div>
      </div>
    </PortalModal>
  );
}

function CreateStaffModal({
  hubId,
  onClose,
  onSaved,
}: {
  hubId: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    email: '',
    password: '',
    full_name: '',
    phone: '',
    role: 'pickup_executive',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setError('');

    const nameCheck = validateFullName(form.full_name, 'Full name', true);
    if (!nameCheck.valid) {
      setError(nameCheck.message || 'Full name is required.');
      return;
    }

    const emailCheck = validateEmail(form.email, true);
    if (!emailCheck.valid) {
      setError(emailCheck.message || 'Invalid email.');
      return;
    }

    const phoneCheck = validatePhone(form.phone, true);
    if (!phoneCheck.valid) {
      setError(phoneCheck.message || 'Valid phone number is required.');
      return;
    }

    const passwordCheck = validatePassword(form.password, true);
    if (!passwordCheck.valid) {
      setError(passwordCheck.message || 'Invalid password.');
      return;
    }

    setSaving(true);
    try {
      await hubsApi.createStaff(hubId, {
        ...form,
        full_name: form.full_name.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim(),
      });
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to create staff.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalModal onClose={onClose} title="Create New Staff / Rider" maxWidth="max-w-md">
      <div className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 text-red-700 text-sm border border-red-200">
            <AlertCircle size={14} /> {error}
          </div>
        )}
        <div>
          <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Full Name *</label>
          <input
            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
            value={form.full_name}
            onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            placeholder="Karthik Raman"
          />
        </div>
        <div>
          <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Email *</label>
          <input
            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="rider@uniex.in"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Phone *</label>
            <input
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none font-mono"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="+91 98765 43210"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Role *</label>
            <select
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            >
              {HUB_STAFF_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="text-xs font-bold text-slate-600 uppercase tracking-wide">Password *</label>
          <input
            type="password"
            className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="Min 8 characters, 1 uppercase, 1 digit"
          />
        </div>
        <div className="flex items-center justify-end gap-2 pt-2">
          <button onClick={onClose} className="btn-ghost">
            Cancel
          </button>
          <button onClick={submit} disabled={saving} className="btn-primary">
            <Save size={14} /> {saving ? 'Creating…' : 'Create & Assign to Hub'}
          </button>
        </div>
      </div>
    </PortalModal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN HUB WORKSPACE COMPONENT
// ─────────────────────────────────────────────────────────────────────────────
export default function HubWorkspace({
  hub,
  canManageStaff,
  onRefresh,
}: {
  hub: HubDetailOut;
  canManageStaff: boolean;
  onRefresh: () => void;
}) {
  const [error, setError] = useState('');
  const [allHubs, setAllHubs] = useState<HubOut[]>([]);

  // Navigation tab
  const [activeTab, setActiveTab] = useState<'handover' | 'inventory' | 'dispatched' | 'staff'>('handover');

  // Modals
  const [handoverShipment, setHandoverShipment] = useState<ShipmentAdminOut | null>(null);
  const [dispatchShipmentsList, setDispatchShipmentsList] = useState<ShipmentAdminOut[] | null>(null);
  const [dossierShipment, setDossierShipment] = useState<ShipmentAdminOut | null>(null);
  const [showAssignStaff, setShowAssignStaff] = useState(false);
  const [showCreateStaff, setShowCreateStaff] = useState(false);

  // Selection states
  const [selectedInventoryIds, setSelectedInventoryIds] = useState<number[]>([]);
  const [selectedStaffIds, setSelectedStaffIds] = useState<number[]>([]);
  const [bulkUnassigning, setBulkUnassigning] = useState(false);

  // Search filter
  const [search, setSearch] = useState('');

  // Load all hubs for inter-hub dispatch routing
  useEffect(() => {
    hubsApi
      .list()
      .then(setAllHubs)
      .catch(() => {});
  }, []);

  const stats = hub.stats;
  const allShipments = (hub.shipments || []) as ShipmentAdminOut[];
  const staffList = (hub.staff || []) as UserOut[];

  // Split shipments into queues
  const handoverQueue = useMemo(() => {
    return allShipments.filter(
      (s) => s.status === 'picked_up' || s.status === 'pickup_assigned' || s.status === 'confirmed'
    );
  }, [allShipments]);

  const inventoryQueue = useMemo(() => {
    return allShipments.filter(
      (s) => s.status === 'received_hub' || s.status === 'weight_verified' || s.status === 'processing'
    );
  }, [allShipments]);

  const dispatchedQueue = useMemo(() => {
    return allShipments.filter(
      (s) => s.status === 'dispatched' || s.status === 'in_transit' || s.status === 'out_for_delivery' || s.status === 'delivered'
    );
  }, [allShipments]);

  // Current filtered list depending on activeTab
  const currentList = useMemo(() => {
    let list: ShipmentAdminOut[] = [];
    if (activeTab === 'handover') list = handoverQueue;
    else if (activeTab === 'inventory') list = inventoryQueue;
    else if (activeTab === 'dispatched') list = dispatchedQueue;
    else return [];

    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (s) =>
          s.booking_number?.toLowerCase().includes(q) ||
          s.awb_number?.toLowerCase().includes(q) ||
          s.sender_name?.toLowerCase().includes(q) ||
          s.receiver_name?.toLowerCase().includes(q) ||
          s.assigned_rider_name?.toLowerCase().includes(q)
      );
    }
    return list;
  }, [activeTab, handoverQueue, inventoryQueue, dispatchedQueue, search]);

  const toggleInventorySelect = (id: number) => {
    setSelectedInventoryIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectAllInventory = () => {
    if (selectedInventoryIds.length === inventoryQueue.length) {
      setSelectedInventoryIds([]);
    } else {
      setSelectedInventoryIds(inventoryQueue.map((s) => s.id));
    }
  };

  const handleBulkDispatch = () => {
    const selected = inventoryQueue.filter((s) => selectedInventoryIds.includes(s.id));
    if (selected.length === 0) return;
    setDispatchShipmentsList(selected);
  };

  const toggleStaffSelect = (id: number) => {
    setSelectedStaffIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBulkUnassignStaff = async () => {
    if (selectedStaffIds.length === 0) return;
    if (!confirm(`Unassign ${selectedStaffIds.length} staff member(s) from this hub?`)) return;
    setBulkUnassigning(true);
    try {
      await hubsApi.bulkUnassignStaff(hub.id, { user_ids: selectedStaffIds });
      setSelectedStaffIds([]);
      onRefresh();
    } catch (err: any) {
      setError(err?.message || 'Failed to bulk unassign staff.');
    } finally {
      setBulkUnassigning(false);
    }
  };

  const unassignSingleStaff = async (staffUserId: number) => {
    if (!confirm('Remove this person from the hub roster?')) return;
    try {
      await hubsApi.unassignStaff(hub.id, staffUserId);
      onRefresh();
    } catch (err: any) {
      setError(err?.message || 'Failed to unassign staff.');
    }
  };

  const serviceablePincodesList = useMemo(() => {
    if (!hub.serviceable_pincodes) return [];
    return hub.serviceable_pincodes
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
  }, [hub.serviceable_pincodes]);

  return (
    <div className="space-y-4">
      {error && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-red-50 text-red-700 text-sm">
          <div className="flex items-center gap-2">
            <AlertCircle size={14} /> {error}
          </div>
          <button onClick={() => setError('')} className="text-red-500 hover:text-red-700">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Operational Stats Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <MetricCard
          icon={Send}
          label="Handover Queue"
          value={handoverQueue.length}
          sublabel="Awaiting Inward"
          accent="bg-amber-50 text-amber-600"
          onClick={() => setActiveTab('handover')}
          active={activeTab === 'handover'}
        />
        <MetricCard
          icon={Boxes}
          label="In-Hub Inventory"
          value={inventoryQueue.length}
          sublabel="Ready for dispatch"
          accent="bg-indigo-50 text-indigo-600"
          onClick={() => setActiveTab('inventory')}
          active={activeTab === 'inventory'}
        />
        <MetricCard
          icon={Truck}
          label="Outward / Dispatched"
          value={dispatchedQueue.length}
          sublabel="In-transit linehaul"
          accent="bg-blue-50 text-blue-600"
          onClick={() => setActiveTab('dispatched')}
          active={activeTab === 'dispatched'}
        />
        <MetricCard
          icon={CheckCircle2}
          label="Delivered Today"
          value={stats?.delivered_today ?? 0}
          sublabel="Completed deliveries"
          accent="bg-emerald-50 text-emerald-600"
        />
        <MetricCard
          icon={TrendingUp}
          label="Total Shipments"
          value={allShipments.length}
          sublabel="Handled at hub"
          accent="bg-teal-50 text-teal-600"
        />
        <MetricCard
          icon={Banknote}
          label="Cash Pending"
          value={`₹${(stats?.cash_pending ?? 0).toLocaleString('en-IN')}`}
          sublabel={`₹${(stats?.cash_collected_today ?? 0).toLocaleString('en-IN')} collected`}
          accent="bg-rose-50 text-rose-600"
        />
      </div>

      {/* Capacity & Specs Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="crm-card p-4">
          <div className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wide mb-1 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Gauge size={13} className="text-[var(--text-secondary)]" /> Daily Processing Capacity
            </span>
            {hub.daily_capacity && (
              <span className="font-mono text-[10px] font-bold text-[var(--text-secondary)]">
                {Math.round((inventoryQueue.length / hub.daily_capacity) * 100)}% load
              </span>
            )}
          </div>
          <div className="text-base font-extrabold text-[var(--text-primary)] mt-1">
            {hub.daily_capacity ? `${hub.daily_capacity.toLocaleString()} parcels / day` : 'Flexible / Scalable'}
          </div>
          {hub.daily_capacity ? (
            <div className="mt-2.5">
              <div className="w-full bg-[var(--bg-surface)] h-2 rounded-full overflow-hidden border border-[var(--border-soft)]">
                <div
                  className={`h-full rounded-full transition-all ${
                    inventoryQueue.length / hub.daily_capacity > 0.85
                      ? 'bg-rose-500'
                      : inventoryQueue.length / hub.daily_capacity > 0.6
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.min(100, Math.round((inventoryQueue.length / hub.daily_capacity) * 100))}%` }}
                />
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-1 flex justify-between">
                <span>{inventoryQueue.length} in hub currently</span>
                <span>Max: {hub.daily_capacity}</span>
              </div>
            </div>
          ) : (
            <div className="text-[11px] text-[var(--text-muted)] mt-1">
              Normal operational volume ({inventoryQueue.length} parcels in hub)
            </div>
          )}
        </div>

        <div className="crm-card p-4">
          <div className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wide mb-1 flex items-center gap-1.5">
            <Clock size={13} className="text-[var(--text-secondary)]" /> Operating Schedule & Contact
          </div>
          <div className="text-base font-extrabold text-[var(--text-primary)] mt-1">
            {hub.operating_hours || '08:00 AM - 08:00 PM'}
          </div>
          <div className="text-xs text-[var(--text-secondary)] mt-1.5 flex items-center gap-1 font-mono">
            <Phone size={12} className="text-[var(--text-muted)]" /> {hub.phone || 'No phone recorded'}
          </div>
        </div>

        <div className="crm-card p-4">
          <div className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wide mb-1 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <MapPin size={13} className="text-[var(--text-secondary)]" /> Serviceable Coverage
            </span>
            <span className="text-[11px] font-bold text-[var(--text-muted)]">
              {serviceablePincodesList.length} PIN codes
            </span>
          </div>
          {serviceablePincodesList.length === 0 ? (
            <div className="text-xs text-[var(--text-muted)] mt-2">
              Covers default district network ({hub.city || 'Regional'})
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5 mt-2.5 max-h-16 overflow-y-auto pr-1">
              {serviceablePincodesList.map((pin) => (
                <span
                  key={pin}
                  className="px-2 py-0.5 rounded-md bg-[var(--bg-surface)] text-[var(--text-secondary)] text-[11px] font-mono font-bold border border-[var(--border-soft)]"
                >
                  {pin}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Main Operations Navigation Bar */}
      <div className="table-card">
        <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 overflow-x-auto">
            <button
              onClick={() => setActiveTab('handover')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'handover'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Send size={14} />
              <span>Handover Queue</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                activeTab === 'handover' ? 'bg-amber-700 text-white' : 'bg-slate-100 text-slate-700'
              }`}>
                {handoverQueue.length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('inventory')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'inventory'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Boxes size={14} />
              <span>In-Hub Inventory &amp; Dispatch</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                activeTab === 'inventory' ? 'bg-emerald-800 text-white' : 'bg-slate-100 text-slate-700'
              }`}>
                {inventoryQueue.length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('dispatched')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'dispatched'
                  ? 'bg-blue-700 text-white shadow-xs'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Plane size={14} />
              <span>Dispatched Linehauls</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                activeTab === 'dispatched' ? 'bg-blue-800 text-white' : 'bg-slate-100 text-slate-700'
              }`}>
                {dispatchedQueue.length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('staff')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'staff'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              <UserPlus size={14} />
              <span>Staff &amp; Riders</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                activeTab === 'staff' ? 'bg-slate-700 text-white' : 'bg-slate-100 text-slate-700'
              }`}>
                {staffList.length}
              </span>
            </button>
          </div>

          {activeTab !== 'staff' && (
            <div className="flex items-center gap-2">
              {activeTab === 'inventory' && selectedInventoryIds.length > 0 && (
                <button
                  onClick={handleBulkDispatch}
                  className="btn-primary !text-xs !py-1.5 flex items-center gap-1.5"
                >
                  <Send size={13} />
                  <span>Dispatch Selected ({selectedInventoryIds.length})</span>
                </button>
              )}
              <div className="relative min-w-[240px]">
                <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search booking #, AWB or customer…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-3.5 py-1.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-emerald-500 text-slate-800 placeholder:text-slate-400"
                />
              </div>
            </div>
          )}
        </div>

        {/* TAB 1: PARCEL HANDOVER & INWARD QUEUE */}
        {activeTab === 'handover' && (
          <div className="overflow-x-auto">
            {currentList.length === 0 ? (
              <div className="py-14 px-4 text-center">
                <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-3">
                  <CheckCircle2 size={24} />
                </div>
                <h3 className="text-sm font-bold text-slate-800 mb-1">Handover Queue is Clear</h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Parcels collected by pickup executives will appear here awaiting physical handover and photo verification.
                </p>
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>AWB / Booking #</th>
                    <th>Pickup Executive</th>
                    <th>Sender &amp; Route</th>
                    <th>Pickup Evidence Photos</th>
                    <th>Doorstep Weight</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {currentList.map((s) => {
                    const hasPhotos = Boolean(s.package_photo_url || s.scale_photo_url);
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                        <td>
                          <div className="font-bold text-slate-900 text-sm font-mono">
                            {s.awb_number || s.booking_number}
                          </div>
                          {s.awb_number && s.booking_number && s.awb_number !== s.booking_number && (
                            <div className="text-[11px] text-slate-500 font-mono">Ref: {s.booking_number}</div>
                          )}
                          <span className="badge badge-amber !text-[9px] uppercase mt-1">
                            Awaiting Handover
                          </span>
                        </td>
                        <td>
                          <div className="font-semibold text-slate-800 text-xs">
                            {s.assigned_rider_name || 'Pickup Rider'}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            Status: {s.status.replace(/_/g, ' ')}
                          </div>
                        </td>
                        <td>
                          <div className="font-semibold text-slate-800 text-xs">{s.sender_name}</div>
                          <div className="text-[11px] text-slate-500">
                            {s.sender_city || 'Origin'} → {s.receiver_city || s.receiver_country}
                          </div>
                        </td>
                        <td>
                          {hasPhotos ? (
                            <div className="flex items-center gap-2">
                              {s.package_photo_url && (
                                <div
                                  onClick={() => setDossierShipment(s)}
                                  className="w-10 h-10 rounded-lg overflow-hidden border border-slate-200 bg-slate-50 cursor-pointer hover:border-emerald-500 transition-colors"
                                  title="View Doorstep Parcel Photo"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={s.package_photo_url} alt="Package" className="w-full h-full object-cover" />
                                </div>
                              )}
                              {s.scale_photo_url && (
                                <div
                                  onClick={() => setDossierShipment(s)}
                                  className="w-10 h-10 rounded-lg overflow-hidden border border-slate-200 bg-slate-50 cursor-pointer hover:border-emerald-500 transition-colors"
                                  title="View Doorstep Scale Reading"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={s.scale_photo_url} alt="Scale" className="w-full h-full object-cover" />
                                </div>
                              )}
                              <button
                                onClick={() => setDossierShipment(s)}
                                className="text-[10px] font-bold text-emerald-700 hover:text-emerald-900 underline ml-1"
                              >
                                View Photos
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md font-medium">
                              No photos submitted
                            </span>
                          )}
                        </td>
                        <td>
                          <div className="font-bold text-slate-800 text-xs tabular-nums">
                            {(s.actual_weight || s.chargeable_weight || 0).toFixed(2)} kg
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Booked: {(s.chargeable_weight || 0).toFixed(2)} kg
                          </div>
                        </td>
                        <td className="text-right">
                          <button
                            onClick={() => setHandoverShipment(s)}
                            className="btn-primary !text-xs !py-1.5 inline-flex items-center gap-1.5"
                          >
                            <Warehouse size={13} />
                            <span>Verify &amp; Inward</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* TAB 2: IN-HUB INVENTORY & DISPATCH CONSOLE */}
        {activeTab === 'inventory' && (
          <div className="overflow-x-auto">
            {currentList.length === 0 ? (
              <div className="py-14 px-4 text-center">
                <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-3">
                  <Boxes size={24} />
                </div>
                <h3 className="text-sm font-bold text-slate-800 mb-1">No Parcels in Hub Storage</h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Inwarded parcels will accumulate here ready for linehaul dispatch or 3PL partner handover.
                </p>
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="w-10">
                      <input
                        type="checkbox"
                        checked={currentList.length > 0 && selectedInventoryIds.length === currentList.length}
                        onChange={selectAllInventory}
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                      />
                    </th>
                    <th>AWB / Booking #</th>
                    <th>Route &amp; Consignee</th>
                    <th>Verified Scale Weight</th>
                    <th>Evidence Dossier</th>
                    <th>Status</th>
                    <th className="text-right">Dispatch Action</th>
                  </tr>
                </thead>
                <tbody>
                  {currentList.map((s) => {
                    const isSelected = selectedInventoryIds.includes(s.id);
                    return (
                      <tr key={s.id} className={isSelected ? 'bg-emerald-50/40' : undefined}>
                        <td>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleInventorySelect(s.id)}
                            className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                          />
                        </td>
                        <td>
                          <div className="font-bold text-slate-900 text-sm font-mono">
                            {s.awb_number || s.booking_number}
                          </div>
                          {s.awb_number && s.booking_number && s.awb_number !== s.booking_number && (
                            <div className="text-[11px] text-slate-500 font-mono">Ref: {s.booking_number}</div>
                          )}
                        </td>
                        <td>
                          <div className="font-semibold text-slate-800 text-xs">{s.receiver_name}</div>
                          <div className="text-[11px] text-slate-500">
                            {s.sender_city || 'Origin'} → {s.receiver_country}
                          </div>
                        </td>
                        <td>
                          <div className="font-extrabold text-slate-900 text-xs tabular-nums">
                            {s.verified_scale_weight ? `${s.verified_scale_weight} kg` : (s.actual_weight ? `${s.actual_weight} kg` : '—')}
                          </div>
                          {s.weight_mismatch_pct ? (
                            <span className="text-[10px] text-amber-700 font-bold">+{s.weight_mismatch_pct}% adjusted</span>
                          ) : (
                            <span className="text-[10px] text-emerald-700 font-semibold">Verified compliant</span>
                          )}
                        </td>
                        <td>
                          <button
                            onClick={() => setDossierShipment(s)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-semibold transition-colors"
                          >
                            <Eye size={12} />
                            <span>Photo Dossier</span>
                          </button>
                        </td>
                        <td>
                          <span className="badge badge-green !text-[10px] uppercase font-bold">
                            {s.status.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="text-right">
                          <button
                            onClick={() => setDispatchShipmentsList([s])}
                            className="btn-outline !text-xs !py-1.5 inline-flex items-center gap-1.5"
                          >
                            <Send size={12} />
                            <span>Dispatch</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* TAB 3: DISPATCHED LINEHAULS */}
        {activeTab === 'dispatched' && (
          <div className="overflow-x-auto">
            {currentList.length === 0 ? (
              <div className="py-14 px-4 text-center">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-3">
                  <Plane size={24} />
                </div>
                <h3 className="text-sm font-bold text-slate-800 mb-1">No Outward Linehauls Recorded</h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Dispatched parcels with 3PL tracking references and linehaul vehicles will be catalogued here.
                </p>
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>AWB / Booking #</th>
                    <th>Carrier / Linehaul Partner</th>
                    <th>Destination</th>
                    <th>Status</th>
                    <th>Evidence Dossier</th>
                  </tr>
                </thead>
                <tbody>
                  {currentList.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <div className="font-bold text-slate-900 text-sm font-mono">
                          {s.awb_number || s.booking_number}
                        </div>
                        {s.carrier_awb && (
                          <div className="text-[11px] text-indigo-700 font-mono font-bold mt-0.5">
                            3PL Tracking: {s.carrier_awb}
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="font-bold text-slate-800 text-xs">
                          {s.courier_name || 'Carrier Linehaul'}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {s.actual_weight || s.chargeable_weight || 0} kg payload
                        </div>
                      </td>
                      <td>
                        <div className="font-semibold text-slate-800 text-xs">{s.receiver_name}</div>
                        <div className="text-[11px] text-slate-500">{s.receiver_country}</div>
                      </td>
                      <td>
                        <span className="badge badge-blue !text-[10px] uppercase font-bold">
                          {s.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td>
                        <button
                          onClick={() => setDossierShipment(s)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-semibold transition-colors"
                        >
                          <Eye size={12} />
                          <span>View Evidence</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* TAB 4: STAFF & RIDER ROSTER */}
        {activeTab === 'staff' && (
          <div>
            <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-bold text-slate-800">Assigned Roster ({staffList.length})</h3>
                {selectedStaffIds.length > 0 && (
                  <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                    {selectedStaffIds.length} selected
                  </span>
                )}
              </div>
              {canManageStaff && (
                <div className="flex items-center gap-2">
                  {selectedStaffIds.length > 0 && (
                    <button
                      onClick={handleBulkUnassignStaff}
                      disabled={bulkUnassigning}
                      className="btn-danger !text-xs !py-1.5"
                    >
                      <Trash2 size={13} /> Unassign Selected ({selectedStaffIds.length})
                    </button>
                  )}
                  <button onClick={() => setShowAssignStaff(true)} className="btn-outline !text-xs !py-1.5">
                    <UserPlus size={13} /> Assign Existing Staff
                  </button>
                  <button onClick={() => setShowCreateStaff(true)} className="btn-primary !text-xs !py-1.5">
                    <Plus size={13} /> Create New Staff
                  </button>
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    {canManageStaff && (
                      <th className="w-10">
                        <input
                          type="checkbox"
                          checked={staffList.length > 0 && selectedStaffIds.length === staffList.length}
                          onChange={() => {
                            if (selectedStaffIds.length === staffList.length) setSelectedStaffIds([]);
                            else setSelectedStaffIds(staffList.map((s) => s.id));
                          }}
                          className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                      </th>
                    )}
                    <th>Staff Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Phone</th>
                    <th>Status</th>
                    <th className="text-right"></th>
                  </tr>
                </thead>
                <tbody>
                  {staffList.map((s) => {
                    const isSelected = selectedStaffIds.includes(s.id);
                    return (
                      <tr key={s.id} className={isSelected ? 'bg-emerald-50/40' : undefined}>
                        {canManageStaff && (
                          <td>
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleStaffSelect(s.id)}
                              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                            />
                          </td>
                        )}
                        <td className="font-semibold text-slate-900">{s.full_name || '—'}</td>
                        <td className="text-slate-500 font-mono text-xs">{s.email}</td>
                        <td>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-700">
                            {s.role.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="text-slate-500 text-xs">{s.phone || '—'}</td>
                        <td>
                          <span className={`badge ${s.is_active ? 'badge-green' : 'badge-gray'}`}>
                            {s.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="text-right">
                          {canManageStaff && (
                            <button
                              onClick={() => unassignSingleStaff(s.id)}
                              title="Remove from hub roster"
                              className="btn-icon btn-icon--danger"
                            >
                              <UserMinus size={14} />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {staffList.length === 0 && (
                    <tr>
                      <td colSpan={canManageStaff ? 7 : 6} className="cell-empty">
                        No field executives or drivers assigned to this hub yet. Click &ldquo;Assign Existing Staff&rdquo; or &ldquo;Create New Staff&rdquo; above.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* MODALS */}
      {handoverShipment && (
        <HubHandoverModal
          shipment={handoverShipment}
          hubId={hub.id}
          hubName={hub.name}
          onClose={() => setHandoverShipment(null)}
          onSaved={onRefresh}
        />
      )}

      {dispatchShipmentsList && (
        <HubDispatchModal
          shipments={dispatchShipmentsList}
          hubId={hub.id}
          hubName={hub.name}
          allHubs={allHubs}
          staff={staffList}
          onClose={() => {
            setDispatchShipmentsList(null);
            setSelectedInventoryIds([]);
          }}
          onSaved={onRefresh}
        />
      )}

      {dossierShipment && (
        <PhotoDossierModal
          shipment={dossierShipment}
          onClose={() => setDossierShipment(null)}
        />
      )}

      {showAssignStaff && (
        <AssignStaffModal
          hubId={hub.id}
          onClose={() => setShowAssignStaff(false)}
          onSaved={onRefresh}
        />
      )}

      {showCreateStaff && (
        <CreateStaffModal
          hubId={hub.id}
          onClose={() => setShowCreateStaff(false)}
          onSaved={onRefresh}
        />
      )}
    </div>
  );
}
