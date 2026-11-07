/**
 * Authentication and user APIs
 */

import { request, clearSession } from './core';
import type {
  TokenResponse,
  RegisterPayload,
  LoginPayload,
  ProfileUpdate,
  UserOut,
  GoogleStatusResponse,
  GoogleVerifyPayload,
} from './types';

export interface AuthSessionItem {
  id: string;
  is_current: boolean;
  browser: string | null;
  operating_system: string | null;
  device_type: string | null;
  ip_address: string | null;
  created_at: string;
  last_seen_at: string;
  /** One entry is one device: how many sign-ins it has, and their session ids. */
  session_count?: number;
  session_ids?: string[];
}

export interface AuthSecurityEvent {
  id: number;
  event_type: string;
  outcome: 'success' | 'failed' | 'warning';
  ip_address: string | null;
  browser_detail: string | null;
  created_at: string;
}

export interface SecurityPreferences {
  session_timeout_minutes: number;
  session_timeout_is_default: boolean;
  suspicious_login_alerts: boolean;
  single_device_enforcement: boolean;
  strict_ip_check: boolean;
  allowed_timeouts: number[];
}

export const authApi = {
  register: (data: RegisterPayload) =>
    request<TokenResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  login: (data: LoginPayload) =>
    request<TokenResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  phoneOtpSend: (phone: string) =>
    request<{ message: string; expires_in_seconds: number; dev_otp?: string }>(
      '/api/auth/phone/otp/send',
      {
        method: 'POST',
        body: JSON.stringify({ phone }),
      }
    ),

  phoneOtpVerify: (phone: string, otp: string) =>
    request<TokenResponse>('/api/auth/phone/otp/verify', {
      method: 'POST',
      body: JSON.stringify({ phone, otp }),
    }),

  me: () => request<UserOut>('/api/auth/me'),

  /** Restore the signed-in user from the session cookie. Also delivers the session's CSRF token. */
  session: () => request<{ user: UserOut; csrf_token: string | null }>('/api/auth/session'),

  /** Revoke the session server-side and clear the auth cookies. */
  logout: async () => {
    try {
      await request<void>('/api/auth/logout', { method: 'POST' });
    } finally {
      clearSession();
    }
  },

  changePassword: (data: { current_password: string; new_password: string }) =>
    request<void>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  mfaSetup: () =>
    request<{ secret: string; otpauth_uri: string; issuer: string }>('/api/auth/mfa/setup', {
      method: 'POST',
    }),

  mfaEnable: (totp_code: string) =>
    request<{ backup_codes?: string[]; success?: boolean; message?: string }>('/api/auth/mfa/enable', {
      method: 'POST',
      body: JSON.stringify({ totp_code }),
    }),

  mfaDisable: (totp_code: string) =>
    request<void>('/api/auth/mfa/disable', {
      method: 'POST',
      body: JSON.stringify({ totp_code }),
    }),

  mfaCompleteLogin: (mfa_token: string, totp_code: string, backup_code?: string) =>
    request<TokenResponse>('/api/auth/mfa/complete-login', {
      method: 'POST',
      body: JSON.stringify({ mfa_token, totp_code, backup_code }),
    }),

  mfaBackupCodesStatus: () =>
    request<{ remaining: number }>('/api/auth/mfa/backup-codes/status'),

  listSessions: () =>
    request<{ sessions: AuthSessionItem[] }>('/api/auth/sessions'),

  revokeSession: (sessionId: string) =>
    request<void>(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' }),

  revokeOtherSessions: () =>
    request<{ ended: number }>('/api/auth/sessions/revoke-others', { method: 'POST' }),

  getSecurityEvents: () =>
    request<{ events: AuthSecurityEvent[] }>('/api/auth/security/events?limit=50'),

  getSecurityPreferences: () =>
    request<SecurityPreferences>('/api/auth/security/preferences'),

  saveSecurityPreferences: (body: Partial<Pick<SecurityPreferences,
    'session_timeout_minutes' | 'suspicious_login_alerts' | 'single_device_enforcement' | 'strict_ip_check'>>) =>
    request<SecurityPreferences>('/api/auth/security/preferences', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  mfaRegenerateBackupCodes: (totp_code: string) =>
    request<{ backup_codes: string[] }>('/api/auth/mfa/backup-codes/regenerate', {
      method: 'POST',
      body: JSON.stringify({ totp_code }),
    }),

  /** Second factor for staff email/password login — submit the 6-digit OTP sent to the user's inbox. */
  loginOtpComplete: (mfa_token: string, otp: string) =>
    request<TokenResponse>('/api/auth/login-otp/complete', {
      method: 'POST',
      body: JSON.stringify({ mfa_token, otp }),
    }),

  /** Resend the login email OTP. Requires the mfa_token returned by /auth/login. */
  loginOtpResend: (mfa_token: string) =>
    request<{ message: string; dev_otp?: string; mfa_token?: string }>('/api/auth/login-otp/resend', {
      method: 'POST',
      body: JSON.stringify({ mfa_token }),
    }),

  /** Passwordless customer sign-in: email a one-time code, finish with loginOtpComplete. */
  loginOtpRequest: (email: string) =>
    request<{ message: string; mfa_token: string; email: string; dev_otp?: string }>('/api/auth/login-otp/request', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  forgotPassword: (email: string) =>
    request<{ message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  resetPassword: (data: { email: string; token: string; new_password: string }) =>
    request<void>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  googleStatus: () => request<GoogleStatusResponse>('/api/auth/google/status'),

  googleVerify: (data: GoogleVerifyPayload) =>
    request<TokenResponse>('/api/auth/google/verify', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

export const usersApi = {
  me: () => request<UserOut>('/api/users/me'),

  updateMe: (data: ProfileUpdate) =>
    request<UserOut>('/api/users/me', {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
};
