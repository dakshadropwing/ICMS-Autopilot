/**
 * @uniex/api-client
 *
 * Comprehensive type-safe API client for UNiEx backend.
 *
 * This is the main export file. All API methods and types are re-exported here
 * for easy importing across all frontend applications.
 */

// Core API utilities and configuration
export {
  getApiBaseUrl,
  getSuperadminApiBaseUrl,
  BASE_URL,
  SUPERADMIN_BASE_URL,
  isDevelopmentEnvironment,
  request,
  onMaintenance,
  onTenantLocked,
  fetchMaintenanceStatus,
  setTenantId,
  getTenantId,
  setTenantSlug,
  getTenantSlug,
  initApiClient,
  setAppId,
  getAppId,
  setCsrfToken,
  getCsrfToken,
  clearSession,
  hasSession,
  installErrorReporting,
  reportClientError,
  sanitizeClientText,
  restoreSession,
  ensureCsrfToken,
  withCookieAuth,
  MaintenanceError,
  isMaintenanceError,
  MAINTENANCE_EVENT,
  MAINTENANCE_CLEARED_EVENT,
  FEATURE_DISABLED_EVENT,
} from './core';
export type { MaintenanceNotice, TenantLock, MaintenanceInfo, AppId, ClientErrorKind } from './core';

// API namespaces and methods
export { authApi, usersApi } from './auth';
export { settingsApi } from './settings';
export type {
  OrganizationSettings,
  OpsDefaultsSettings,
  IpAllowlistSettings,
  WebhookSettings,
  ProfilePrefsSettings,
  NotificationChannelsSettings,
  WebhookTestResult,
} from './settings';
export type { AuthSessionItem, AuthSecurityEvent, SecurityPreferences } from './auth';
export { pricingApi } from './pricing';
export {
  shipmentsApi,
  trackingApi,
  addressesApi,
  adminApi,
  operationsApi,
  fieldApi,
} from './shipments';
export { paymentsApi } from './payments';
export * from './payments';
export { documentsApi } from './documents';
export { kycApi, kycAdminApi } from './kyc';
export { businessKycApi } from './business-kyc';
export * from './business-kyc';
export type {
  KYCValidationResult,
  KycOverviewMetrics,
  KycSubmissionSummary,
  KycSubmissionDocument,
  KycSubmissionDetail,
  KycAgentQueryResponse,
} from './kyc';
export { supportApi, helpdeskAdminApi } from './support';
export type {
  HelpdeskOverviewMetrics,
  HelpdeskTicketItem,
  HelpdeskTicketReplyItem,
  HelpdeskAuditEntry,
  HelpdeskTicketDetail,
  HelpdeskSlaPolicy,
  HelpdeskAnalyticsData,
  HelpdeskSlaScanResult,
  HelpdeskAgentResponse,
} from './support';
export { couponsApi, promoAdminApi } from './coupons';
export type {
  PromoOverviewMetrics,
  PromoCampaignItem,
  PromoCampaignDetail,
  PromoAnalyticsData,
  PromoAgentResponse,
} from './coupons';
export { blogApi } from './blog';
export { announcementsApi } from './announcements';
export { pricingAdminApi } from './pricing-admin';
export * from './pricing-console';
export { crmApi } from './crm';
export type { BillingSellerProfile, BillingSellerProfileInput } from './superadmin';
export { superadminApi, systemAnnouncementsApi, marketingLeadsApi, notificationsApi, rbacApi, liveSupportApi, supportWsUrl, logsApi, logStreamWsUrl, usageApi, publicApi } from './superadmin';
export type { MarketingLead, MarketingLeadFilters, MarketingLeadStatus } from './superadmin';
export type { TenantUsageRow, PublicBranding } from './superadmin';
export type { RbacPermission, RbacRole, LoggableContainer } from './superadmin';
export { tenantLiveSupportApi, tenantSupportWsUrl } from './live-support';

