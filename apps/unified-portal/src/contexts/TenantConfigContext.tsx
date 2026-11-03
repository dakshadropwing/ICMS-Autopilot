'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { setTenantId, setTenantSlug } from '@uniex/api-client';
import { setStoredTenantId } from '@uniex/auth';
import { sanitiseThemeCss } from '@/lib/sanitiseThemeCss';

interface TenantBranding {
  logo_url: string | null;
  favicon_url: string | null;
  primary_color: string | null;
  secondary_color: string | null;
  theme_css: string | null;
  white_label_portal_name: string | null;
}

interface PublicConfig {
  tenant_id: number;
  company_name: string;
  email: string | null;
  phone: string | null;
  branding: TenantBranding;
  payment_mock_mode: boolean;
  is_production: boolean;
}

interface TenantConfigContextType {
  config: PublicConfig | null;
  loading: boolean;
  isShippySoft: boolean;
  tenantSlug: string;
}

const TenantConfigContext = createContext<TenantConfigContextType>({
  config: null,
  loading: true,
  isShippySoft: false,
  tenantSlug: 'uniex',
});

/**
 * The tenant config arrives after the page loads, and a subtree can hydrate late (inside Suspense), after
 * it has already arrived. Reading it during that first client render would not match the server HTML
 * ("Hydration failed" for text such as the agency name). So a component sees the config only once it
 * has mounted; until then it renders exactly what the server rendered.
 */
export const useTenantConfig = (): TenantConfigContextType => {
  const ctx = useContext(TenantConfigContext);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? ctx : { config: null, loading: ctx.loading, isShippySoft: ctx.isShippySoft, tenantSlug: ctx.tenantSlug };
};

