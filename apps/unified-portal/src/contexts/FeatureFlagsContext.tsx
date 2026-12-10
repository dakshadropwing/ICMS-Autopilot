'use client';

/**
 * FeatureFlagsContext — fetches per-tenant feature flags at boot.
 *
 * Components use `useFeatureFlags()` to conditionally render nav items,
 * pages, and API calls. No code forks: features are hidden/shown at runtime
 * based on the tenant's plan configuration in the superadmin.
 *
 * Defaults all flags to `true` (core features on) so the app is fully
 * functional if the flags endpoint is unreachable — opt-in features like
 * ai_agent default to false.
 */

import React, { createContext, useContext, useEffect, useState } from 'react';

export type FeatureFlags = Record<string, boolean>;

const DEFAULT_FLAGS: FeatureFlags = {
  crm: true,
  operations: true,
  tracking: true,
  invoices: true,
  reports: true,
  ai_agent: false,
  custom_branding: true,
  whatsapp_api: false,
  developer_webhooks: false,
  wallet: true,
};

interface FeatureFlagsContextType {
  flags: FeatureFlags;
  loading: boolean;
  hasFeature: (key: string) => boolean;
}

const FeatureFlagsContext = createContext<FeatureFlagsContextType>({
  flags: DEFAULT_FLAGS,
  loading: true,
  hasFeature: (key: string) => DEFAULT_FLAGS[key] === true,
});

export const useFeatureFlags = () => useContext(FeatureFlagsContext);

export const FeatureFlagsProvider = ({ children }: { children: React.ReactNode }) => {
  const [flags, setFlags] = useState<FeatureFlags>(DEFAULT_FLAGS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
    fetch(`${apiUrl}/api/public/tenant/features`)
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data) setFlags({ ...DEFAULT_FLAGS, ...data });
      })
      .catch(() => {/* use defaults */})
      .finally(() => setLoading(false));
  }, []);

  const hasFeature = (key: string) => {
    if (key === 'ai_agent') return !loading && flags[key] === true;
    return flags[key] === true;
  };

  return (
    <FeatureFlagsContext.Provider value={{ flags, loading, hasFeature }}>
      {children}
    </FeatureFlagsContext.Provider>
  );
};
