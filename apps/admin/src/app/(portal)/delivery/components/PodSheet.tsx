'use client';

/**
 * Proof of Delivery capture.
 *
 * Captures receiver name/phone/relationship, a drawn signature, an optional
 * parcel photo and a GPS fix. GPS is best-effort by design: the backend
 * stamps a manual fallback when coordinates are absent and delivery is never
 * blocked on a location permission the rider's device may refuse.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Eraser,
  Loader2,
  MapPin,
  MapPinOff,
  PenLine,
  X,
} from 'lucide-react';
import { fieldApi, RunSheetJob } from '@/lib/api';
import FullScreenPortal from '@/components/FullScreenPortal';
import { useAppTheme } from '@/contexts/AppThemeContext';

const RELATIONSHIPS = ['Self', 'Family', 'Neighbour', 'Security', 'Colleague', 'Other'];

type GpsState =
  | { kind: 'idle' }
  | { kind: 'locating' }
  | { kind: 'ok'; lat: number; lng: number; accuracy: number | null }
  | { kind: 'denied'; message: string };

/**
 * Re-encode a camera capture down to something sane. POD photos land in the
 * `photo_url` string column as a data URL (there is no blob store yet), so an
 * unresized 4 MB phone photo would be written straight into the database.
 */
function downscaleImage(file: File, maxEdge = 900, quality = 0.7): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('That file is not a readable image.'));
      img.onload = () => {
        const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Image processing is unavailable on this device.'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

function SignaturePad({
  onChange,
}: {
  onChange: (dataUrl: string | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const dirty = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const size = () => {
      const ratio = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const width = Math.round(rect.width * ratio);
      const height = Math.round(rect.height * ratio);
      if (!width || !height) return;
      if (canvas.width === width && canvas.height === height) return;
      const hadStroke = dirty.current;
      canvas.width = width;
      canvas.height = height;
      if (hadStroke) {
        dirty.current = false;
        onChange(null);
      }
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.scale(ratio, ratio);
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#171A17';
      }
    };

    size();
    const observer = new ResizeObserver(size);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [onChange]);

  const pointFrom = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const start = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = pointFrom(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    drawing.current = true;
  };

  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    e.preventDefault();
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = pointFrom(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    dirty.current = true;
  };

  const end = () => {
    if (!drawing.current) return;
    drawing.current = false;
    if (dirty.current && canvasRef.current) {
      onChange(canvasRef.current.toDataURL('image/png'));
    }
  };

  const clear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    dirty.current = false;
    onChange(null);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <label className="text-[11px] uppercase tracking-widest font-bold text-gray-500 dark:text-slate-400 flex items-center gap-1.5">
          <PenLine size={13} /> Receiver signature
        </label>
        <button
          type="button"
          onClick={clear}
          className="min-h-10 -my-2 px-2 text-[11px] font-bold text-gray-500 dark:text-slate-400 hover:text-red-600 flex items-center gap-1 transition-colors"
        >
          <Eraser size={12} /> Clear
        </button>
      </div>
      <canvas
        ref={canvasRef}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerLeave={end}
        onPointerCancel={end}
        className="w-full h-40 bg-[var(--bg-card)] border-2 border-dashed border-gray-300 dark:border-white/15 rounded-2xl touch-none cursor-crosshair"
      />
      <p className="text-[11px] text-gray-400 dark:text-slate-500 mt-1.5">
        Ask the receiver to sign above with a finger or stylus.
      </p>
    </div>
  );
}

