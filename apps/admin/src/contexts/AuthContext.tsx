'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authApi, TokenResponse, RegisterPayload, LoginPayload, UserOut } from '@/lib/api';

interface AuthState {
  user: UserOut | null;
  token: string | null;
  loading: boolean;
}

interface AuthContextValue extends AuthState {
  login: (data: LoginPayload) => Promise<void>;
  loginWithPhoneOtp: (phone: string, otp: string) => Promise<TokenResponse>;
  applyToken: (token: string, refreshToken?: string) => Promise<void>;
  register: (data: RegisterPayload) => Promise<void>;
  logout: () => void;
  /** Re-fetch the signed-in user, e.g. after they edit their own profile. */
  refreshUser: () => Promise<void>;
  isLoggedIn: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ user: null, token: null, loading: true });

  const applyToken = useCallback(async (token: string, refreshToken?: string) => {
    localStorage.setItem('icms_token', token);
    if (refreshToken) {
      localStorage.setItem('icms_refresh_token', refreshToken);
    }
    try {
      const user = await authApi.me();
      setState({ user, token, loading: false });
    } catch {
      localStorage.removeItem('icms_token');
      localStorage.removeItem('icms_refresh_token');
      setState({ user: null, token: null, loading: false });
    }
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem('icms_token');
    const savedRefresh = localStorage.getItem('icms_refresh_token') || undefined;
    if (saved) {
      applyToken(saved, savedRefresh);
    } else {
      setState(s => ({ ...s, loading: false }));
    }

    const onUnauthorized = () => {
      setState({ user: null, token: null, loading: false });
    };
    window.addEventListener('uniex:unauthorized', onUnauthorized);
    return () => window.removeEventListener('uniex:unauthorized', onUnauthorized);
  }, [applyToken]);

  const login = async (data: LoginPayload) => {
    const res: TokenResponse = await authApi.login(data);
    if (res.access_token) {
      await applyToken(res.access_token, res.refresh_token || undefined);
    } else if (res.mfa_required && res.mfa_token) {
      // Staff email-OTP 2FA: surface the challenge so the login page can show the OTP step.
      const err = Object.assign(new Error('mfa_required'), {
        mfa_required: true,
        mfa_token: res.mfa_token,
        mfa_method: (res as unknown as { mfa_method?: string }).mfa_method ?? 'email_otp',
        user_email: res.email,
        dev_otp: (res as unknown as { dev_otp?: string }).dev_otp,
      });
      throw err;
    }
  };

  const loginWithPhoneOtp = async (phone: string, otp: string) => {
    const res: TokenResponse = await authApi.phoneOtpVerify(phone, otp);
    if (res.access_token) {
      await applyToken(res.access_token, res.refresh_token || undefined);
    }
    return res;
  };

  const register = async (data: RegisterPayload) => {
    const res: TokenResponse = await authApi.register(data);
    if (res.access_token) {
      await applyToken(res.access_token, res.refresh_token || undefined);
    }
  };

  const refreshUser = useCallback(async () => {
    if (!localStorage.getItem('icms_token')) return;
    try {
      const user = await authApi.me();
      setState(s => ({ ...s, user }));
    } catch {
      // A failed refresh should not sign the user out mid-edit; the next
      // authenticated request will surface the real problem.
    }
  }, []);

  const logout = () => {
    localStorage.removeItem('icms_token');
    localStorage.removeItem('icms_refresh_token');
    setState({ user: null, token: null, loading: false });
  };

  return (
    <AuthContext.Provider value={{ ...state, login, loginWithPhoneOtp, applyToken, register, logout, refreshUser, isLoggedIn: !!state.user }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