// AI Agents & Command Center
export {
  aiAssistantApi,
  aiLeadApi,
  aiQuotationApi,
  aiPricingApi,
  aiSupportApi,
  aiOperationsApi,
  aiPickupApi,
  aiPaymentApi,
  aiAccountsApi,
  aiVendorApi,
  aiExceptionApi,
  aiMarketingApi,
  aiRetentionApi,
  aiBookingApi,
  aiConciergeApi,
  aiOpsConciergeApi,
  aiReportingApi,
} from './ai';
export { adminAiApi } from './admin-ai';
export {
  opsLogisticsApi,
  sendOpsLogisticsMessage,
  confirmOpsLogisticsAction,
  getOpsLogisticsOverview,
  getOpsLogisticsCapabilities,
  getOpsLogisticsHistory,
  getOpsLogisticsConversation,
} from './opsLogistics';
export type {
  OpsCustomerSummary,
  OpsPartyAddress,
  OpsCarrierQuoteOption,
  OpsCarrierQuote,
  BookingPreview,
  OpsExecutiveProfile,
  OpsOpenPickupJob,
  ExecutiveStatusPreview,
  DayEndReportPickupRow,
  DayEndClosureBlocker,
  DayEndHistoryEntry,
  DayEndSummaryMetrics,
  DayEndReport as OpsDayEndReport,
  ClosurePreview,
  OpsLogisticsPreview,
  OpsActionResult,
  AgentMessageResponse,
  ConfirmationResponse,
  OperationalOverview,
  OpsLogisticsMessageIn,
  OpsLogisticsConfirmIn,
  OpsLogisticsCapabilities,
  OpsLogisticsConversationItem,
  OpsLogisticsConversationDetail,
} from './opsLogistics';
export {
  hubAgentApi,
  sendHubAgentMessage,
  confirmHubAgentAction,
  getHubAgentOverview,
  getHubAgentCapabilities,
  getHubAgentContext,
} from './hubAgent';
export type {
  HubAgentIntentType,
  HubAgentStatusType,
  HubAgentMessageIn,
  HubAgentConfirmIn,
  HubAgentPreview,
  HubAgentActionResult,
  HubAgentMessageOut,
  HubAgentCapabilitiesOut,
  HubAgentOverviewHubItem,
  HubAgentOverviewOut,
  HubAgentContextOut,
} from './hubAgent';
export type {
  AdminAIPriorityLevel,
  AdminAIReportPeriod,
  AdminAIDataSourceError,
  AdminAIReportMetricItem,
  AdminAIDepartmentReportSection,
  AdminAIDailyReport,
  AdminAIOverviewKPIs,
  AdminAIPriorityExplanation,
  AdminAIPendingTask,
  AdminAIPendingWorkList,
  AdminAIProactiveInsight,
  AdminAIInsightsList,
  AdminAIWorkSessionProgress,
  AdminAIWorkTaskState,
  AdminAIWorkSession,
  AdminAIWorkSessionSummary,
  AdminAIActionRecord,
  AdminAITaskActionResponse,
  AdminAIChatResponse,
  AdminAIHistoryResponse,
  AdminAICapabilities,
} from './admin-ai';
export { aiConversationsAdminApi } from './ai-conversations-admin';
export type { AIConsoleAgentType } from './ai-conversations-admin';
export { exceptionsApi } from './exceptions';
export * from './exceptions';
export { marketingApi } from './marketing';
export * from './marketing';
export { retentionApi } from './retention';
export * from './retention';
export * from './finance';
export { bookingAssistantApi } from './booking-ai';
export type {
  AutocorrectionOut,
  RejectedFieldOut,
  BookingCountryItem,
  BookingCategoryItem,
  ValidationIssueOut,
  PackageDetailsData,
  SenderDetailsData,
  ReceiverDetailsData,
  CustomsComplianceData,
  CustomerCourierOptionOut,
  QuoteStateOut,
  OrderSummaryOut,
  CustomerBookingSessionOut,
  BookingSessionCreateIn,
  BookingSessionPatchIn,
  BookingSessionMessageIn,
  BookingSessionConfirmIn,
  BookingMessageTurnOut,
  BookingConfirmResponse,
} from './booking-ai';
export { carrierApi } from './carriers';
export { walletApi } from './wallet';
export { incentivesApi } from './incentives';
export { cashApi } from './cash';
export type { CashTransaction, CashSummary, CashHandoverPayload, ReconcilePayload } from './cash';
export { vendorBillsApi } from './vendor-bills';
export * from './vendor-bills';
export { adminInvoiceApi } from './admin-invoices';
export * from './admin-invoices';
export { hubsApi } from './hubs';
export { manifestApi } from './manifest';
export { ndrApi, type NdrQueueItem, type NdrResolvePayload } from './field';
export type { BulkImportItem, BulkImportError, BulkImportSummary } from './shipments';
export * from './live-support';
export * from './delivery-partners';
export * from './finance';
export * from './format';
export type {
  DeliveryPartner,
  PartnerZone,
  PartnerRateSlab,
  ImportResult,
  CourierBreakdown,
  DestinationLaneRow,
  LaneCountryRow,
  LaneRateRow,
  PartnerZoneRule,
  RateCardFieldMapping,
  RateCardTableSuggestion,
  RateCardImportPreview,
  RateCardImportCommitPayload,
} from './delivery-partners';
export type { AeroBillData } from './shipments';

