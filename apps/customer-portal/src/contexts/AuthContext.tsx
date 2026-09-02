'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import type { UserInfo } from '@uniex/api-client';

type AuthCtx = {
  user: UserInfo | null;
  loading: boolean;
  isLoggedIn: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
};

const AuthContext = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('cp_token');
    if (!token) { setLoading(false); return; }
    import('@uniex/api-client').then(({ authApi }) =>
      authApi.getCurrentUser()
        .then(u => { if (u.role === 'customer') setUser(u); })
        .catch(() => localStorage.removeItem('cp_token'))
        .finally(() => setLoading(false))
    );
  }, []);

  const login = async (email: string, password: string) => {
    const { authApi } = await import('@uniex/api-client');
    const res = await authApi.login({ email, password });
    if (res.user.role !== 'customer') throw new Error('Not a customer account');
    localStorage.setItem('cp_token', res.token);
    setUser(res.user);
  };

  const logout = () => {
    localStorage.removeItem('cp_token');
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
