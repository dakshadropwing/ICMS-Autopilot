/**
 * Customer/Staff wallet lookup, filtered ledger, and budget management APIs
 */
import type { WalletTransaction, WalletSummary, AdminWalletLookup } from './types';
export declare const walletApi: {
    getBalance: () => Promise<WalletSummary>;
    /** Admin/finance lookup by wallet ID (W-x), employee badge (E-10x), user ID, email, or phone. */
    adminLookup: (q: string, filters?: Record<string, unknown>) => Promise<AdminWalletLookup>;
    listWallets: (q?: string, wallet_type?: string) => Promise<any[]>;
    exportTransactionsCsv: (userId: number, filters?: Record<string, unknown>) => Promise<string>;
    getTransactions: (limit?: number) => Promise<WalletTransaction[]>;
    createTopupOrder: (amount: number) => Promise<{
        order_id: string;
        amount: number;
        currency: string;
        key_id: string;
        mock?: boolean;
    }>;
    verifyTopup: (payload: {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
        amount?: number;
    }) => Promise<WalletSummary>;
    payWithWallet: (shipment_id: number, amount: number, idempotencyKey?: string) => Promise<{
        success: boolean;
        shipment_id: number;
        booking_number: string;
        wallet_debited: number;
        wallet_balance_after: number;
        payment_status: string;
    }>;
    listBudgets: (params?: {
        fiscal_period?: string;
        category?: string;
    }) => Promise<any[]>;
    upsertBudget: (payload: Record<string, unknown>) => Promise<any>;
    recordBudgetSpend: (budgetId: number, payload: {
        amount: number;
        reference?: string;
        notes?: string;
    }) => Promise<any>;
    listBudgetRequests: () => Promise<any[]>;
    requestBudgetChange: (payload: {
        budget_id: number;
        request_type: "increase" | "transfer";
        amount: number;
        reason: string;
        target_budget_id?: number | null;
    }) => Promise<any>;
    decideBudgetRequest: (requestId: number, action: "approve" | "reject", review_notes?: string) => Promise<any>;
    scanBudgetControls: () => Promise<{
        alerts_created: number;
        scanned_at: string;
    }>;
    listBudgetAlerts: (includeResolved?: boolean) => Promise<any[]>;
    resolveBudgetAlert: (alertId: number) => Promise<{
        id: number;
        is_resolved: boolean;
    }>;
    getAuditTrail: (limit?: number) => Promise<any[]>;
};
//# sourceMappingURL=wallet.d.ts.map