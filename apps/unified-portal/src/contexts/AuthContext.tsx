'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authApi, TokenResponse, RegisterPayload, LoginPayload, UserOut } from '@/lib/api';

interface AuthState {
  user: UserOut | null;
  token: string | null;
  loading: boolean;
}

interface AuthContextValue extends AuthState {
  login: (data: LoginPayload) => Promise<TokenResponse>;
  loginWithPhoneOtp: (phone: string, otp: string) => Promise<TokenResponse>;
  completeEmailOtp: (mfaToken: string, otp: string) => Promise<TokenResponse>;
  resendEmailOtp: (mfaToken: string) => Promise<{ message: string; dev_otp?: string; mfa_token?: string }>;
  requestEmailOtp: (email: string) => Promise<{ message: string; mfa_token: string; email: string; dev_otp?: string }>;
  applyToken: (token: string, refreshToken?: string) => Promise<void>;
  register: (data: RegisterPayload) => Promise<TokenResponse>;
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

  const login = async (data: LoginPayload): Promise<TokenResponse> => {
    const res: TokenResponse = await authApi.login(data);
    if (res.access_token) {
      await applyToken(res.access_token, res.refresh_token || undefined);
    }
    return res;
  };

  const loginWithPhoneOtp = async (phone: string, otp: string): Promise<TokenResponse> => {
    const res: TokenResponse = await authApi.phoneOtpVerify(phone, otp);
    if (res.access_token) {
      await applyToken(res.access_token, res.refresh_token || undefined);
    }
    return res;
  };

  const completeEmailOtp = async (mfaToken: string, otp: string): Promise<TokenResponse> => {
    const res: TokenResponse = await authApi.loginOtpComplete(mfaToken, otp);
    if (res.access_token) {
      await applyToken(res.access_token, res.refresh_token || undefined);
    }
    return res;
  };

  const resendEmailOtp = async (mfaToken: string): Promise<{ message: string; dev_otp?: string; mfa_token?: string }> => {
    return await authApi.loginOtpResend(mfaToken);
  };

  const requestEmailOtp = (email: string) => authApi.loginOtpRequest(email);

  const register = async (data: RegisterPayload): Promise<TokenResponse> => {
    const res: TokenResponse = await authApi.register(data);
    if (res.access_token) {
      await applyToken(res.access_token, res.refresh_token || undefined);
    }
    return res;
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
    <AuthContext.Provider
      value={{
        ...state,
        login,
        loginWithPhoneOtp,
        completeEmailOtp,
        resendEmailOtp,
        requestEmailOtp,
        applyToken,
        register,
        logout,
        refreshUser,
        isLoggedIn: !!state.user,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