// All type definitions
export type {
  // Auth
  TokenResponse,
  RegisterPayload,
  LoginPayload,
  ProfileUpdate,
  UserOut,
  // UserInfo is a stable alias for UserOut — kept for backward compatibility.
  UserOut as UserInfo,
  GoogleStatusResponse,
  GoogleVerifyPayload,
  StaffCreatePayload,
  StaffUpdatePayload,

  // Hubs
  HubOut,
  HubDetailOut,
  HubStatsOut,
  HubCreatePayload,
  HubUpdatePayload,
  HubStaffCreatePayload,
  HubBulkStaffPayload,
  HubShipmentAssignPayload,
  HubBulkShipmentAssignPayload,
  HubMergePayload,
  HubMergePreviewOut,
  HubMergeOut,
  HubMergeLogOut,
  HubInventoryListOut,
  HubInventoryItemOut,
  HubInventoryScanPayload,
  HubInventoryReconcileOut,
  HubBagRecordOut,
  HubInterHubHandoverOut,
  HubDispatchHallOut,
  HubDispatchLaneOut,
  HubDispatchFloorOut,
  HubStaffShiftOut,
  HubReportMetricsOut,
  HubNetworkReportsOut,
  HubStatusUpdatePayload,
  HubCapacityOut,
  HubOperationalSummaryOut,
  HubMergeValidationOut,
  HubInventoryScanEventOut,
  HubInventoryDetailOut,
  HubInventoryAgingReportOut,
  HubDispatchHallUpdatePayload,
  HubStaffAssignmentUpdatePayload,
  HubHandoverPayload,
  HubDispatchPayload,
  HubDispatchOut,

  // Pricing
  PricingRequest,
  CourierOption,
  PricingResponse,
  ZoneResolutionResult,
  ZonePreviewRow,

  // Shipments & Tracking
  ShipmentCreate,
  ReceiverAddressUpdate,
  SenderAddressUpdate,
  AddressLockUpdate,
  TrackingEvent,
  ShipmentOut,
  ShipmentAdminOut,
  ShipmentMeasurementIn,
  BoxDimensionIn,
  AdminShipment,
  SavedAddress,
  AddressOut,
  SavedAddressCreate,
  AddressCreate,
  StatusUpdate,
  TrackingEventCreate,
  AWBUpdate,
  AdminStats,
  ReportsOverview,
  DayEndReport,
  DayPickupItem,
  ManifestShipmentItem,
  ManifestShipmentsResponse,
  GenerateManifestPdfPayload,
  DispatchManifestPayload,
  DispatchManifestResponse,
  ManifestHistoryItem,
  ManifestHistoryResponse,
  ManifestItemDetail,
  ManifestDetailResponse,
  GenerateManifestResponse,

  // Payments
  CreateOrderResponse,
  VerifyPaymentPayload,

  // Documents
  // No additional types

  // KYC
  KYCDoc,
  KYCUpdateRequest,

  // Support
  SupportTicket,

  // Coupons
  CouponValidateRequest,
  CouponValidateResponse,
  Coupon,
  CouponCreate,

  // Blog
  BlogPost,
  BlogPostCreate,
  BlogPostUpdate,

  // Pricing Admin
  PricingConfig,

  // Field
  RunSheetLeg,
  RunSheetJob,
  RunSheet,
  FieldSummary,
  PodPayload,
  PodOut,
  NdrReason,
  NdrAction,
  NdrPayload,
  NdrOut,
  PickupOtpRequestOut,
  PickupOtpOut,
  CashOtpRequestOut,
  CashOtpPayload,
  CashTxnOut,
  CompletePickupOut,
  RetryNotificationOut,
  FieldStatusUpdate,
  HubInwardPayload,
  HubInwardOut,
  HubManagerOut,

  // CRM
  CRMLead,
  CRMFollowUp,
  CRMTask,
  CRMActivity,
  CRMQuotation,
  QuotationBreakdown,
  CRMDashboardStats,
  Customer360Data,
  CRMCustomerRow,
  CustomerDashboardSummary,
  CustomerDuplicateMatch,
  CustomerDuplicateCheckResult,
  CustomerCreateInput,
  CustomerUpdateInput,
  PipelineHealth,
  SalesCrmAnalyticsFilterParams,
  SalesCrmAnalyticsSummary,
  LeadDuplicateMatch,
  LeadDuplicateCheckResult,
  CrmStaffMember,

  // SuperAdmin
  TenantInfo,
  TenantProvisioningEvent,
  TenantProvisioningOut,
  SaaSPlan,
  PlatformFeatureItem,
  GlobalIntegrationItem,
  MasterDataItem,
  PlatformAuditLog,
  ExpiringTenantInfo,
  SuperAdminDashboardData,
  SystemHealthData,
  TenantUserOut,
  TenantUserInvite,
  TenantUserUpdate,
  TenantSubscription,
  AuditLogPage,
  KYCDocOut,
  SuperAdminSessionOut,
  OperatorOut,
  BillingSubscriptionRow,
  BillingSummaryOut,

  // Carriers
  CarrierCapabilities,
  CarrierRegistryItem,
  CarrierQuoteOption,
  CarrierEligibleOptionsResponse,
  CarrierAllocateResponse,
  CarrierCreateShipmentResponse,
  CarrierLabelResponse,
  CarrierTrackingSyncResponse,
  CarrierHealthResponse,
  CarrierTrackingTelemetry,
  CarrierShipmentTrackingStatus,
  AfterShipRegisterResponse,
  AfterShipCheckpointEvent,
  AfterShipTrackingResponse,

  // Wallet
  WalletTransaction,
  WalletSummary,
  AdminWalletLookup,

  // Incentives
  StaffIncentiveItem,
  StaffIncentiveSummary,

  // Tenant Integration Overrides
  TenantIntegrationOverride,
  IntegrationField,
  IntegrationTestResult,
  TenantFeatureNode,
  TenantFeatureMatrix,
  TenantWebhookConfig,
  WebhookDeliveryRow,
  TenantWebhookSendResult,
  DomainDnsInfo,
  DomainVerifyResult,
  DomainSslResult,
  TenantUsageHistory,
  BusinessKycOverviewRow,
  TenantBusinessKyc,
  BusinessKycDocRow,

  // Live Support
  LiveConversation,
  LiveConversationDetail,
  LiveMessage,

  // System Announcements & Tenant Takeout
  AnnouncementSeverity,
  SystemAnnouncement,
  AnnouncementCreate,
  AnnouncementPatch,
  TenantExportBundle,
  SessionRevocationResult,
  MaintenanceSchedule,
  MaintenanceIpBypass,
  AIAssistantChatRequest,
  AIAssistantChatResponse,
  AIAssistantToolResult,
  AIAssistantSource,
  LeadQualifyRequest,
  LeadQualifyResponse,
  QuotationRequestIn,
  QuotationRequestResponse,
  PricingAgentRequestIn,
  PricingAgentResponse,
  PricingOption,
  PricingStaffBreakdownRow,
  SupportRequestIn,
  SupportRequestResponse,
  OperationsRequestIn,
  OperationsRequestResponse,
  PickupAgentRequestIn,
  PickupAgentResponse,
  PaymentAgentRequestIn,
  PaymentAgentResponse,
  AccountsAgentRequestIn,
  AccountsAgentResponse,
  VendorAgentRequestIn,
  VendorAgentResponse,
  QAExceptionAgentRequestIn,
  QAExceptionAgentResponse,
  MarketingAgentRequestIn,
  MarketingAgentResponse,
  RetentionAgentRequestIn,
  RetentionAgentResponse,
  BookingAgentRequestIn,
  BookingAgentResponse,
  ConciergeMessageIn,
  ConciergeMessageResponse,
  ConciergeStatusResponse,
  OpsConciergeMessageIn,
  OpsConciergeMessageResponse,
  AIConversationHistoryMessage,
  AIConversationListItem,
  AIConversationDetail,
  AIConversationAssignmentEvent,
  DailyKPISnapshot,
  DailyBriefReport,
} from './types';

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