export default function PodSheet({
  job,
  onClose,
  onDone,
}: {
  job: RunSheetJob;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const appTheme = useAppTheme();
  const [receiverName, setReceiverName] = useState(job.contact_name ?? '');
  const [receiverPhone, setReceiverPhone] = useState(job.contact_phone ?? '');
  const [relationship, setRelationship] = useState('Self');
  const [signature, setSignature] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [remarks, setRemarks] = useState('');
  const [gps, setGps] = useState<GpsState>({ kind: 'idle' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const locate = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGps({ kind: 'denied', message: 'This device has no location support.' });
      return;
    }
    setGps({ kind: 'locating' });
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        setGps({
          kind: 'ok',
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy ?? null,
        }),
      (err) =>
        setGps({
          kind: 'denied',
          message:
            err.code === err.PERMISSION_DENIED
              ? 'Location permission denied — POD will be saved as a manual fallback.'
              : 'Could not get a location fix — POD will be saved as a manual fallback.',
        }),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  }, []);

  useEffect(() => {
    locate();
  }, [locate]);

  const pickPhoto = async (file: File | null | undefined) => {
    if (!file) return;
    setError(null);
    try {
      setPhoto(await downscaleImage(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not attach that photo.');
    }
  };

  const submit = async () => {
    if (!receiverName.trim()) {
      setError('Receiver name is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await fieldApi.recordPod(job.id, {
        receiver_name: receiverName.trim(),
        receiver_phone: receiverPhone.trim() || null,
        receiver_relationship: relationship,
        signature_url: signature,
        photo_url: photo,
        latitude: gps.kind === 'ok' ? gps.lat : null,
        longitude: gps.kind === 'ok' ? gps.lng : null,
        remarks: remarks.trim() || null,
      });
      onDone(`Delivered — POD recorded for ${job.booking_number}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not record the POD.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <FullScreenPortal>
    <div data-app-theme={appTheme} className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="bg-[#F4F6F8] dark:bg-[var(--bg-card)] w-full sm:max-w-lg sm:rounded-3xl rounded-t-3xl max-h-[92dvh] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 bg-[var(--bg-card)] border-b border-gray-200 dark:border-white/10 flex items-center justify-between sm:rounded-t-3xl rounded-t-3xl flex-shrink-0">
          <div className="min-w-0">
            <div className="font-bold text-[var(--text-primary)] leading-tight">Proof of Delivery</div>
            <div className="text-xs text-gray-500 dark:text-slate-400 font-medium truncate">
              {job.booking_number}
              {job.awb_number ? ` · ${job.awb_number}` : ''}
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 -mr-2 text-gray-400 hover:text-gray-900 dark:text-white transition-colors"
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-5 space-y-4 flex-1 min-h-0 overflow-y-auto">
          {/* GPS strip */}
          <div
            className={`flex items-start gap-2.5 px-3.5 py-3 rounded-2xl border text-xs font-semibold ${
              gps.kind === 'ok'
                ? 'bg-green-50 border-green-200 text-green-800'
                : gps.kind === 'locating'
                ? 'bg-[var(--brand-light)] border-[var(--brand-muted)] text-[var(--brand-hover)]'
                : 'bg-[var(--brand-light)] border-[var(--brand-muted)] text-[var(--brand-hover)]'
            }`}
          >
            {gps.kind === 'ok' ? (
              <MapPin size={15} className="mt-0.5 flex-shrink-0" />
            ) : gps.kind === 'locating' ? (
              <Loader2 size={15} className="mt-0.5 flex-shrink-0 animate-spin" />
            ) : (
              <MapPinOff size={15} className="mt-0.5 flex-shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              {gps.kind === 'ok' && (
                <>
                  GPS captured · {gps.lat.toFixed(5)}, {gps.lng.toFixed(5)}
                  {gps.accuracy !== null && (
                    <span className="font-medium"> (±{Math.round(gps.accuracy)} m)</span>
                  )}
                </>
              )}
              {gps.kind === 'locating' && 'Getting a location fix…'}
              {gps.kind === 'idle' && 'Location not requested yet.'}
              {gps.kind === 'denied' && gps.message}
              {gps.kind !== 'ok' && gps.kind !== 'locating' && (
                <button
                  onClick={locate}
                  className="ml-1 inline-flex min-h-10 items-center px-1 underline font-bold hover:no-underline"
                >
                  Retry
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="text-[11px] uppercase tracking-widest font-bold text-gray-500 dark:text-slate-400">
              Receiver name <span className="text-red-500">*</span>
            </label>
            <input
              value={receiverName}
              onChange={(e) => setReceiverName(e.target.value)}
              placeholder="Who took delivery?"
              className="premium-bezel mt-1.5 w-full px-4 py-3 text-sm font-medium outline-none focus:border-[var(--brand-muted)] transition-colors"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] uppercase tracking-widest font-bold text-gray-500 dark:text-slate-400">
                Receiver phone
              </label>
              <input
                value={receiverPhone}
                onChange={(e) => setReceiverPhone(e.target.value)}
                inputMode="tel"
                placeholder="Optional"
                className="premium-bezel mt-1.5 w-full px-4 py-3 text-sm font-medium outline-none focus:border-[var(--brand-muted)] transition-colors"
              />
            </div>
            <div>
              <label className="text-[11px] uppercase tracking-widest font-bold text-gray-500 dark:text-slate-400">
                Relationship
              </label>
              <select
                value={relationship}
                onChange={(e) => setRelationship(e.target.value)}
                className="premium-bezel mt-1.5 w-full px-4 py-3 text-sm font-medium outline-none focus:border-[var(--brand-muted)] transition-colors"
              >
                {RELATIONSHIPS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <SignaturePad onChange={setSignature} />

          {/* Photo */}
          <div>
            <label className="text-[11px] uppercase tracking-widest font-bold text-gray-500 dark:text-slate-400">
              Parcel / doorstep photo
            </label>
            {photo ? (
              <div className="mt-1.5 relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo}
                  alt="Delivery photo"
                  className="w-full h-44 object-cover rounded-2xl border border-gray-200 dark:border-white/10"
                />
                <button
                  onClick={() => setPhoto(null)}
                  className="absolute top-2 right-2 flex h-10 w-10 items-center justify-center bg-black/60 text-white rounded-full hover:bg-black/80 transition-colors"
                  aria-label="Remove photo"
                >
                  <X size={14} />
                </button>
              </div>
            ) : (
              <label className="mt-1.5 flex items-center justify-center gap-2 w-full py-4 bg-[var(--bg-card)] border-2 border-dashed border-gray-300 dark:border-white/15 rounded-2xl text-sm font-bold text-gray-500 dark:text-slate-400 cursor-pointer hover:border-[var(--brand-muted)] hover:text-[var(--brand-hover)] transition-colors">
                <Camera size={16} />
                Take / attach photo
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => pickPhoto(e.target.files?.[0])}
                />
              </label>
            )}
          </div>

          <div>
            <label className="text-[11px] uppercase tracking-widest font-bold text-gray-500 dark:text-slate-400">
              Remarks
            </label>
            <textarea
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              rows={2}
              placeholder="Anything the office should know"
              className="premium-bezel mt-1.5 w-full px-4 py-3 text-sm font-medium outline-none focus:border-[var(--brand-muted)] resize-none transition-colors"
            />
          </div>

          {error && (
            <div className="px-4 py-3 bg-red-50 dark:bg-red-500/15 border border-red-200 rounded-2xl text-xs font-semibold text-red-700">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 bg-[var(--bg-card)] border-t border-gray-200 dark:border-white/10 flex gap-3 flex-shrink-0">
          <button
            onClick={onClose}
            disabled={saving}
            className="px-5 py-3.5 rounded-2xl text-sm font-bold text-gray-600 dark:text-slate-400 bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 hover:bg-gray-200 disabled:opacity-50 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={saving}
            className="flex-1 flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl text-sm font-bold text-white bg-[var(--brand-primary)] hover:bg-[#245C2C] disabled:opacity-60 shadow-[0_4px_14px_rgba(44,110,53,0.3)] transition-colors"
          >
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
            {saving ? 'Recording…' : 'Confirm delivery'}
          </button>
        </div>
      </div>
    </div>
    </FullScreenPortal>
  );
}
