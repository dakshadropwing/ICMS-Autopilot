/**
 * Coupon and discount code APIs
 */

import { request } from './core';
import type {
  CouponValidateRequest,
  CouponValidateResponse,
  Coupon,
  CouponCreate,
  StudentOtpSendRequest,
  StudentOtpSendResponse,
  StudentOtpVerifyRequest,
  StudentOtpVerifyResponse,
} from './types';

export const couponsApi = {
  validate: (data: CouponValidateRequest) =>
    request<CouponValidateResponse>('/api/coupons/validate', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  sendStudentOtp: (data: StudentOtpSendRequest) =>
    request<StudentOtpSendResponse>('/api/coupons/student/send-otp', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  verifyStudentOtp: (data: StudentOtpVerifyRequest) =>
    request<StudentOtpVerifyResponse>('/api/coupons/student/verify-otp', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  adminList: () => request<Coupon[]>('/api/coupons/admin'),

  adminCreate: (data: CouponCreate) =>
    request<Coupon>('/api/coupons/admin', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  adminUpdate: (id: number, data: Partial<Omit<CouponCreate, 'max_discount_amount'>> & { max_discount_amount?: number | null; is_active?: boolean }) =>
    request<Coupon>(`/api/coupons/admin/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  adminDelete: (id: number) =>
    request<void>(`/api/coupons/admin/${id}`, { method: 'DELETE' }),
};
