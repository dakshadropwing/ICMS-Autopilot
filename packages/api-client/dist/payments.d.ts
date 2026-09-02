/**
 * Payment processing APIs
 */
import type { CreateOrderResponse, VerifyPaymentPayload } from './types';
export declare const paymentsApi: {
    createOrder: (shipment_id: number) => Promise<CreateOrderResponse>;
    verify: (data: VerifyPaymentPayload) => Promise<{
        message: string;
        booking_number: string;
        payment_status: string;
        payment_id: string;
    }>;
};
//# sourceMappingURL=payments.d.ts.map