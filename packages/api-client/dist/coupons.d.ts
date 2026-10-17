/**
 * Coupon and discount code APIs
 */
import type { CouponValidateRequest, CouponValidateResponse, Coupon, CouponCreate, StudentOtpSendRequest, StudentOtpSendResponse, StudentOtpVerifyRequest, StudentOtpVerifyResponse } from './types';
export declare const couponsApi: {
    validate: (data: CouponValidateRequest) => Promise<CouponValidateResponse>;
    sendStudentOtp: (data: StudentOtpSendRequest) => Promise<StudentOtpSendResponse>;
    verifyStudentOtp: (data: StudentOtpVerifyRequest) => Promise<StudentOtpVerifyResponse>;
    adminList: () => Promise<Coupon[]>;
    adminCreate: (data: CouponCreate) => Promise<Coupon>;
    adminUpdate: (id: number, data: Partial<CouponCreate>) => Promise<Coupon>;
    adminDelete: (id: number) => Promise<void>;
};
//# sourceMappingURL=coupons.d.ts.map