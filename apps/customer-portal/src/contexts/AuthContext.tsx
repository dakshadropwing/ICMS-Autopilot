'use client';
import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { authApi, type UserOut } from '@uniex/api-client';

// UserInfo is an alias kept for backward compatibility.
export type UserInfo = UserOut;

type AuthCtx = {
  user: UserOut | null;
  loading: boolean;
  isLoggedIn: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
};

const AuthContext = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserOut | null>(null);
  const [loading, setLoading] = useState(true);

  const loadUser = useCallback(async () => {
    // The API client reads from 'icms_token'; use the same key.
    const token = localStorage.getItem('icms_token');
    if (!token) { setLoading(false); return; }
    try {
      const u = await authApi.me();
      if (u.role === 'customer') {
        setUser(u);
      } else {
        // Logged in as non-customer — clear the session.
        localStorage.removeItem('icms_token');
      }
    } catch {
      localStorage.removeItem('icms_token');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadUser(); }, [loadUser]);

  const login = async (email: string, password: string) => {
    const res = await authApi.login({ email, password });
    localStorage.setItem('icms_token', res.access_token);
    // Fetch the full profile so we have role, phone, etc.
    const u = await authApi.me();
    if (u.role !== 'customer') {
      localStorage.removeItem('icms_token');
      throw new Error('Not a customer account');
    }
    setUser(u);
  };

  const logout = () => {
    localStorage.removeItem('icms_token');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, isLoggedIn: !!user, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be inside AuthProvider');
  return ctx;
};
