'use client';
import { jsx as _jsx } from "react/jsx-runtime";
import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { setTenantId, setTenantSlug } from '@uniex/api-client';
import { setStoredTenantId, getStoredTenantId } from '@uniex/auth';
import { getTenantConfig, resolveTenant, applyBrandingToDocument } from './utils';
const TenantContext = createContext({
    tenant: null,
    tenantId: null,
    tenantSlug: null,
    config: null,
    isLoading: true,
    error: null,
    refresh: async () => { },
});
export function TenantProvider({ children, initialTenant = null, defaultTenantId, defaultSlug, }) {
    const [tenant, setTenant] = useState(initialTenant);
    const [isLoading, setIsLoading] = useState(!initialTenant);
    const [error, setError] = useState(null);
    const refresh = useCallback(async () => {
        setIsLoading(true);
        setError(null);
        try {
            const config = await getTenantConfig();
            if (config) {
                setTenant(config);
                setTenantId(config.id);
                if (config.slug)
                    setTenantSlug(config.slug);
                setStoredTenantId(config.id);
                applyBrandingToDocument(config.branding);
            }
            else if (defaultTenantId) {
                setTenantId(defaultTenantId);
                if (defaultSlug)
                    setTenantSlug(defaultSlug);
                setStoredTenantId(defaultTenantId);
            }
        }
        catch (err) {
            setError(err instanceof Error ? err : new Error(String(err)));
        }
        finally {
            setIsLoading(false);
        }
    }, [defaultTenantId, defaultSlug]);
    useEffect(() => {
        // Immediate pre-fetch sync from URL, env, or local storage
        const resolved = resolveTenant();
        if (resolved?.id) {
            setTenantId(resolved.id);
            setStoredTenantId(resolved.id);
        }
        else {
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
        }
        else {
            setTenantId(tenant.id);
            if (tenant.slug)
                setTenantSlug(tenant.slug);
            setStoredTenantId(tenant.id);
            applyBrandingToDocument(tenant.branding);
        }
    }, [tenant, refresh]);
    const publicConfig = tenant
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
    const storedId = typeof window !== 'undefined' && getStoredTenantId() && /^\d+$/.test(getStoredTenantId())
        ? parseInt(getStoredTenantId(), 10)
        : null;
    const resolved = resolveTenant();
    const value = {
        tenant,
        tenantId: tenant?.id || defaultTenantId || (resolved?.id ? resolved.id : null) || storedId,
        tenantSlug: tenant?.slug || defaultSlug || (resolved?.slug ?? null),
        config: publicConfig,
        isLoading,
        error,
        refresh,
    };
    return _jsx(TenantContext.Provider, { value: value, children: children });
}
export function useTenant() {
    const context = useContext(TenantContext);
    if (!context) {
        throw new Error('useTenant must be used within a TenantProvider');
    }
    return context;
}
export const useTenantConfig = useTenant;
//# sourceMappingURL=provider.js.map