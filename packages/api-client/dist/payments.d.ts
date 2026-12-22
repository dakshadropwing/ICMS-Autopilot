/**
 * Payment processing & Finance Payments Ledger APIs
 */
import type { CreateOrderResponse, VerifyPaymentPayload } from './types';
export interface PaymentLedgerItem {
    id: number;
    payment_id_code: string;
    source_type: 'payment' | 'shipment_receivable' | 'vendor_payment' | string;
    shipment_id: number | null;
    vendor_bill_id: number | null;
    vendor_code?: string | null;
    customer_id: number | null;
    invoice_number: string | null;
    booking_number: string;
    counterparty_name: string;
    direction: 'incoming' | 'outgoing' | string;
    amount: number;
    paid_amount: number;
    outstanding_amount: number;
    currency: string;
    payment_method: string;
    transaction_reference: string | null;
    payment_date: string | null;
    due_date: string | null;
    is_overdue: boolean;
    status: string;
    recorded_by_name: string;
    reconciliation_status: string;
    is_reconciled: boolean;
    evidence_note: string | null;
    attachment_url: string | null;
    failure_reason: string | null;
    notes: string | null;
    created_at: string | null;
    can_mutate: boolean;
}
export interface PaymentLedgerSummary {
    total_payments: number;
    paid_count: number;
    unpaid_count: number;
    partially_paid_count: number;
    pending_count: number;
    failed_count: number;
    overdue_count: number;
    total_collected_inr: number;
    total_outstanding_inr: number;
    total_outgoing_paid_inr: number;
}
export interface PaymentLedgerFilters {
    q?: string;
    direction?: 'all' | 'incoming' | 'outgoing' | string;
    status?: string;
    method?: string;
    customer_id?: number;
    vendor_code?: string;
    from_date?: string;
    to_date?: string;
    sort_by?: string;
    sort_dir?: 'asc' | 'desc';
    page?: number;
    page_size?: number;
}
export interface PaymentLedgerResponse {
    summary: PaymentLedgerSummary;
    items: PaymentLedgerItem[];
    total: number;
    page: number;
    page_size: number;
    total_pages: number;
}
export interface RecordPaymentPayload {
    direction: 'incoming' | 'outgoing';
    amount: number;
    paid_amount?: number;
    shipment_id?: number | null;
    invoice_id?: number | null;
    vendor_bill_id?: number | null;
    customer_id?: number | null;
    counterparty_name?: string;
    invoice_number?: string;
    booking_number?: string;
    payment_method: string;
    transaction_reference?: string;
    due_date?: string;
    evidence_note?: string;
    attachment_url?: string;
    failure_reason?: string;
    status: string;
    notes?: string;
}
export interface UpdatePaymentPayload {
    add_paid_amount?: number;
    status?: string;
    payment_method?: string;
    transaction_reference?: string;
    due_date?: string;
    evidence_note?: string;
    attachment_url?: string;
    failure_reason?: string;
    notes?: string;
}
export interface PaymentHistoryEntry {
    timestamp: string | null;
    action: string;
    actor: string;
    details: string | null;
}
export interface ReconcilePaymentResponse {
    id: number;
    payment_reference: string;
    is_reconciled: boolean;
    reconciliation_status: string;
    issues: string[];
}
export declare const paymentsApi: {
    createOrder: (shipment_id: number) => Promise<CreateOrderResponse>;
    verify: (data: VerifyPaymentPayload) => Promise<{
        message: string;
        booking_number: string;
        payment_status: string;
        payment_id: string;
    }>;
    getLedger: (params?: PaymentLedgerFilters) => Promise<PaymentLedgerResponse>;
    exportLedgerCsv: (params?: PaymentLedgerFilters) => Promise<Blob>;
    recordPayment: (payload: RecordPaymentPayload, idempotencyKey?: string) => Promise<{
        id: number;
        payment_reference?: string;
        status: string;
        amount?: number;
        paid_amount?: number;
        outstanding_amount?: number;
    }>;
    updatePayment: (paymentId: number, payload: UpdatePaymentPayload) => Promise<{
        id: number;
        payment_reference: string;
        status: string;
        amount: number;
        paid_amount: number;
        outstanding_amount: number;
    }>;
    getHistory: (paymentId: number) => Promise<{
        items: PaymentHistoryEntry[];
    }>;
    reconcilePayment: (paymentId: number, expected_reference?: string) => Promise<ReconcilePaymentResponse>;
    markShipmentPaid: (shipmentId: number, payload: {
        payment_mode: string;
        payment_reference?: string;
        notes?: string;
    }) => Promise<{
        message: string;
        shipment_id: number;
    }>;
};
//# sourceMappingURL=payments.d.ts.map