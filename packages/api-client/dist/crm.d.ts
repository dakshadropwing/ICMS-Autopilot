/**
 * Customer Relationship Management APIs
 */
import type { CRMLead, CRMFollowUp, CRMTask, CRMActivity, CRMQuotation, QuotationBreakdown, CRMDashboardStats, Customer360Data, CRMCustomerRow, CustomerDashboardSummary, CustomerDuplicateCheckResult, CustomerCreateInput, CustomerUpdateInput, PipelineHealth, SalesCrmAnalyticsFilterParams, SalesCrmAnalyticsSummary, LeadDuplicateCheckResult, CrmStaffMember } from './types';
interface PipelineLead extends Pick<CRMLead, 'id' | 'full_name' | 'company_name' | 'phone' | 'email' | 'source' | 'city' | 'origin_country' | 'destination_country' | 'preferred_destination_countries' | 'preferred_service' | 'expected_monthly_shipments' | 'next_follow_up_at' | 'lead_score' | 'score_category' | 'priority' | 'assigned_user_id' | 'assigned_user_name' | 'created_at'> {
    estimated_monthly_value: number | null;
    updated_at: string | null;
}
interface PipelineStage {
    stage: string;
    count: number;
    total_value: number;
    leads: PipelineLead[];
}
export declare const crmApi: {
    getDashboard: () => Promise<CRMDashboardStats>;
    listStaff: () => Promise<CrmStaffMember[]>;
    listLeads: (params?: {
        query?: string;
        stage?: string;
        source?: string;
        assigned_id?: number;
        priority?: string;
    }) => Promise<CRMLead[]>;
    checkLeadDuplicates: (data: {
        phone?: string;
        email?: string;
        company_name?: string;
        exclude_lead_id?: number;
    }) => Promise<LeadDuplicateCheckResult>;
    createLead: (data: Partial<CRMLead> & {
        reject_duplicates?: boolean;
    }) => Promise<CRMLead>;
    importLeadsCsv: (file: File) => Promise<{
        imported: number;
        errors: Array<{
            row: number;
            error: string;
        }>;
        message: string;
    }>;
    getLead: (id: number) => Promise<CRMLead>;
    updateLead: (id: number, data: Partial<CRMLead>) => Promise<CRMLead>;
    deleteLead: (id: number) => Promise<{
        success: boolean;
        message: string;
    }>;
    updateLeadStage: (id: number, data: {
        pipeline_stage: string;
        notes?: string;
        lost_reason?: string;
    }) => Promise<CRMLead>;
    assignLead: (id: number, data: {
        assigned_user_id?: number | null;
        notes?: string;
    }) => Promise<CRMLead>;
    convertLead: (id: number, data: {
        create_new_customer?: boolean;
        reuse_existing_if_matched?: boolean;
        existing_customer_id?: number;
        customer_name?: string;
        customer_email?: string;
        customer_phone?: string;
        company_name?: string;
        business_type?: string;
        industry?: string;
        password?: string;
        notes?: string;
    }) => Promise<{
        success: boolean;
        message: string;
        customer_id: number;
    }>;
    getPipeline: () => Promise<Record<string, PipelineStage>>;
    getPipelineHealth: (stuckDays?: number) => Promise<PipelineHealth>;
    listFollowups: (status?: string) => Promise<CRMFollowUp[]>;
    createFollowup: (data: Partial<CRMFollowUp>) => Promise<CRMFollowUp>;
    updateFollowup: (id: number, data: Partial<CRMFollowUp>) => Promise<CRMFollowUp>;
    deleteFollowup: (id: number) => Promise<{
        success: boolean;
        message: string;
    }>;
    listTasks: (status?: string) => Promise<CRMTask[]>;
    createTask: (data: Partial<CRMTask>) => Promise<CRMTask>;
    updateTask: (id: number, data: Partial<CRMTask>) => Promise<CRMTask>;
    deleteTask: (id: number) => Promise<{
        success: boolean;
        message: string;
    }>;
    listActivities: (params?: {
        lead_id?: number;
        customer_id?: number;
    }) => Promise<CRMActivity[]>;
    createActivity: (data: Partial<CRMActivity>) => Promise<CRMActivity>;
    listQuotes: (leadId?: number) => Promise<CRMQuotation[]>;
    requestCustomerQuote: (data: {
        customer_name: string;
        customer_phone: string;
        customer_email?: string;
        origin_country?: string;
        origin_pincode?: string;
        destination_country: string;
        actual_weight: number;
        length?: number;
        width?: number;
        height?: number;
        category?: string;
        courier_name?: string;
        notes?: string;
    }) => Promise<CRMQuotation>;
    createQuote: (data: any) => Promise<CRMQuotation>;
    updateQuote: (id: number, data: any) => Promise<CRMQuotation>;
    deleteQuote: (id: number) => Promise<{
        success: boolean;
        message: string;
    }>;
    getQuoteBreakdown: (quoteId: number) => Promise<QuotationBreakdown>;
    verifyQuoteMargin: (quoteId: number, data?: {
        discount_amount?: number;
        handling_cost?: number;
        warehousing_cost?: number;
        packaging_cost?: number;
        labour_operational_cost?: number;
        additional_services_cost?: number;
        actual_vendor_cost?: number;
        action?: "verify" | "request_correction" | "reject";
        notes?: string;
    }) => Promise<QuotationBreakdown>;
    approveQuote: (quoteId: number, data: {
        decision: "approve" | "override" | "reject";
        override_reason?: string;
        notes?: string;
    }) => Promise<CRMQuotation>;
    reviseQuote: (quoteId: number, data?: any) => Promise<CRMQuotation>;
    getQuoteVersions: (quoteId: number) => Promise<CRMQuotation[]>;
    getQuotePdfUrl: (quoteId: number) => string;
    updateQuoteStatus: (quoteId: number, data: {
        status: string;
        discount_amount?: number;
        notes?: string;
    }) => Promise<CRMQuotation>;
    acceptQuote: (id: number, data: any) => Promise<{
        success: boolean;
        booking_number: string;
        shipment_id: number;
    }>;
    triggerAutoDrip: (thresholdHours?: number) => Promise<{
        success: boolean;
        scanned: number;
        followups_created: number;
        quotes_expired: number;
        followup_quote_numbers: string[];
        expired_quote_numbers: string[];
        message: string;
    }>;
    listCustomers: (params?: {
        query?: string;
        status?: string;
        city?: string;
        business_type?: string;
        industry?: string;
        account_manager_id?: number;
        has_active_quotes?: boolean;
        ongoing_business?: boolean;
        requires_followup?: boolean;
        limit?: number;
    }) => Promise<CRMCustomerRow[]>;
    getCustomersSummary: () => Promise<CustomerDashboardSummary>;
    checkCustomerDuplicates: (body: {
        email?: string;
        phone?: string;
        company_name?: string;
        full_name?: string;
    }) => Promise<CustomerDuplicateCheckResult>;
    createCustomer: (body: CustomerCreateInput) => Promise<CRMCustomerRow>;
    updateCustomer: (customerId: number, body: CustomerUpdateInput) => Promise<CRMCustomerRow>;
    assignCustomerManager: (customerId: number, accountManagerId: number | null) => Promise<CRMCustomerRow>;
    updateCustomerStatus: (customerId: number, customerStatus: "active" | "inactive" | "archived", reason?: string) => Promise<CRMCustomerRow>;
    getCustomersExportUrl: (params?: {
        query?: string;
        status?: string;
        city?: string;
    }) => string;
    getAnalyticsSummary: (period?: string, filters?: SalesCrmAnalyticsFilterParams) => Promise<SalesCrmAnalyticsSummary>;
    getCustomer360: (customerId: number) => Promise<Customer360Data>;
};
export {};
//# sourceMappingURL=crm.d.ts.map