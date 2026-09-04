/**
 * Authentication and user APIs
 */
import { request } from './core';
export const authApi = {
    register: (data) => request('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    login: (data) => request('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    phoneOtpSend: (phone) => request('/api/auth/phone/otp/send', {
        method: 'POST',
        body: JSON.stringify({ phone }),
    }),
    phoneOtpVerify: (phone, otp) => request('/api/auth/phone/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ phone, otp }),
    }),
    me: () => request('/api/auth/me'),
    changePassword: (data) => request('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
};
export const usersApi = {
    me: () => request('/api/users/me'),
    updateMe: (data) => request('/api/users/me', {
        method: 'PATCH',
        body: JSON.stringify(data),
    }),
};
//# sourceMappingURL=auth.js.map