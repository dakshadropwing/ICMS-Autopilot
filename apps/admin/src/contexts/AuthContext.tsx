'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authApi, TokenResponse, RegisterPayload, LoginPayload, UserOut } from '@/lib/api';
import { clearSession, restoreSession } from '@uniex/api-client';

interface AuthState {
  user: UserOut | null;
  loading: boolean;
}

interface AuthContextValue extends AuthState {
  login: (data: LoginPayload) => Promise<void>;
  loginWithPhoneOtp: (phone: string, otp: string) => Promise<TokenResponse>;
  /** Pick up the session the backend just established (httpOnly cookies) and load the signed-in user. */
  applySession: () => Promise<boolean>;
  register: (data: RegisterPayload) => Promise<void>;
  logout: () => void;
  /** Re-fetch the signed-in user, e.g. after they edit their own profile. */
  refreshUser: () => Promise<void>;
  isLoggedIn: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ user: null, loading: true });

  const applySession = useCallback(async () => {
    try {
      const { user } = await authApi.session();
      setState({ user, loading: false });
      return true;
    } catch {
      clearSession();
      setState({ user: null, loading: false });
      return false;
    }
  }, []);

  useEffect(() => {
    // Session restoration: the httpOnly cookies are the credential; there is nothing to read from storage.
    let cancelled = false;
    restoreSession<UserOut>().then((restored) => {
      if (!cancelled) setState({ user: restored ? restored.user : null, loading: false });
    });

    const onUnauthorized = () => {
      setState({ user: null, loading: false });
    };
    window.addEventListener('uniex:unauthorized', onUnauthorized);
    return () => {
      cancelled = true;
      window.removeEventListener('uniex:unauthorized', onUnauthorized);
    };
  }, []);

  const login = async (data: LoginPayload) => {
    const res: TokenResponse = await authApi.login(data);
    if (res.csrf_token) {
      await applySession();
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
    if (res.csrf_token) {
      await applySession();
    }
    return res;
  };

  const register = async (data: RegisterPayload) => {
    const res: TokenResponse = await authApi.register(data);
    if (res.csrf_token) {
      await applySession();
    }
  };

  const refreshUser = useCallback(async () => {
    try {
      const user = await authApi.me();
      setState(s => ({ ...s, user }));
    } catch {
      // A failed refresh should not sign the user out mid-edit; the next
      // authenticated request will surface the real problem.
    }
  }, []);

  const logout = () => {
    // Revokes the session server-side and clears the httpOnly cookies.
    authApi.logout().catch(() => { /* already signed out */ });
    setState({ user: null, loading: false });
  };

  return (
    <AuthContext.Provider value={{ ...state, login, loginWithPhoneOtp, applySession, register, logout, refreshUser, isLoggedIn: !!state.user }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
