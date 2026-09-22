/**
 * Customer wallet management APIs
 */
import type { WalletTransaction, WalletSummary, AdminWalletLookup } from './types';
export declare const walletApi: {
    getBalance: () => Promise<WalletSummary>;
    /** Admin/finance lookup of any user's wallet by id, email, or phone. */
    adminLookup: (q: string) => Promise<AdminWalletLookup>;
    getTransactions: (limit?: number) => Promise<WalletTransaction[]>;
    topup: (amount: number, payment_reference?: string) => Promise<WalletSummary>;
    payWithWallet: (shipment_id: number, amount: number) => Promise<{
        success: boolean;
        shipment_id: number;
        booking_number: string;
        wallet_debited: number;
        wallet_balance_after: number;
        payment_status: string;
    }>;
};
//# sourceMappingURL=wallet.d.ts.map