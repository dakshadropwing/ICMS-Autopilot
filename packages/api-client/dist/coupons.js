/**
 * Coupon and discount code APIs
 */
import { request } from './core';
export const couponsApi = {
    validate: (data) => request('/api/coupons/validate', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    sendStudentOtp: (data) => request('/api/coupons/student/send-otp', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    verifyStudentOtp: (data) => request('/api/coupons/student/verify-otp', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    adminList: () => request('/api/coupons/admin'),
    adminCreate: (data) => request('/api/coupons/admin', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    adminUpdate: (id, data) => request(`/api/coupons/admin/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
    adminDelete: (id) => request(`/api/coupons/admin/${id}`, { method: 'DELETE' }),
};
//# sourceMappingURL=coupons.js.map