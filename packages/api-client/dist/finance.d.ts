export interface InvoiceWidget {
    id: number;
    booking_number: string;
    invoice_number: string;
    customer_name: string;
    amount: number;
    status: string;
    created_at: string;
}
export interface PaymentWidget {
    id: number;
    transaction_ref: string;
    amount: number;
    customer_name: string | null;
    collected_at: string;
    is_reconciled: boolean;
}
export interface PartnerAlert {
    code: string;
    name: string;
    issue: string;
}
export interface FinanceDashboard {
    total_revenue: number;
    pending_receivables: number;
    gross_margin_percentage: number;
    carrier_cost_accrued: number;
    recent_invoices: InvoiceWidget[];
    recent_payments: PaymentWidget[];
    alerts: PartnerAlert[];
}
export declare const financeApi: {
    getDashboard: () => Promise<FinanceDashboard>;
};
//# sourceMappingURL=finance.d.ts.map