/**
 * @uniex/api-client
 *
 * Comprehensive type-safe API client for UNiEx backend.
 *
 * This is the main export file. All API methods and types are re-exported here
 * for easy importing across all frontend applications.
 */
// Core API utilities and configuration
export { getApiBaseUrl, getSuperadminApiBaseUrl, BASE_URL, SUPERADMIN_BASE_URL, isDevelopmentEnvironment, request, onMaintenance, onTenantLocked, fetchMaintenanceStatus, setTenantId, getTenantId, setTenantSlug, getTenantSlug, initApiClient, setAppId, getAppId, setCsrfToken, getCsrfToken, clearSession, hasSession, installErrorReporting, reportClientError, sanitizeClientText, restoreSession, ensureCsrfToken, withCookieAuth, MaintenanceError, isMaintenanceError, MAINTENANCE_EVENT, MAINTENANCE_CLEARED_EVENT, FEATURE_DISABLED_EVENT, } from './core';
// API namespaces and methods
export { authApi, usersApi } from './auth';
export { settingsApi } from './settings';
export { pricingApi } from './pricing';
export { shipmentsApi, trackingApi, addressesApi, adminApi, operationsApi, fieldApi, } from './shipments';
export { paymentsApi } from './payments';
export * from './payments';
export { documentsApi } from './documents';
export { kycApi, kycAdminApi } from './kyc';
export { businessKycApi } from './business-kyc';
export * from './business-kyc';
export { supportApi, helpdeskAdminApi } from './support';
export { couponsApi, promoAdminApi } from './coupons';
export { blogApi } from './blog';
export { announcementsApi } from './announcements';
export { pricingAdminApi } from './pricing-admin';
export * from './pricing-console';
export { crmApi } from './crm';
export { superadminApi, systemAnnouncementsApi, marketingLeadsApi, notificationsApi, rbacApi, liveSupportApi, supportWsUrl, logsApi, logStreamWsUrl, usageApi, publicApi } from './superadmin';
export { tenantLiveSupportApi, tenantSupportWsUrl } from './live-support';
// AI Agents & Command Center
export { aiAssistantApi, aiLeadApi, aiQuotationApi, aiPricingApi, aiSupportApi, aiOperationsApi, aiPickupApi, aiPaymentApi, aiAccountsApi, aiVendorApi, aiExceptionApi, aiMarketingApi, aiRetentionApi, aiBookingApi, aiConciergeApi, aiOpsConciergeApi, aiReportingApi, } from './ai';
export { adminAiApi } from './admin-ai';
export { opsLogisticsApi, sendOpsLogisticsMessage, confirmOpsLogisticsAction, getOpsLogisticsOverview, getOpsLogisticsCapabilities, getOpsLogisticsHistory, getOpsLogisticsConversation, } from './opsLogistics';
export { hubAgentApi, sendHubAgentMessage, confirmHubAgentAction, getHubAgentOverview, getHubAgentCapabilities, getHubAgentContext, } from './hubAgent';
export { aiConversationsAdminApi } from './ai-conversations-admin';
export { exceptionsApi } from './exceptions';
export * from './exceptions';
export { marketingApi } from './marketing';
export * from './marketing';
export { retentionApi } from './retention';
export * from './retention';
export * from './finance';
export { bookingAssistantApi } from './booking-ai';
export { carrierApi } from './carriers';
export { walletApi } from './wallet';
export { incentivesApi } from './incentives';
export { cashApi } from './cash';
export { vendorBillsApi } from './vendor-bills';
export * from './vendor-bills';
export { adminInvoiceApi } from './admin-invoices';
export * from './admin-invoices';
export { hubsApi } from './hubs';
export { manifestApi } from './manifest';
export { ndrApi } from './field';
export * from './live-support';
export * from './delivery-partners';
export * from './finance';
export * from './format';
// Constants
export { NDR_REASONS, NDR_ACTIONS } from './field';
// Tenant Management & SaaS Subscription
export * from './tenant';
// Claims & Transit Damage Disputes
export * from './claims';
// Developer Ecosystem & Webhooks
export * from './developer';
// System Announcements
export * from './announcements';
// Staff Management & AI Staff Agent
export * from './staff';
//# sourceMappingURL=index.js.map