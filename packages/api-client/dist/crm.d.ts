/**
 * Customer Relationship Management APIs
 */
import type { CRMLead, CRMFollowUp, CRMTask, CRMActivity, CRMQuotation, QuotationBreakdown, CRMDashboardStats, Customer360Data } from './types';
interface PipelineLead extends Pick<CRMLead, 'id' | 'full_name' | 'company_name' | 'phone' | 'lead_score' | 'score_category' | 'priority' | 'assigned_user_name'> {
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
    listLeads: (params?: {
        query?: string;
        stage?: string;
        source?: string;
        assigned_id?: number;
    }) => Promise<CRMLead[]>;
    createLead: (data: Partial<CRMLead>) => Promise<CRMLead>;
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
    convertLead: (id: number, data: {
        create_new_customer?: boolean;
        existing_customer_id?: number;
        customer_name?: string;
        customer_email?: string;
        customer_phone?: string;
        password?: string;
    }) => Promise<{
        success: boolean;
        message: string;
        customer_id: number;
    }>;
    getPipeline: () => Promise<Record<string, PipelineStage>>;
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
    getCustomer360: (customerId: number) => Promise<Customer360Data>;
};
export {};
//# sourceMappingURL=crm.d.ts.map