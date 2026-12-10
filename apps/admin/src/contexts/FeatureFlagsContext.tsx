'use client';

/**
 * FeatureFlagsContext — fetches per-tenant feature flags at boot.
 *
 * Components use `useFeatureFlags()` to conditionally render nav items,
 * pages, and API calls. No code forks: features are hidden/shown at runtime
 * based on the tenant's plan configuration in the superadmin.
 *
 * The flag map is empty by default (fail closed once loading finishes), so a missing or unreachable
 * flags endpoint never exposes a feature the tenant's plan does not include.
 */

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { FEATURE_DISABLED_EVENT } from '@uniex/api-client';

/** Flat map of every effective flag, e.g. { crm: true, crm_leads: true, ... }. */
export type FeatureFlags = Record<string, boolean>;

const DEFAULT_FLAGS: FeatureFlags = {};

interface FeatureFlagsContextType {
  flags: FeatureFlags;
  loading: boolean;
  /** True only when the flags endpoint answered successfully. */
  loaded: boolean;
  /** True while loading (so nothing flashes hidden); afterwards strictly flags[key] === true. */
  hasFeature: (key: string) => boolean;
  /** Refetch the flags, e.g. after a module is switched on or off. */
  refresh: () => Promise<void>;
}

const FeatureFlagsContext = createContext<FeatureFlagsContextType>({
  flags: DEFAULT_FLAGS,
  loading: true,
  loaded: false,
  hasFeature: () => false,
  refresh: async () => {},
});

export const useFeatureFlags = () => useContext(FeatureFlagsContext);

export const FeatureFlagsProvider = ({ children }: { children: React.ReactNode }) => {
  const [flags, setFlags] = useState<FeatureFlags>(DEFAULT_FLAGS);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);

  // Refetches keep the current flags on screen (no `loading` flip), so the
  // sidebar doesn't flash open while they reload.
  const fetchFlags = useCallback(async () => {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
    try {
      const r = await fetch(`${apiUrl}/api/public/tenant/features`, { cache: 'no-store' });
      const data = r.ok ? await r.json() : null;
      if (data && typeof data === 'object') { setFlags({ ...DEFAULT_FLAGS, ...data }); setLoaded(true); }
    } catch {/* keep current flags */}
  }, []);

  useEffect(() => {
    fetchFlags().finally(() => setLoading(false));
  }, [fetchFlags]);

  // An API call rejected with FEATURE_DISABLED means our flags are stale.
  useEffect(() => {
    const onDisabled = () => { void fetchFlags(); };
    window.addEventListener(FEATURE_DISABLED_EVENT, onDisabled);
    return () => window.removeEventListener(FEATURE_DISABLED_EVENT, onDisabled);
  }, [fetchFlags]);

  const hasFeature = (key: string) => {
    if (key === 'ai_agent') return flags[key] === true;
    return loading ? true : flags[key] === true;
  };

  return (
    <FeatureFlagsContext.Provider value={{ flags, loading, loaded, hasFeature, refresh: fetchFlags }}>
      {children}
    </FeatureFlagsContext.Provider>
  );
};
