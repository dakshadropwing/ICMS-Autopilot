import React from 'react';
import type { TenantConfig, TenantContextValue } from './types';
export interface TenantProviderProps {
    children: React.ReactNode;
    initialTenant?: TenantConfig | null;
    defaultTenantId?: number;
    defaultSlug?: string;
}
export declare function TenantProvider({ children, initialTenant, defaultTenantId, defaultSlug, }: TenantProviderProps): React.JSX.Element;
export declare function useTenant(): TenantContextValue;
export declare const useTenantConfig: typeof useTenant;
//# sourceMappingURL=provider.d.ts.map