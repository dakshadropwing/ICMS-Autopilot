'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { setTenantId, setTenantSlug } from '@uniex/api-client';
import { setStoredTenantId } from '@uniex/auth';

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
}

const SAFE_THEME_DECLARATION = /^\s*(--(?:brand|color)-[a-z0-9-]+)\s*:\s*([^;{}<>"'\\]+?)\s*$/i;

function sanitizeThemeCss(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(';')
    .map((decl) => SAFE_THEME_DECLARATION.exec(decl))
    .filter((m): m is RegExpExecArray => m !== null && !/url\(|expression\(|javascript:/i.test(m[2]))
    .map((m) => `${m[1]}:${m[2]};`)
    .join('');
}

const TenantConfigContext = createContext<TenantConfigContextType>({
  config: null,
  loading: true,
});

export const useTenantConfig = () => useContext(TenantConfigContext);

export const TenantConfigProvider = ({ children }: { children: React.ReactNode }) => {
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [loading, setLoading] = useState(true);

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

        const headers: Record<string, string> = { Accept: 'application/json' };
        if (subdomain) {
          headers['x-tenant-slug'] = subdomain;
          setTenantSlug(subdomain);
        }

        const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
        const query = domain ? `?domain=${encodeURIComponent(domain)}` : '';
        const res = await fetch(`${apiUrl}/api/public/tenant/config${query}`, { headers });

        if (res.ok) {
          const data = await res.json();
          setConfig(data);
          if (data.tenant_id) {
            setTenantId(data.tenant_id);
            setStoredTenantId(data.tenant_id);
          }
          if (data.slug || subdomain) {
            setTenantSlug(data.slug || subdomain);
          }

          // Apply dynamic branding variables to the document
          if (data.branding?.primary_color) {
            const primary = data.branding.primary_color;
            document.documentElement.style.setProperty('--brand-blue', primary);

            // Compute a proper darker shade for hover (darken by ~25%)
            const darken = (hex: string, amount: number) => {
              const h = hex.replace('#', '');
              const r = Math.max(0, Math.round(parseInt(h.slice(0, 2), 16) * (1 - amount)));
              const g = Math.max(0, Math.round(parseInt(h.slice(2, 4), 16) * (1 - amount)));
              const b = Math.max(0, Math.round(parseInt(h.slice(4, 6), 16) * (1 - amount)));
              return `#${r.toString(16).padStart(2,'0')}${g.toString(16).padStart(2,'0')}${b.toString(16).padStart(2,'0')}`;
            };
            document.documentElement.style.setProperty('--brand-blue-dark', darken(primary, 0.25));

            // Pick text colour that contrasts against the primary button background
            const h = primary.replace('#', '');
            const luminance = 0.299 * parseInt(h.slice(0,2),16)/255
                            + 0.587 * parseInt(h.slice(2,4),16)/255
                            + 0.114 * parseInt(h.slice(4,6),16)/255;
            document.documentElement.style.setProperty('--brand-blue-text', luminance > 0.55 ? '#0F2B13' : '#ffffff');
          }
          const safeThemeCss = sanitizeThemeCss(data.branding?.theme_css);
          if (safeThemeCss) {
            const style = document.createElement('style');
            style.textContent = `:root{${safeThemeCss}}`;
            document.head.appendChild(style);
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
            document.title = data.branding.white_label_portal_name;
          }
        } else if (res.status !== 404) {
          console.warn(`[TenantConfig] API returned ${res.status} - using default branding`);
        }
      } catch {
        // Silently fall back to defaults on network errors — the default
        // CSS variables in globals.css cover this case.
      } finally {
        setLoading(false);
      }
    };

    fetchConfig();
  }, []);

  return (
    <TenantConfigContext.Provider value={{ config, loading }}>
      {children}
    </TenantConfigContext.Provider>
  );
};
