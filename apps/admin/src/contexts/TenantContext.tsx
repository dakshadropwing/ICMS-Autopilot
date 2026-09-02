'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';

interface TenantInfo {
  id: string;
}

interface TenantContextValue {
  tenant: TenantInfo | null;
  loading: boolean;
}

const TenantContext = createContext<TenantContextValue | null>(null);

export function TenantProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [tenant, setTenant] = useState<TenantInfo | null>(null);

  useEffect(() => {
    if (user?.tenant_id) {
      setTenant({ id: user.tenant_id });
    } else {
      setTenant(null);
    }
  }, [user]);

  return (
    <TenantContext.Provider
      value={{
        tenant,
        loading: !user,
      }}
    >
      {children}
    </TenantContext.Provider>
  );
}

export function useTenant() {
  const context = useContext(TenantContext);
  if (!context) {
    throw new Error('useTenant must be used within TenantProvider');
  }
  return context;
}
