'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';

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
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api'}/tenant/public/config`);
        if (res.ok) {
          const data = await res.json();
          setConfig(data);
          
          // Apply dynamic branding variables to the document
          if (data.branding?.primary_color) {
            document.documentElement.style.setProperty('--brand-blue', data.branding.primary_color);
            document.documentElement.style.setProperty('--brand-blue-dark', data.branding.primary_color); // simplified dark shade
          }
          if (data.branding?.theme_css) {
            const style = document.createElement('style');
            style.innerHTML = data.branding.theme_css;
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
        }
      } catch (error) {
        console.error('Failed to fetch public tenant config:', error);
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