export const TenantConfigProvider = ({ children }: { children: React.ReactNode }) => {
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [isShippySoft, setIsShippySoft] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const host = window.location.host || '';
      return process.env.NEXT_PUBLIC_TENANT_SLUG === 'shippysoft' || host.includes(':3003');
    }
    return process.env.NEXT_PUBLIC_TENANT_SLUG === 'shippysoft';
  });
  const [tenantSlug, setTenantSlugState] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const host = window.location.host || '';
      return process.env.NEXT_PUBLIC_TENANT_SLUG || (host.includes(':3003') ? 'shippysoft' : 'uniex');
    }
    return process.env.NEXT_PUBLIC_TENANT_SLUG || 'uniex';
  });

  useEffect(() => {
    const fetchConfig = async () => {
      try {
        const host = typeof window !== 'undefined' ? window.location.host : '';
        const domain = host ? host.split(':')[0] : '';
        const parts = domain ? domain.split('.') : [];
        let subdomain = '';
        if (parts.length >= 2 && !['www', 'api', 'admin', 'localhost', '127.0.0.1'].includes(parts[0])) {
          subdomain = parts[0];
        }
        const envSlug = process.env.NEXT_PUBLIC_TENANT_SLUG || (host.includes(':3003') ? 'shippysoft' : 'uniex');
        const effectiveSlug = subdomain || envSlug;
        setTenantSlugState(effectiveSlug);

        const isInitialShippy = effectiveSlug === 'shippysoft';
        setIsShippySoft(isInitialShippy);
        document.documentElement.setAttribute('data-tenant', isInitialShippy ? 'shippysoft' : 'uniex');
        if (isInitialShippy) {
          document.body.style.fontFamily = "var(--font-jakarta), 'Plus Jakarta Sans', system-ui, sans-serif";
        } else {
          document.body.style.fontFamily = "var(--font-outfit), 'Inter', system-ui, sans-serif";
        }

        const headers: Record<string, string> = {
          Accept: 'application/json',
          'x-tenant-slug': effectiveSlug,
        };
        setTenantSlug(effectiveSlug);

        const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
        let query = domain ? `?domain=${encodeURIComponent(domain)}` : '';
        if (effectiveSlug && !subdomain) {
          query += (query ? '&' : '?') + `slug=${encodeURIComponent(effectiveSlug)}`;
        }
        const res = await fetch(`${apiUrl}/api/tenant/public/config${query}`, { headers });

        if (res.ok) {
          const data = await res.json();
          setConfig(data);
          if (data.tenant_id) {
            setTenantId(data.tenant_id);
            setStoredTenantId(data.tenant_id);
          }
          if (data.slug || subdomain) {
            setTenantSlug(data.slug || subdomain);
            setTenantSlugState(data.slug || subdomain);
          }

          const isShippy = (data.slug === 'shippysoft') ||
            (data.branding?.white_label_portal_name?.toLowerCase().includes('shippy')) ||
            effectiveSlug === 'shippysoft';
          setIsShippySoft(isShippy);

          document.documentElement.setAttribute('data-tenant', isShippy ? 'shippysoft' : 'uniex');
          if (isShippy) {
            document.body.style.fontFamily = "var(--font-jakarta), 'Plus Jakarta Sans', system-ui, sans-serif";
          } else {
            document.body.style.fontFamily = "var(--font-outfit), 'Inter', system-ui, sans-serif";
          }

          // Apply dynamic branding variables to the document
          const hexToRgb = (hex: string) => {
            const h = hex.replace('#', '');
            const r = parseInt(h.length === 3 ? h[0] + h[0] : h.slice(0, 2), 16) || 0;
            const g = parseInt(h.length === 3 ? h[1] + h[1] : h.slice(2, 4), 16) || 0;
            const b = parseInt(h.length === 3 ? h[2] + h[2] : h.slice(4, 6), 16) || 0;
            return { r, g, b };
          };

          const rgbToHex = (r: number, g: number, b: number) => {
            const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
            return `#${clamp(r).toString(16).padStart(2, '0')}${clamp(g).toString(16).padStart(2, '0')}${clamp(b).toString(16).padStart(2, '0')}`;
          };

          const darken = (hex: string, amount: number) => {
            const { r, g, b } = hexToRgb(hex);
            return rgbToHex(r * (1 - amount), g * (1 - amount), b * (1 - amount));
          };

          const lighten = (hex: string, amount: number) => {
            const { r, g, b } = hexToRgb(hex);
            return rgbToHex(r + (255 - r) * amount, g + (255 - g) * amount, b + (255 - b) * amount);
          };

          const deepDarken = (hex: string) => {
            const { r, g, b } = hexToRgb(hex);
            return rgbToHex(Math.min(20, r * 0.08), Math.min(30, g * 0.12), Math.max(25, Math.min(55, b * 0.22)));
          };

          if (data.branding?.primary_color) {
            const primary = data.branding.primary_color;
            const { r, g, b } = hexToRgb(primary);
            const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
            const textColor = luminance > 0.55 ? '#0F172A' : '#ffffff';

            document.documentElement.style.setProperty('--brand-primary', primary);
            document.documentElement.style.setProperty('--color-brand', primary);
            document.documentElement.style.setProperty('--brand-dark', darken(primary, 0.20));
            document.documentElement.style.setProperty('--brand-light', lighten(primary, 0.92));
            document.documentElement.style.setProperty('--brand-tint-border', lighten(primary, 0.70));
            document.documentElement.style.setProperty('--brand-surface-dark', deepDarken(primary));
            document.documentElement.style.setProperty('--brand-surface-darker', darken(deepDarken(primary), 0.5));
            document.documentElement.style.setProperty('--ink-deep', deepDarken(primary));
            document.documentElement.style.setProperty('--ink-deep-2', darken(deepDarken(primary), 0.5));
            document.documentElement.style.setProperty('--brand-blue', primary);
            document.documentElement.style.setProperty('--brand-blue-dark', darken(primary, 0.20));
            document.documentElement.style.setProperty('--brand-blue-text', textColor);
          }

          if (data.branding?.secondary_color) {
            const secondary = data.branding.secondary_color;
            document.documentElement.style.setProperty('--brand-accent', secondary);
            document.documentElement.style.setProperty('--brand-yellow', secondary);
            document.documentElement.style.setProperty('--brand-yellow-dark', darken(secondary, 0.15));
            document.documentElement.style.setProperty('--accent-gold', secondary);
            document.documentElement.style.setProperty('--accent-gold-soft', darken(secondary, 0.15));
          }

          if (data.branding?.theme_css) {
            const safeCss = sanitiseThemeCss(data.branding.theme_css);
            if (safeCss) {
              let styleEl = document.getElementById('tenant-dynamic-theme') as HTMLStyleElement | null;
              if (!styleEl) {
                styleEl = document.createElement('style');
                styleEl.id = 'tenant-dynamic-theme';
                document.head.appendChild(styleEl);
              }
              styleEl.textContent = safeCss;
            }
          }
          if (data.branding?.favicon_url) {
            let link: HTMLLinkElement | null = document.querySelector("link[rel~='icon']");
            if (!link) {
              link = document.createElement('link');
              link.rel = 'icon';
              document.head.appendChild(link);
            }
            link.href = data.branding.favicon_url;
          }
          if (data.branding?.white_label_portal_name) {
            document.title = `${data.branding.white_label_portal_name} — Smart International Express & Logistics`;
          }
        } else {
          // Silently fall back to defaults for missing endpoints
          if (res.status !== 404) {
            console.warn(`[TenantConfig] API returned ${res.status} - using default branding`);
          }
        }
      } catch (error) {
        // Silently fall back to defaults on network errors
        // The default CSS variables in globals.css will be used
      } finally {
        setLoading(false);
      }
    };

    fetchConfig();
  }, []);

  return (
    <TenantConfigContext.Provider value={{ config, loading, isShippySoft, tenantSlug }}>
      {children}
    </TenantConfigContext.Provider>
  );
};
