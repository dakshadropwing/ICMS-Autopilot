/**
 * Coupon and discount code APIs
 */

import { request } from './core';
import type {
  CouponValidateRequest,
  CouponValidateResponse,
  Coupon,
  CouponCreate,
} from './types';

export const couponsApi = {
  validate: (data: CouponValidateRequest) =>
    request<CouponValidateResponse>('/api/coupons/validate', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  adminList: () => request<Coupon[]>('/api/coupons/admin'),

  adminCreate: (data: CouponCreate) =>
    request<Coupon>('/api/coupons/admin', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  adminUpdate: (id: number, data: Partial<CouponCreate>) =>
    request<Coupon>(`/api/coupons/admin/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  adminDelete: (id: number) =>
    request<void>(`/api/coupons/admin/${id}`, { method: 'DELETE' }),
};
