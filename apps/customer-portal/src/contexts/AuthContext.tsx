'use client';
<<<<<<< HEAD

/**
 * Session state for the customer portal.
 *
 * The token key is `icms_token` because that is the key the shared
 * @uniex/api-client reads in core.ts when it attaches the Authorization
 * header. Storing it anywhere else means every authenticated request goes
 * out unauthenticated.
 */

import { createContext, useContext, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { UserOut } from '@uniex/api-client';

const TOKEN_KEY = 'icms_token';
=======
import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { authApi, type UserOut } from '@uniex/api-client';

// UserInfo is an alias kept for backward compatibility.
export type UserInfo = UserOut;
>>>>>>> 6e84040dc81677f883837c5bd3e3dc645d6dfa68

type AuthCtx = {
  user: UserOut | null;
  loading: boolean;
  isLoggedIn: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  /** Re-reads the signed-in user, e.g. after a profile edit. */
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserOut | null>(null);
  const [loading, setLoading] = useState(true);

<<<<<<< HEAD
  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    import('@uniex/api-client')
      .then(({ authApi }) => authApi.me())
      .then((me) => {
        if (cancelled) return;
        if (me.role === 'customer') {
          setUser(me);
        } else {
          // A non-customer token is valid but not usable here.
          localStorage.removeItem(TOKEN_KEY);
        }
      })
      .catch(() => {
        if (!cancelled) localStorage.removeItem(TOKEN_KEY);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
=======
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
>>>>>>> 6e84040dc81677f883837c5bd3e3dc645d6dfa68
  }, []);

  useEffect(() => { loadUser(); }, [loadUser]);

  const login = async (email: string, password: string) => {
    const res = await authApi.login({ email, password });
<<<<<<< HEAD

    if (res.role !== 'customer') {
      throw new Error('This is not a customer account.');
    }

    localStorage.setItem(TOKEN_KEY, res.access_token);

    // The login response carries enough to render immediately; refresh from
    // /me so the rest of the profile (phone, verification) is populated too.
    setUser({
      id: res.user_id,
      email: res.email,
      full_name: res.full_name,
      phone: null,
      role: res.role,
      is_active: true,
      is_verified: false,
      created_at: new Date().toISOString(),
    });

    try {
      setUser(await authApi.me());
    } catch {
      // The session is valid either way; the fuller profile can wait.
    }
  };

  const logout = () => {
    localStorage.removeItem(TOKEN_KEY);
=======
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
>>>>>>> 6e84040dc81677f883837c5bd3e3dc645d6dfa68
    setUser(null);
  };

  const refresh = async () => {
    const { authApi } = await import('@uniex/api-client');
    setUser(await authApi.me());
  };

  return (
    <AuthContext.Provider value={{ user, loading, isLoggedIn: !!user, login, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
};

/**
 * Redirects to /login once the session has resolved and there is no user.
 * Returns whether the page is clear to render its content.
 */
export function useRequireAuth(): { ready: boolean; user: UserOut | null } {
  const { user, loading, isLoggedIn } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !isLoggedIn) router.replace('/login');
  }, [loading, isLoggedIn, router]);

  return { ready: !loading && isLoggedIn, user };
}
