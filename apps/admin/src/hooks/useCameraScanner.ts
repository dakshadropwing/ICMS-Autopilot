'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

interface BarcodeDetectorResult { rawValue: string }
interface BarcodeDetectorInstance { detect: (source: CanvasImageSource) => Promise<BarcodeDetectorResult[]> }
declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorInstance;
  }
}

/** Turns a getUserMedia failure into something a warehouse user can act on. */
export function describeCameraError(err: unknown): string {
  const name = (err as { name?: string } | null)?.name;
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return 'Camera access was blocked. Allow the camera for this site (the camera icon in the address bar, or Site settings), then press Retry camera.';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'No camera was found on this device. Plug one in, or type / scan the AWB below.';
    case 'NotReadableError':
    case 'TrackStartError':
      return 'The camera is in use by another app or tab. Close it, then press Retry camera.';
    case 'OverconstrainedError':
      return 'This camera cannot provide the requested video. Press Retry camera, or type the AWB below.';
    case 'SecurityError':
      return 'The browser refused camera access for this page. Camera needs a secure (https) connection and a site that is allowed to use it.';
    default:
      return 'The camera could not be started. Type or scan the AWB below.';
  }
}

/**
 * Camera preview with optional barcode detection.
 *
 * The stream is attached to the <video> after the element has rendered (it used to be
 * attached at the moment the stream arrived, when the element did not exist yet, which
 * left the preview black). Barcodes are read with the browser's BarcodeDetector where it
 * exists; elsewhere the preview still works and `canDetect` is false so the UI can say so.
 */
export function useCameraScanner(onDetect: (value: string) => void, { autoStart = false } = {}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [canDetect] = useState(() => typeof window !== 'undefined' && !!window.BarcodeDetector);
  const onDetectRef = useRef(onDetect);
  const mountedRef = useRef(true);

  useEffect(() => { onDetectRef.current = onDetect; }, [onDetect]);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setStream(null);
  }, []);

  const start = useCallback(async () => {
    if (streamRef.current) return;
    setError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError(typeof window !== 'undefined' && window.isSecureContext === false
        ? 'Camera access needs a secure (https) connection.'
        : 'This browser does not support camera access. Type or scan the AWB below.');
      return;
    }
    setStarting(true);
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (!mountedRef.current) { s.getTracks().forEach((t) => t.stop()); return; }
      streamRef.current = s;
      setStream(s);
    } catch (err) {
      if (mountedRef.current) setError(describeCameraError(err));
    } finally {
      if (mountedRef.current) setStarting(false);
    }
  }, []);

  // Attach the stream once the <video> is in the DOM.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream) return;
    video.srcObject = stream;
    video.play().catch(() => { /* autoplay can be deferred until the first user gesture */ });
    return () => { video.srcObject = null; };
  }, [stream]);

  // Read barcodes from the live frames.
  useEffect(() => {
    if (!stream || !canDetect || !window.BarcodeDetector) return;
    const detector = new window.BarcodeDetector({ formats: ['code_128', 'code_39', 'ean_13', 'qr_code'] });
    const timer = setInterval(async () => {
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;
      try {
        const results = await detector.detect(video);
        if (results[0]?.rawValue) onDetectRef.current(results[0].rawValue);
      } catch {
        // a blurred, mid-motion frame — try again on the next tick
      }
    }, 400);
    return () => clearInterval(timer);
  }, [stream, canDetect]);

  useEffect(() => {
    mountedRef.current = true;
    if (autoStart) start();
    return () => {
      mountedRef.current = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [autoStart, start]);

  return { videoRef, stream, live: !!stream, starting, error, canDetect, start, stop };
}
