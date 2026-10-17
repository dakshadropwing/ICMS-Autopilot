/**
 * Auth types for UNiEx platform
 *
 * These are shared across all apps (super-admin, admin, customer-portal, delivery, mobile)
 */
export type UserRole = 'superadmin' | 'admin' | 'finance' | 'operations' | 'marketing' | 'crm' | 'hub_manager' | 'pickup_executive' | 'delivery_executive' | 'driver' | 'customer' | 'viewer';
export type AuthToken = {
    access_token: string;
    refresh_token?: string;
    token_type: string;
    expires_in: number;
};
export type User = {
    id: number;
    email: string;
    full_name?: string;
    role: UserRole;
    tenant_id: number;
    is_active: boolean;
    created_at: string;
    updated_at: string;
};
export type AuthSession = {
    user: User;
    token: AuthToken;
    expires_at: number;
};
export type AuthContext = {
    session: AuthSession | null;
    isLoading: boolean;
    isAuthenticated: boolean;
    login: (email: string, password: string) => Promise<void>;
    logout: () => Promise<void>;
    refresh: () => Promise<void>;
};
//# sourceMappingURL=types.d.ts.map