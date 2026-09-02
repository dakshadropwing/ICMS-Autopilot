'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { getTenantConfig, TenantConfig } from '@uniex/tenant-config';

type TenantContextType = {
  tenant: TenantConfig | null;
  isLoading: boolean;
};

const TenantContext = createContext<TenantContextType>({
  tenant: null,
  isLoading: true,
});

export function TenantProvider({ children }: { children: React.ReactNode }) {
  const [tenant, setTenant] = useState<TenantConfig | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function initTenant() {
      try {
        const config = await getTenantConfig();
        setTenant(config);
        
        if (config?.branding) {
          const root = document.documentElement;
          if (config.branding.primary_color) {
            root.style.setProperty('--accent', config.branding.primary_color);
            root.style.setProperty('--accent-dark', config.branding.primary_color);
          }
          if (config.branding.secondary_color) {
            root.style.setProperty('--secondary-color', config.branding.secondary_color);
          }
          
          if (config.branding.name) {
            document.title = `${config.branding.name} | Customer Portal`;
          }
          
          if (config.branding.favicon_url) {
            const link = document.querySelector("link[rel~='icon']") as HTMLLinkElement;
            if (link) {
              link.href = config.branding.favicon_url;
            } else {
              const newLink = document.createElement('link');
              newLink.rel = 'icon';
              newLink.href = config.branding.favicon_url;
              document.head.appendChild(newLink);
            }
          }
        }
      } catch (error) {
        console.error('Failed to load tenant configuration', error);
      } finally {
        setIsLoading(false);
      }
    }
    initTenant();
  }, []);

  return (
    <TenantContext.Provider value={{ tenant, isLoading }}>
      {children}
    </TenantContext.Provider>
  );
}

export function useTenant() {
  return useContext(TenantContext);
}
