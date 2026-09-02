/**
 * Pricing administration APIs
 */
import type { PricingConfig } from './types';
export declare const pricingAdminApi: {
    getConfig: () => Promise<PricingConfig>;
    updateConfig: (data: Partial<PricingConfig>) => Promise<PricingConfig>;
    createOverride: (data: {
        country_name: string;
        per_kg_rate: number;
        documents_base_rate?: number;
        estimated_days?: string;
        is_active?: boolean;
    }) => Promise<any>;
};
//# sourceMappingURL=pricing-admin.d.ts.map