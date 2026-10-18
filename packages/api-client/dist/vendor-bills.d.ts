export interface VendorBillPayment {
    id: number;
    vendor_bill_id: number;
    amount_paid: number;
    payment_method: string;
    transaction_reference?: string | null;
    payment_date: string;
    receipt_attachment_url?: string | null;
    notes?: string | null;
    recorded_by_user_id?: number | null;
    created_at: string;
}
export interface VendorBillPaymentCreate {
    amount_paid: number;
    payment_method: string;
    transaction_reference?: string | null;
    payment_date?: string;
    receipt_attachment_url?: string | null;
    notes?: string | null;
}
export interface VendorBillAwbItem {
    shipment_id?: number | null;
    awb_number: string;
    carrier_awb?: string | null;
    consignee_name?: string | null;
    destination?: string | null;
    weight?: number;
    amount?: number;
    service?: string | null;
}
export interface ReconciliationItem {
    awb_number: string;
    carrier_awb?: string | null;
    booking_number?: string | null;
    measured_weight: number;
    billed_weight: number;
    weight_delta: number;
    discrepancy_detected: boolean;
    measured_amount?: number | null;
    billed_amount?: number | null;
    rate_per_kg: number;
    excess_cost: number;
    reason?: string | null;
}
export interface VendorBillReconciliationRequest {
    tolerance_kg?: number;
    auto_flag_dispute?: boolean;
    rate_per_kg_default?: number;
    carrier_data?: Array<Record<string, any>> | null;
}
export interface VendorBillReconciliationResponse {
    bill_id: number;
    bill_number: string;
    vendor_code: string;
    total_items: number;
    matched_items: number;
    discrepancy_count: number;
    total_measured_weight: number;
    total_billed_weight: number;
    total_weight_delta: number;
    total_excess_cost: number;
    tolerance_kg: number;
    status: string;
    discrepancies: ReconciliationItem[];
    all_items: ReconciliationItem[];
}
export interface VendorBill {
    id: number;
    tenant_id: number;
    hub_id?: number | null;
    vendor_code: string;
    vendor_name: string;
    manifest_no?: string | null;
    bill_number: string;
    bill_date: string;
    due_date?: string | null;
    period_start?: string | null;
    period_end?: string | null;
    currency: string;
    subtotal: number;
    tax_amount: number;
    other_charges: number;
    total_amount: number;
    paid_amount: number;
    balance_amount: number;
    payment_status: 'unpaid' | 'partially_paid' | 'paid' | 'overdue' | 'disputed' | string;
    payment_method?: string | null;
    payment_reference?: string | null;
    paid_at?: string | null;
    attachment_url?: string | null;
    attachment_name?: string | null;
    notes?: string | null;
    awb_count: number;
    awb_list?: string | null;
    awbs?: VendorBillAwbItem[];
    created_by_user_id?: number | null;
    created_at: string;
    updated_at: string;
    payments: VendorBillPayment[];
}
export interface VendorBillCreate {
    hub_id?: number | null;
    vendor_code: string;
    vendor_name: string;
    manifest_no?: string | null;
    bill_number: string;
    bill_date?: string;
    due_date?: string | null;
    period_start?: string | null;
    period_end?: string | null;
    currency?: string;
    subtotal?: number;
    tax_amount?: number;
    other_charges?: number;
    total_amount: number;
    initial_paid_amount?: number;
    payment_method?: string | null;
    payment_reference?: string | null;
    attachment_url?: string | null;
    attachment_name?: string | null;
    notes?: string | null;
    awb_count?: number;
    awb_list?: string | null;
    awbs?: VendorBillAwbItem[];
}
export interface VendorBillUpdate {
    vendor_code?: string;
    vendor_name?: string;
    bill_number?: string;
    bill_date?: string;
    due_date?: string | null;
    period_start?: string | null;
    period_end?: string | null;
    currency?: string;
    subtotal?: number;
    tax_amount?: number;
    other_charges?: number;
    total_amount?: number;
    payment_status?: string;
    payment_method?: string | null;
    payment_reference?: string | null;
    attachment_url?: string | null;
    attachment_name?: string | null;
    notes?: string | null;
    awb_count?: number;
}
export interface VendorSummaryItem {
    vendor_code: string;
    vendor_name: string;
    total_bills: number;
    total_billed: number;
    total_paid: number;
    total_due: number;
}
export interface VendorBillSummary {
    total_bills: number;
    total_billed_amount: number;
    total_paid_amount: number;
    total_outstanding_due: number;
    total_overdue_amount: number;
    unpaid_count: number;
    partially_paid_count: number;
    paid_count: number;
    overdue_count: number;
    vendor_breakdown: VendorSummaryItem[];
}
export interface VendorBillListResponse {
    items: VendorBill[];
    total: number;
    page: number;
    page_size: number;
    pages: number;
}
export interface VendorBillListParams {
    vendor_code?: string;
    payment_status?: string;
    search?: string;
    date_from?: string;
    date_to?: string;
    page?: number;
    page_size?: number;
}
export declare const vendorBillsApi: {
    /**
     * List vendor bills with filters & pagination
     */
    list: (params?: VendorBillListParams) => Promise<VendorBillListResponse>;
    /**
     * Get high-level summary KPIs and vendor breakdown
     */
    getSummary: () => Promise<VendorBillSummary>;
    /**
     * Get a single bill with full payment ledger
     */
    get: (id: number) => Promise<VendorBill>;
    /**
     * Record a new vendor bill / dealer invoice
     */
    create: (data: VendorBillCreate) => Promise<VendorBill>;
    /**
     * Update bill details
     */
    update: (id: number, data: VendorBillUpdate) => Promise<VendorBill>;
    /**
     * Record a payment installment against a bill
     */
    recordPayment: (id: number, data: VendorBillPaymentCreate) => Promise<VendorBill>;
    /**
     * Delete a bill record
     */
    delete: (id: number) => Promise<void>;
    /**
     * Upload an invoice PDF or payment receipt
     */
    uploadDocument: (file: File) => Promise<{
        file_url: string;
        file_name: string;
        size_bytes: number;
        mime_type: string;
    }>;
    /**
     * Sync vendor bill directly from carrier integration
     */
    syncFromCarrier: (carrier_code: string, days?: number) => Promise<VendorBill>;
    /**
     * Generate vendor bill directly from a linehaul dispatch manifest
     */
    generateFromManifest: (payload: {
        manifest_id?: number;
        manifest_no?: string;
    }) => Promise<VendorBill>;
    /**
     * Get constituent AWBs for a vendor bill
     */
    getBillAwbs: (billId: number) => Promise<VendorBillAwbItem[]>;
    /**
     * Audit and reconcile vendor billed weights against warehouse scale weights
     */
    reconcile: (billId: number, payload: VendorBillReconciliationRequest) => Promise<VendorBillReconciliationResponse>;
    /**
     * Upload carrier CSV file and directly run weight/cost reconciliation
     */
    reconcileCsv: (billId: number, file: File, tolerance_kg?: number, auto_flag_dispute?: boolean, rate_per_kg_default?: number) => Promise<VendorBillReconciliationResponse>;
    /**
     * Upload carrier invoice CSV and generate a persistent Vendor Bill
     */
    uploadCarrierCsv: (file: File, vendor_code: string, vendor_name?: string, bill_number?: string) => Promise<VendorBill>;
};
//# sourceMappingURL=vendor-bills.d.ts.map