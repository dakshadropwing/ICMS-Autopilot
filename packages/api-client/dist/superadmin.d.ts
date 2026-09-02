/**
 * Super Admin (SaaS control plane) and platform-wide APIs
 */
import type { TenantInfo, SaaSPlan, GlobalIntegrationItem, MasterDataItem, PlatformAuditLog, ExpiringTenantInfo, SuperAdminDashboardData, SystemHealthData } from './types';
export declare const superadminApi: {
    getDashboard: () => Promise<SuperAdminDashboardData>;
    listTenants: (status?: string) => Promise<TenantInfo[]>;
    createTenant: (data: any) => Promise<{
        success: boolean;
        tenant_id: number;
        slug: string;
        subscription_ends_at?: string;
    }>;
    getTenant: (id: number) => Promise<TenantInfo>;
    updateTenant: (id: number, data: Partial<TenantInfo>) => Promise<{
        success: boolean;
    }>;
    updateTenantStatus: (id: number, status: string) => Promise<{
        success: boolean;
    }>;
    listFeatures: (tenantId: number) => Promise<{
        id: number;
        feature_key: string;
        is_enabled: boolean;
        config?: string;
    }[]>;
    updateFeature: (tenantId: number, data: {
        feature_key: string;
        is_enabled: boolean;
        config?: string;
    }) => Promise<{
        success: boolean;
        feature_key: string;
        is_enabled: boolean;
    }>;
    batchUpdateFeatures: (tenantId: number, flags: {
        feature_key: string;
        is_enabled: boolean;
        config?: string;
    }[]) => Promise<{
        success: boolean;
        features: {
            feature_key: string;
            is_enabled: boolean;
            config?: string;
        }[];
    }>;
    listPlans: () => Promise<SaaSPlan[]>;
    createPlan: (data: Partial<SaaSPlan>) => Promise<SaaSPlan>;
    updatePlan: (id: number, data: Partial<SaaSPlan>) => Promise<SaaSPlan>;
    listIntegrations: () => Promise<GlobalIntegrationItem[]>;
    updateIntegration: (providerCode: string, data: any) => Promise<GlobalIntegrationItem>;
    testIntegration: (providerCode: string, data: any) => Promise<{
        success: boolean;
        provider_code: string;
        message: string;
        latency_ms: number;
        details: any;
    }>;
    getExpiringTenants: () => Promise<ExpiringTenantInfo[]>;
    triggerExpirationScan: () => Promise<{
        success: boolean;
        locked_count: number;
        message: string;
    }>;
    sendAIReminder: (data: {
        tenant_id: number;
        channel?: string;
        custom_message?: string;
        offer_discount_pct?: number;
    }) => Promise<{
        success: boolean;
        tenant_name: string;
        channel: string;
        message: string;
        sent_at: string;
    }>;
    listMasterData: (category?: string) => Promise<MasterDataItem[]>;
    createMasterData: (data: Partial<MasterDataItem>) => Promise<MasterDataItem>;
    listAuditLogs: (tenantId?: number) => Promise<PlatformAuditLog[]>;
    getSystemHealth: () => Promise<SystemHealthData>;
    impersonateTenant: (tenantId: number) => Promise<{
        exchange_code: string;
        tenant_id: number;
        tenant_name: string;
        expires_in: number;
        audit_ref: string;
    }>;
    getBranding: (tenantId: number) => Promise<any>;
    updateBranding: (tenantId: number, data: any) => Promise<any>;
    getDomains: (tenantId: number) => Promise<any[]>;
    addDomain: (tenantId: number, data: {
        domain: string;
        is_primary?: boolean;
    }) => Promise<any>;
    deleteDomain: (tenantId: number, domainId: number) => Promise<any>;
};
export declare const notificationsApi: {
    list: (limit?: number) => Promise<{
        unread_count: number;
        total_count: number;
        notifications: any[];
    }>;
    markRead: (id: number) => Promise<any>;
    markAllRead: () => Promise<{
        message: string;
        count: number;
    }>;
    sendAIReminder: (data: {
        tenant_id: number;
        channel?: string;
        custom_message?: string;
        offer_discount_pct?: number;
    }) => Promise<{
        success: boolean;
        tenant_name: string;
        message: string;
        sent_at: string;
    }>;
};
//# sourceMappingURL=superadmin.d.ts.map