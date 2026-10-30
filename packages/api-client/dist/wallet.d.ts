/**
 * Customer wallet management APIs
 */
import type { WalletTransaction, WalletSummary, AdminWalletLookup } from './types';
export declare const walletApi: {
    getBalance: () => Promise<WalletSummary>;
    /** Admin/finance lookup of any user's wallet by id, email, or phone. */
    adminLookup: (q: string) => Promise<AdminWalletLookup>;
    getTransactions: (limit?: number) => Promise<WalletTransaction[]>;
    /**
     * Razorpay wallet top-up flow — create the order, drive Razorpay Checkout
     * client-side with the returned order_id/key_id, then verifyTopup().
     * `amount` is rupees in the request; the response's `amount` is paise
     * (as Razorpay expects it), matching create_wallet_topup_order().
     */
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
    /**
     * Pay (all or part of) a shipment from the wallet. Pass an `idempotencyKey`
     * so a retried request replays the first result instead of debiting twice.
     */
    payWithWallet: (shipment_id: number, amount: number, idempotencyKey?: string) => Promise<{
        success: boolean;
        shipment_id: number;
        booking_number: string;
        wallet_debited: number;
        wallet_balance_after: number;
        payment_status: string;
    }>;
};
//# sourceMappingURL=wallet.d.ts.map