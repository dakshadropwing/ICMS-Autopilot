'use client';

import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { authApi, type UserOut } from '@uniex/api-client';

// UserInfo is an alias kept for any code that referenced it before this fix.
export type UserInfo = UserOut;

interface AuthContextValue {
  user: UserOut | null;
  isLoggedIn: boolean;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserOut | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      // The API client reads from localStorage key 'icms_token'.
      const token = localStorage.getItem('icms_token');
      if (!token) {
        setLoading(false);
        return;
      }
      const userData = await authApi.me();
      setUser(userData);
    } catch {
      localStorage.removeItem('icms_token');
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (email: string, password: string) => {
    const response = await authApi.login({ email, password });
    // Store under 'icms_token' so that all @uniex/api-client calls include the token.
    localStorage.setItem('icms_token', response.access_token);
    // Fetch the full user profile (TokenResponse only contains basic fields).
    const userData = await authApi.me();
    setUser(userData);
  };

  const logout = () => {
    localStorage.removeItem('icms_token');
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoggedIn: !!user,
        loading,
        login,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
