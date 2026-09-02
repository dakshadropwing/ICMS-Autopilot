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
};

export const usersApi = {
  me: () => request<UserOut>('/api/users/me'),

  updateMe: (data: ProfileUpdate) =>
    request<UserOut>('/api/users/me', {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
};
