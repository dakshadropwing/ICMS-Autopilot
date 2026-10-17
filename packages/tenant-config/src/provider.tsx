'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { setTenantId, setTenantSlug } from '@uniex/api-client';
import { setStoredTenantId, getStoredTenantId } from '@uniex/auth';
import type { TenantConfig, TenantContextValue, PublicTenantConfig } from './types';
import { getTenantConfig, resolveTenant, applyBrandingToDocument } from './utils';

const TenantContext = createContext<TenantContextValue>({
  tenant: null,
  tenantId: null,
  tenantSlug: null,
  config: null,
  isLoading: true,
  error: null,
  refresh: async () => {},
});

export interface TenantProviderProps {
  children: React.ReactNode;
  initialTenant?: TenantConfig | null;
  defaultTenantId?: number;
  defaultSlug?: string;
}

export function TenantProvider({
  children,
  initialTenant = null,
  defaultTenantId,
  defaultSlug,
}: TenantProviderProps) {
  const [tenant, setTenant] = useState<TenantConfig | null>(initialTenant);
  const [isLoading, setIsLoading] = useState<boolean>(!initialTenant);
  const [error, setError] = useState<Error | null>(null);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const config = await getTenantConfig();
      if (config) {
        setTenant(config);
        setTenantId(config.id);
        if (config.slug) setTenantSlug(config.slug);
        setStoredTenantId(config.id);
        applyBrandingToDocument(config.branding);
      } else if (defaultTenantId) {
        setTenantId(defaultTenantId);
        if (defaultSlug) setTenantSlug(defaultSlug);
        setStoredTenantId(defaultTenantId);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setIsLoading(false);
    }
  }, [defaultTenantId, defaultSlug]);

  useEffect(() => {
    // Immediate pre-fetch sync from URL, env, or local storage
    const resolved = resolveTenant();
    if (resolved?.id) {
      setTenantId(resolved.id);
      setStoredTenantId(resolved.id);
    } else {
      const stored = getStoredTenantId();
      if (stored && /^\d+$/.test(stored)) {
        setTenantId(parseInt(stored, 10));
      }
    }
    if (resolved?.slug) {
      setTenantSlug(resolved.slug);
    }

    if (!tenant) {
      refresh();
    } else {
      setTenantId(tenant.id);
      if (tenant.slug) setTenantSlug(tenant.slug);
      setStoredTenantId(tenant.id);
      applyBrandingToDocument(tenant.branding);
    }
  }, [tenant, refresh]);

  const publicConfig: PublicTenantConfig | null = tenant
    ? {
        tenant_id: tenant.id,
        company_name: tenant.name,
        slug: tenant.slug,
        email: tenant.branding.contact_email,
        phone: tenant.branding.contact_phone,
        branding: tenant.branding,
        payment_mock_mode: Boolean(tenant.features.payment_mock_mode),
        is_production: Boolean(tenant.features.is_production),
      }
    : null;

  const storedId =
    typeof window !== 'undefined' && getStoredTenantId() && /^\d+$/.test(getStoredTenantId()!)
      ? parseInt(getStoredTenantId()!, 10)
      : null;
  const resolved = resolveTenant();

  const value: TenantContextValue = {
    tenant,
    tenantId: tenant?.id || defaultTenantId || (resolved?.id ? resolved.id : null) || storedId,
    tenantSlug: tenant?.slug || defaultSlug || (resolved?.slug ?? null),
    config: publicConfig,
    isLoading,
    error,
    refresh,
  };

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
}

export function useTenant(): TenantContextValue {
  const context = useContext(TenantContext);
  if (!context) {
    throw new Error('useTenant must be used within a TenantProvider');
  }
  return context;
}

export const useTenantConfig = useTenant;
