'use client';
import React from 'react';
import Link from 'next/link';
import { Search, Settings, Bell } from 'lucide-react';

/**
 * Glass top bar. The search pill is visual only: the app has no global search
 * yet, so it is read-only and filters nothing. Settings -> /features (platform
 * configuration), bell -> /alerts (live alerts); the avatar shows the user's initial.
 */
export function GlassTopBar({ name, email }: { name?: string | null; email?: string | null }) {
  const initial = ((name || email || 'S').charAt(0)).toUpperCase();
  const today = new Date().toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <div className="glass-topbar">
      <label className="glass-search" title="Global search is not available yet">
        <Search size={15} aria-hidden />
        <input type="search" readOnly placeholder="Search" aria-label="Search (not available yet)" />
      </label>
      <div style={{ flex: 1 }} />
      <span className="glass-date">{today}</span>
      <Link href="/features" className="glass-icon-btn" aria-label="Platform settings" title="Platform settings"><Settings size={17} /></Link>
      <Link href="/alerts" className="glass-icon-btn" aria-label="Alerts" title="Alerts"><Bell size={17} /></Link>
      <span className="glass-avatar" title={name || email || 'Super Admin'} aria-label={`Signed in as ${name || email || 'Super Admin'}`}>{initial}</span>
    </div>
  );
}
