/**
 * Super Admin (SaaS control plane) and platform-wide APIs
 */
import type { TenantInfo, SaaSPlan, PlatformFeatureItem, GlobalIntegrationItem, MasterDataItem, PlatformAuditLog, ExpiringTenantInfo, SuperAdminDashboardData, SystemHealthData, TenantUserOut, TenantUserInvite, TenantUserUpdate, TenantSubscription, AuditLogPage, KYCDocOut, SuperAdminSessionOut, LiveConversation, LiveMessage, LiveConversationDetail, OperatorOut, BillingSummaryOut, TenantIntegrationOverride, TenantProvisioningOut, SystemAnnouncement, AnnouncementCreate, AnnouncementPatch, TenantExportBundle, SessionRevocationResult, MaintenanceSchedule, MaintenanceIpBypass, IntegrationTestResult, TenantFeatureMatrix, TenantWebhookConfig, WebhookDeliveryRow, TenantWebhookSendResult, DomainDnsInfo, DomainVerifyResult, DomainSslResult, TenantUsageHistory, BusinessKycOverviewRow, TenantBusinessKyc } from './types';
export interface BillingSellerProfile {
    legal_name: string | null;
    gstin: string | null;
    address: string | null;
    state: string | null;
    pincode: string | null;
    email: string | null;
    phone: string | null;
    invoice_prefix: string;
    default_gst_rate: string | null;
    missing_for_invoicing: string[];
}
export interface BillingSellerProfileInput {
    legal_name: string | null;
    gstin: string | null;
    address: string | null;
    state: string | null;
    pincode: string | null;
    email: string | null;
    phone: string | null;
    invoice_prefix: string;
    default_gst_rate: number | null;
}
export interface InvoiceLineInput {
    description: string;
    quantity?: string;
    unit_price: string;
}
export interface InvoiceIssueInput {
    tenant_id: number;
    subscription_id?: number;
    line_items?: InvoiceLineInput[];
    due_date?: string;
    notes?: string;
}
export interface IssuedInvoice {
    id: number;
    invoice_number: string;
    financial_year: string;
    tenant_id: number;
    issue_date: string;
    due_date: string | null;
    currency: string;
    line_items: {
        description: string;
        quantity: string;
        unit_price: string;
        amount: string;
    }[];
    subtotal: string;
    tax_rate: string;
    tax_treatment: 'intra_state' | 'inter_state';
    cgst_amount: string;
    sgst_amount: string;
    igst_amount: string;
    total: string;
    payment_status: string;
}
export interface InvoiceListItem {
    id: number;
    invoice_number: string;
    tenant_id: number;
    issue_date: string;
    total: string;
    currency: string;
    payment_status: string;
}
export declare const superadminApi: {
    getDashboard: () => Promise<SuperAdminDashboardData>;
    listTenants: (status?: string) => Promise<TenantInfo[]>;
    createTenant: (data: any) => Promise<{
        success: boolean;
        tenant_id: number;
        slug: string;
        subscription_ends_at?: string;
        provisioning_status?: string;
    }>;
    getTenantProvisioning: (tenantId: number) => Promise<TenantProvisioningOut>;
    retryTenantProvisioning: (tenantId: number) => Promise<{
        success: boolean;
        tenant_id: number;
        provisioning_status: string;
        provisioning_error?: string | null;
    }>;
    getTenant: (id: number) => Promise<TenantInfo>;
    updateTenant: (id: number, data: Partial<TenantInfo>) => Promise<{
        success: boolean;
        tenant_id: number;
        company_name: string;
        status: string;
    }>;
    updateTenantStatus: (id: number, status: string) => Promise<{
        success: boolean;
    }>;
    deleteTenant: (id: number) => Promise<{
        ok: boolean;
        message?: string;
    }>;
    revokeTenantSessions: (id: number) => Promise<SessionRevocationResult>;
    exportTenantData: (id: number) => Promise<TenantExportBundle>;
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
    deletePlan: (id: number) => Promise<{
        success: boolean;
        message: string;
        id: number;
    }>;
    listPlatformFeatures: () => Promise<PlatformFeatureItem[]>;
    createPlatformFeature: (data: Partial<PlatformFeatureItem>) => Promise<PlatformFeatureItem>;
    updatePlatformFeature: (id: number, data: Partial<PlatformFeatureItem>) => Promise<PlatformFeatureItem>;
    deletePlatformFeature: (id: number) => Promise<{
        success: boolean;
        message: string;
        id: number;
    }>;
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
    updateMasterData: (id: number, data: Partial<MasterDataItem>) => Promise<MasterDataItem>;
    deleteMasterData: (id: number) => Promise<{
        success: boolean;
        id: number;
        message?: string;
    }>;
    deactivateMasterData: (id: number) => Promise<{
        success: boolean;
        id: number;
        message?: string;
    }>;
    listAuditLogs: (tenantId?: number) => Promise<PlatformAuditLog[]>;
    getSystemHealth: () => Promise<SystemHealthData>;
    getMaintenanceStatus: () => Promise<{
        enabled: boolean;
        message: string;
        updated_at?: string | null;
        updated_by?: string | null;
    }>;
    toggleMaintenanceMode: (enabled: boolean, message?: string) => Promise<{
        enabled: boolean;
        message: string;
        updated_at?: string | null;
        updated_by?: string | null;
    }>;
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
    listTenantUsers: (tenantId: number) => Promise<TenantUserOut[]>;
    inviteTenantUser: (tenantId: number, data: TenantUserInvite) => Promise<{
        success: boolean;
        user_id: number;
        email: string;
        role: string;
        temp_password?: string;
        message: string;
    }>;
    updateTenantUser: (tenantId: number, userId: number, data: TenantUserUpdate) => Promise<{
        success: boolean;
        user_id: number;
        email: string;
        role: string;
        is_active: boolean;
    }>;
    deactivateTenantUser: (tenantId: number, userId: number) => Promise<{
        success: boolean;
        message: string;
    }>;
    getTenantSubscription: (tenantId: number) => Promise<TenantSubscription>;
    extendSubscription: (tenantId: number, data: {
        months: number;
        reason?: string;
    }) => Promise<{
        success: boolean;
        months_extended: number;
        new_expiry: string;
        status: string;
    }>;
    changeSubscriptionPlan: (tenantId: number, data: {
        plan_id: number;
        reason?: string;
    }) => Promise<{
        success: boolean;
        old_plan: string;
        new_plan: string;
        new_plan_id: number;
    }>;
    cancelSubscription: (tenantId: number, data: {
        reason?: string;
    }) => Promise<{
        success: boolean;
        message: string;
        expiry?: string;
    }>;
    listAuditLogsPaginated: (params: {
        tenant_id?: number;
        action?: string;
        actor_email?: string;
        entity_type?: string;
        date_from?: string;
        date_to?: string;
        page?: number;
        page_size?: number;
    }) => Promise<AuditLogPage>;
    /** One row per agency with its business-verification progress. */
    listBusinessKyc: () => Promise<BusinessKycOverviewRow[]>;
    getTenantBusinessKyc: (tenantId: number) => Promise<TenantBusinessKyc>;
    listTenantKYC: (tenantId: number) => Promise<KYCDocOut[]>;
    reviewKYCDocument: (docId: number, data: {
        status: string;
        rejection_reason?: string;
    }) => Promise<{
        success: boolean;
        doc_id: number;
        status: string;
    }>;
    /** Fetch the KYC document binary as a Blob for in-browser preview. */
    fetchKYCDocument: (docId: number) => Promise<Blob>;
    listSessions: () => Promise<SuperAdminSessionOut[]>;
    /** End one device — pass all of its `session_ids`. */
    revokeSessions: (sessionIds: string[]) => Promise<{
        success: boolean;
        ended: number;
        message: string;
    }>;
    /** Log the explicit end of an impersonation session in the audit trail. */
    logImpersonationEnd: (tenantId: number, auditRef: string) => Promise<{
        success: boolean;
        action: string;
        audit_ref: string;
    }>;
    getMaintenanceSchedule: () => Promise<MaintenanceSchedule>;
    setMaintenanceSchedule: (data: Partial<MaintenanceSchedule>) => Promise<MaintenanceSchedule>;
    getMaintenanceIpBypass: () => Promise<MaintenanceIpBypass>;
    setMaintenanceIpBypass: (ipList: string[]) => Promise<MaintenanceIpBypass>;
    listOperators: () => Promise<OperatorOut[]>;
    inviteOperator: (data: {
        email: string;
        full_name: string;
        role?: string;
        password?: string;
    }) => Promise<{
        success: boolean;
        user_id: number;
        email: string;
        temp_password?: string;
        message: string;
    }>;
    updateOperator: (operatorId: number, data: {
        is_active?: boolean;
        role?: string;
    }) => Promise<{
        success: boolean;
        operator_id: number;
        is_active: boolean;
    }>;
    deleteOperator: (operatorId: number) => Promise<{
        success: boolean;
        operator_id: number;
    }>;
    getBillingSummary: () => Promise<BillingSummaryOut>;
    getSellerProfile: () => Promise<BillingSellerProfile>;
    saveSellerProfile: (body: BillingSellerProfileInput) => Promise<BillingSellerProfile>;
    issueInvoice: (body: InvoiceIssueInput) => Promise<IssuedInvoice>;
    listInvoices: (params?: {
        tenant_id?: number;
        limit?: number;
        offset?: number;
    }) => Promise<{
        total: number;
        items: InvoiceListItem[];
    }>;
    downloadInvoicePdf: (invoiceId: number, invoiceNumber: string) => Promise<void>;
    listTenantIntegrations: (tenantId: number) => Promise<TenantIntegrationOverride[]>;
    updateTenantIntegration: (tenantId: number, providerCode: string, data: {
        is_enabled?: boolean;
        environment?: string;
        api_key?: string;
        api_secret?: string;
        account_number?: string;
        webhook_secret?: string;
        config_json?: string;
        /** Provider-specific credential fields (see `fields` on the listing). Blank values keep what is stored. */
        credentials?: Record<string, string>;
        clear_fields?: string[];
    }) => Promise<{
        success: boolean;
        synced_to_platform?: boolean;
        provider_code: string;
        has_custom_credentials: boolean;
        credentials_masked: Record<string, string>;
        is_enabled: boolean;
        environment: string;
    }>;
    testTenantIntegration: (tenantId: number, providerCode: string) => Promise<IntegrationTestResult>;
    /** Remove the tenant's own settings so the platform defaults apply again. */
    resetTenantIntegration: (tenantId: number, providerCode: string) => Promise<{
        success: boolean;
    }>;
    getFeatureMatrix: (tenantId: number) => Promise<TenantFeatureMatrix>;
    removeLegacyFeature: (tenantId: number, key: string) => Promise<{
        success: boolean;
    }>;
    getTenantWebhook: (tenantId: number) => Promise<TenantWebhookConfig>;
    saveTenantWebhook: (tenantId: number, data: {
        url: string | null;
        events: string[] | null;
    }) => Promise<TenantWebhookConfig>;
    rotateTenantWebhookSecret: (tenantId: number) => Promise<TenantWebhookConfig>;
    testTenantWebhook: (tenantId: number) => Promise<TenantWebhookSendResult>;
    listTenantWebhookDeliveries: (tenantId: number, status?: "success" | "failed") => Promise<WebhookDeliveryRow[]>;
    retryTenantWebhookDelivery: (tenantId: number, deliveryId: number) => Promise<TenantWebhookSendResult>;
    getDomainDns: (tenantId: number, domainId: number) => Promise<DomainDnsInfo>;
    verifyTenantDomain: (tenantId: number, domainId: number) => Promise<DomainVerifyResult>;
    makeTenantDomainPrimary: (tenantId: number, domainId: number) => Promise<{
        success: boolean;
        domain: string;
    }>;
    checkTenantDomainSsl: (tenantId: number, domainId: number) => Promise<DomainSslResult>;
    getTenantUsage: (tenantId: number, months?: number) => Promise<TenantUsageHistory>;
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
export interface RbacPermission {
    id: number;
    code: string;
    description?: string | null;
    category?: string | null;
}
export interface RbacRole {
    id: number;
    name: string;
    description?: string | null;
    is_system: boolean;
    permissions: string[];
}
export declare const rbacApi: {
    listPermissions: () => Promise<RbacPermission[]>;
    listRoles: () => Promise<RbacRole[]>;
    createRole: (data: {
        name: string;
        description?: string;
        permissions: string[];
    }) => Promise<RbacRole>;
    updateRole: (id: number, data: {
        description?: string;
        permissions?: string[];
    }) => Promise<RbacRole>;
    deleteRole: (id: number) => Promise<void>;
};
export declare const liveSupportApi: {
    listConversations: (status?: string) => Promise<LiveConversation[]>;
    inbox: () => Promise<LiveConversation[]>;
    getConversation: (id: number) => Promise<LiveConversationDetail>;
    sendMessage: (id: number, body: string, attachment_url?: string) => Promise<LiveMessage>;
    setStatus: (id: number, status: "open" | "pending" | "resolved" | "closed") => Promise<LiveConversation>;
    createConversation: (data: {
        subject?: string;
        message: string;
        priority?: string;
        tenant_id?: number;
    }) => Promise<LiveConversationDetail>;
};
/**
 * Build the WebSocket URL for a live-support conversation room. The session travels in the httpOnly cookie the
 * browser attaches to the handshake (WebSockets cannot send Authorization headers); the URL carries only the app id.
 */
export declare function supportWsUrl(conversationId: number): string;
export interface LoggableContainer {
    name: string;
    status: string;
    image: string;
    container_id: string;
}
export declare const logsApi: {
    listContainers: () => Promise<LoggableContainer[]>;
};
export interface TenantUsageRow {
    tenant_id: number;
    company_name: string;
    plan_name: string;
    month_key: string;
    shipments_used: number;
    /** All-time bookings for the tenant (shipments_used is the selected month only). */
    shipments_total: number;
    shipments_limit: number;
    customers_used: number;
    customers_limit: number;
    users_used: number;
    users_limit: number;
}
export declare const usageApi: {
    listAll: (month_key?: string) => Promise<TenantUsageRow[]>;
};
export declare const systemAnnouncementsApi: {
    list: () => Promise<SystemAnnouncement[]>;
    create: (data: AnnouncementCreate) => Promise<SystemAnnouncement>;
    update: (id: number, data: AnnouncementPatch) => Promise<SystemAnnouncement>;
    delete: (id: number) => Promise<{
        status: string;
        id: number;
    }>;
};
/** Website enquiries (demo / quote / contact) from the ShippySoft marketing site. */
export type MarketingLeadStatus = 'new' | 'contacted' | 'qualified' | 'demo_scheduled' | 'closed_won' | 'closed_lost';
export type MarketingLead = {
    id: string;
    source: string;
    intent: 'demo' | 'quote' | 'contact' | 'waitlist';
    full_name: string;
    email: string;
    company: string;
    job_title: string | null;
    website: string | null;
    country: string;
    volume_tier: string | null;
    improvement_notes: string;
    contact_method: string | null;
    phone: string | null;
    consent_given: boolean;
    status: MarketingLeadStatus;
    is_priority: boolean;
    submitted_at: string | null;
    created_at: string;
};
export type MarketingLeadFilters = {
    intent?: MarketingLead['intent'];
    status?: MarketingLeadStatus;
    priority_only?: boolean;
    date_from?: string;
    date_to?: string;
    limit?: number;
    offset?: number;
};
export declare const marketingLeadsApi: {
    list: (filters?: MarketingLeadFilters) => Promise<MarketingLead[]>;
    setStatus: (id: string, status: MarketingLeadStatus) => Promise<MarketingLead>;
    /** Permanently erase an enquiry (GDPR erasure). Needs leads.manage; audited server-side. */
    remove: (id: string) => Promise<void>;
};
export interface PublicBranding {
    slug: string;
    portal_name: string;
    logo_url: string | null;
    favicon_url: string | null;
    primary_color: string;
    secondary_color: string;
    theme_css: string | null;
}
export declare const publicApi: {
    getBranding: (slug: string) => Promise<PublicBranding>;
    getDomainVerificationToken: (tenantId: number, domain: string) => Promise<{
        domain: string;
        record_type: string;
        record_name: string;
        record_value: string;
        instructions: string;
    }>;
    verifyDomain: (tenantId: number, domain: string) => Promise<any>;
    getQuota: (slug: string) => Promise<any>;
};
/** Same cookie-session pattern as supportWsUrl -- see above. */
export declare function logStreamWsUrl(containerName: string, tail?: number): string;
//# sourceMappingURL=superadmin.d.ts.map