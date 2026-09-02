/**
 * Payment processing APIs
 */

import { request } from './core';
import type {
  CreateOrderResponse,
  VerifyPaymentPayload,
} from './types';

export const paymentsApi = {
  createOrder: (shipment_id: number) =>
    request<CreateOrderResponse>('/api/payments/create-order', {
      method: 'POST',
      body: JSON.stringify({ shipment_id }),
    }),

  verify: (data: VerifyPaymentPayload) =>
    request<{
      message: string;
      booking_number: string;
      payment_status: string;
      payment_id: string;
    }>('/api/payments/verify', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};
