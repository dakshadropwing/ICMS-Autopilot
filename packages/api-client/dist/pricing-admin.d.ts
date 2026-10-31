/**
 * Pricing administration APIs
 */
import type { PricingConfig } from './types';
export declare const pricingAdminApi: {
    getConfig: () => Promise<PricingConfig>;
    updateConfig: (data: Partial<PricingConfig>) => Promise<PricingConfig>;
    /** List active country rate overrides (all or filtered) */
    listCountryOverrides: (params?: {
        search?: string;
        include_inactive?: boolean;
    }) => Promise<any[]>;
    createOverride: (data: {
        country_name: string;
        per_kg_rate: number;
        documents_base_rate?: number;
        estimated_days?: string;
        is_active?: boolean;
    }) => Promise<any>;
    updateOverride: (data: {
        country_name: string;
        per_kg_rate: number;
        documents_base_rate?: number;
        estimated_days?: string;
        is_active?: boolean;
    }) => Promise<any>;
    deleteOverride: (id: number) => Promise<any>;
    /** List customer pricing rules for a specific user */
    listCustomerPricingRules: (userId: number) => Promise<any[]>;
    createCustomerPricingRule: (userId: number, data: any) => Promise<any>;
    updateCustomerPricingRule: (userId: number, ruleId: number, data: any) => Promise<any>;
    deleteCustomerPricingRule: (userId: number, ruleId: number) => Promise<{
        deleted: boolean;
    }>;
    refreshCache: () => Promise<{
        message: string;
        tenant_id?: number;
    }>;
};
//# sourceMappingURL=pricing-admin.d.ts.map