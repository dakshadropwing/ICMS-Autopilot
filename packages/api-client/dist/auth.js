/**
 * Authentication and user APIs
 */
import { request, clearSession } from './core';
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
    /** Restore the signed-in user from the session cookie. Also delivers the session's CSRF token. */
    session: () => request('/api/auth/session'),
    /** Revoke the session server-side and clear the auth cookies. */
    logout: async () => {
        try {
            await request('/api/auth/logout', { method: 'POST' });
        }
        finally {
            clearSession();
        }
    },
    changePassword: (data) => request('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    mfaSetup: () => request('/api/auth/mfa/setup', {
        method: 'POST',
    }),
    mfaEnable: (totp_code) => request('/api/auth/mfa/enable', {
        method: 'POST',
        body: JSON.stringify({ totp_code }),
    }),
    mfaDisable: (totp_code) => request('/api/auth/mfa/disable', {
        method: 'POST',
        body: JSON.stringify({ totp_code }),
    }),
    mfaCompleteLogin: (mfa_token, totp_code, backup_code) => request('/api/auth/mfa/complete-login', {
        method: 'POST',
        body: JSON.stringify({ mfa_token, totp_code, backup_code }),
    }),
    mfaBackupCodesStatus: () => request('/api/auth/mfa/backup-codes/status'),
    listSessions: () => request('/api/auth/sessions'),
    revokeSession: (sessionId) => request(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' }),
    revokeOtherSessions: () => request('/api/auth/sessions/revoke-others', { method: 'POST' }),
    getSecurityEvents: () => request('/api/auth/security/events?limit=50'),
    getSecurityPreferences: () => request('/api/auth/security/preferences'),
    saveSecurityPreferences: (body) => request('/api/auth/security/preferences', {
        method: 'PUT',
        body: JSON.stringify(body),
    }),
    mfaRegenerateBackupCodes: (totp_code) => request('/api/auth/mfa/backup-codes/regenerate', {
        method: 'POST',
        body: JSON.stringify({ totp_code }),
    }),
    /** Second factor for staff email/password login — submit the 6-digit OTP sent to the user's inbox. */
    loginOtpComplete: (mfa_token, otp) => request('/api/auth/login-otp/complete', {
        method: 'POST',
        body: JSON.stringify({ mfa_token, otp }),
    }),
    /** Resend the login email OTP. Requires the mfa_token returned by /auth/login. */
    loginOtpResend: (mfa_token) => request('/api/auth/login-otp/resend', {
        method: 'POST',
        body: JSON.stringify({ mfa_token }),
    }),
    /** Passwordless customer sign-in: email a one-time code, finish with loginOtpComplete. */
    loginOtpRequest: (email) => request('/api/auth/login-otp/request', {
        method: 'POST',
        body: JSON.stringify({ email }),
    }),
    forgotPassword: (email) => request('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
    }),
    resetPassword: (data) => request('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify(data),
    }),
    googleStatus: () => request('/api/auth/google/status'),
    googleVerify: (data) => request('/api/auth/google/verify', {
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