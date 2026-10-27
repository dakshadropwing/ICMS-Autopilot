'use client';

import React, { useEffect, useState } from 'react';
import { Wrench } from 'lucide-react';

// Same names the API client publishes when a request gets a maintenance 503 (see @uniex/api-client core).
const MAINTENANCE_EVENT = 'uniex:maintenance';
const MAINTENANCE_CLEARED_EVENT = 'uniex:maintenance-cleared';

interface MaintenanceDetail {
  message: string;
  scope: 'global' | 'tenant';
  expiresAt: string | null;
  retryAfterSeconds: number;
}

export interface MaintenanceNoticeProps {
  /** Optional second action, e.g. super-admin's maintenance controls. */
  recoveryHref?: string;
  recoveryLabel?: string;
}

function formatExpiry(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

/**
 * Full-screen maintenance state. Mount once in an app's root layout: it appears when any API call returns a
 * maintenance 503, shows the server's message and expected end time, offers "Try again", retries by itself
 * after the server's retry hint, and disappears as soon as an API call succeeds again.
 */
export function MaintenanceNotice({ recoveryHref, recoveryLabel }: MaintenanceNoticeProps) {
  const [info, setInfo] = useState<MaintenanceDetail | null>(null);

  useEffect(() => {
    const onMaintenance = (e: Event) => setInfo((e as CustomEvent<MaintenanceDetail>).detail);
    const onCleared = () => setInfo(null);
    window.addEventListener(MAINTENANCE_EVENT, onMaintenance);
    window.addEventListener(MAINTENANCE_CLEARED_EVENT, onCleared);
    return () => {
      window.removeEventListener(MAINTENANCE_EVENT, onMaintenance);
      window.removeEventListener(MAINTENANCE_CLEARED_EVENT, onCleared);
    };
  }, []);

  useEffect(() => {
    if (!info) return;
    const seconds = Math.min(Math.max(info.retryAfterSeconds || 300, 30), 900);
    const timer = window.setTimeout(() => window.location.reload(), seconds * 1000);
    return () => window.clearTimeout(timer);
  }, [info]);

  if (!info) return null;
  const expiry = info.expiresAt ? formatExpiry(info.expiresAt) : null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="maintenance-title"
      aria-describedby="maintenance-message"
      style={{
        position: 'fixed', inset: 0, zIndex: 2147483000, display: 'flex', alignItems: 'center',
        justifyContent: 'center', padding: 16, background: 'rgba(15, 23, 20, 0.72)',
      }}
    >
      <div
        style={{
          width: '100%', maxWidth: 440, background: '#ffffff', color: '#171A17', borderRadius: 16,
          padding: 28, textAlign: 'center', boxShadow: '0 20px 60px rgba(0,0,0,0.35)',
        }}
      >
        <div
          style={{
            width: 48, height: 48, margin: '0 auto 14px', borderRadius: 999, background: '#FEF3C7',
            color: '#B45309', display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <Wrench size={22} />
        </div>
        <h2 id="maintenance-title" style={{ fontSize: 20, fontWeight: 700, margin: '0 0 8px' }}>
          {info.scope === 'tenant' ? 'This service is under maintenance' : 'UniEx is under maintenance'}
        </h2>
        <p id="maintenance-message" style={{ fontSize: 14, lineHeight: 1.5, margin: '0 0 8px', color: '#374151' }}>
          {info.message}
        </p>
        {expiry && (
          <p style={{ fontSize: 13, margin: '0 0 8px', color: '#6B7280' }}>Expected back by {expiry}.</p>
        )}
        <p style={{ fontSize: 12, margin: '0 0 18px', color: '#6B7280' }}>
          Your work is safe. This page retries automatically.
        </p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              padding: '10px 18px', borderRadius: 10, border: 'none', background: '#1F7A3D', color: '#fff',
              fontSize: 14, fontWeight: 600, cursor: 'pointer',
            }}
          >
            Try again
          </button>
          {recoveryHref && (
            <a
              href={recoveryHref}
              style={{
                padding: '10px 18px', borderRadius: 10, border: '1px solid #D1D5DB', color: '#171A17',
                fontSize: 14, fontWeight: 600, textDecoration: 'none',
              }}
            >
              {recoveryLabel || 'Open maintenance controls'}
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
