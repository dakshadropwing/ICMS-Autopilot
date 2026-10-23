'use client';

/**
 * FeatureFlagsContext — fetches per-tenant feature flags at boot.
 *
 * Components use `useFeatureFlags()` to conditionally render nav items,
 * pages, and API calls. No code forks: features are hidden/shown at runtime
 * based on the tenant's plan configuration in the superadmin.
 *
 * Every flag defaults to `false` (fail closed), so a missing or unreachable
 * flags endpoint never exposes a feature the tenant's plan does not include.
 */

import React, { createContext, useContext, useEffect, useState } from 'react';

export interface FeatureFlags {
  crm: boolean;
  operations: boolean;
  tracking: boolean;
  invoices: boolean;
  reports: boolean;
  ai_agent: boolean;
  custom_branding: boolean;
  whatsapp_api: boolean;
  developer_webhooks: boolean;
  wallet: boolean;
}

const DEFAULT_FLAGS: FeatureFlags = {
  crm: false,
  operations: false,
  tracking: false,
  invoices: false,
  reports: false,
  ai_agent: false,
  custom_branding: false,
  whatsapp_api: false,
  developer_webhooks: false,
  wallet: false,
};

interface FeatureFlagsContextType {
  flags: FeatureFlags;
  loading: boolean;
  hasFeature: (key: keyof FeatureFlags) => boolean;
}

const FeatureFlagsContext = createContext<FeatureFlagsContextType>({
  flags: DEFAULT_FLAGS,
  loading: true,
  hasFeature: () => false,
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

  const hasFeature = (key: keyof FeatureFlags) => flags[key];

  return (
    <FeatureFlagsContext.Provider value={{ flags, loading, hasFeature }}>
      {children}
    </FeatureFlagsContext.Provider>
  );
};
