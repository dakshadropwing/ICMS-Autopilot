/**
 * Authentication and user APIs
 */

import { request } from './core';
import type {
  TokenResponse,
  RegisterPayload,
  LoginPayload,
  ProfileUpdate,
  UserOut,
  GoogleStatusResponse,
  GoogleVerifyPayload,
} from './types';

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
    request<{ message: string; dev_otp?: string }>('/api/auth/login-otp/resend', {
      method: 'POST',
      body: JSON.stringify({ mfa_token }),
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
