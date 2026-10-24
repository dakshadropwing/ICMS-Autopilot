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

import React, { createContext, useContext, useEffect, useState } from 'react';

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
}

const FeatureFlagsContext = createContext<FeatureFlagsContextType>({
  flags: DEFAULT_FLAGS,
  loading: true,
  loaded: false,
  hasFeature: () => false,
});

export const useFeatureFlags = () => useContext(FeatureFlagsContext);

export const FeatureFlagsProvider = ({ children }: { children: React.ReactNode }) => {
  const [flags, setFlags] = useState<FeatureFlags>(DEFAULT_FLAGS);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
    fetch(`${apiUrl}/api/public/tenant/features`)
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data && typeof data === 'object') { setFlags({ ...DEFAULT_FLAGS, ...data }); setLoaded(true); }
      })
      .catch(() => {/* use defaults */})
      .finally(() => setLoading(false));
  }, []);

  const hasFeature = (key: string) => (loading ? true : flags[key] === true);

  return (
    <FeatureFlagsContext.Provider value={{ flags, loading, loaded, hasFeature }}>
      {children}
    </FeatureFlagsContext.Provider>
  );
};
