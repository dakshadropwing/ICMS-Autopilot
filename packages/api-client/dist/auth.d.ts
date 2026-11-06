/**
 * Authentication and user APIs
 */
import type { TokenResponse, RegisterPayload, LoginPayload, ProfileUpdate, UserOut, GoogleStatusResponse, GoogleVerifyPayload } from './types';
export interface AuthSessionItem {
    id: string;
    is_current: boolean;
    browser: string | null;
    operating_system: string | null;
    device_type: string | null;
    ip_address: string | null;
    created_at: string;
    last_seen_at: string;
    /** One entry is one device: how many sign-ins it has, and their session ids. */
    session_count?: number;
    session_ids?: string[];
}
export interface AuthSecurityEvent {
    id: number;
    event_type: string;
    outcome: 'success' | 'failed' | 'warning';
    ip_address: string | null;
    browser_detail: string | null;
    created_at: string;
}
export interface SecurityPreferences {
    session_timeout_minutes: number;
    session_timeout_is_default: boolean;
    suspicious_login_alerts: boolean;
    single_device_enforcement: boolean;
    strict_ip_check: boolean;
    allowed_timeouts: number[];
}
export declare const authApi: {
    register: (data: RegisterPayload) => Promise<TokenResponse>;
    login: (data: LoginPayload) => Promise<TokenResponse>;
    phoneOtpSend: (phone: string) => Promise<{
        message: string;
        expires_in_seconds: number;
        dev_otp?: string;
    }>;
    phoneOtpVerify: (phone: string, otp: string) => Promise<TokenResponse>;
    me: () => Promise<UserOut>;
    /** Restore the signed-in user from the session cookie. Also delivers the session's CSRF token. */
    session: () => Promise<{
        user: UserOut;
        csrf_token: string | null;
    }>;
    /** Revoke the session server-side and clear the auth cookies. */
    logout: () => Promise<void>;
    changePassword: (data: {
        current_password: string;
        new_password: string;
    }) => Promise<void>;
    mfaSetup: () => Promise<{
        secret: string;
        otpauth_uri: string;
        issuer: string;
    }>;
    mfaEnable: (totp_code: string) => Promise<{
        backup_codes?: string[];
        success?: boolean;
        message?: string;
    }>;
    mfaDisable: (totp_code: string) => Promise<void>;
    mfaCompleteLogin: (mfa_token: string, totp_code: string, backup_code?: string) => Promise<TokenResponse>;
    mfaBackupCodesStatus: () => Promise<{
        remaining: number;
    }>;
    listSessions: () => Promise<{
        sessions: AuthSessionItem[];
    }>;
    revokeSession: (sessionId: string) => Promise<void>;
    revokeOtherSessions: () => Promise<{
        ended: number;
    }>;
    getSecurityEvents: () => Promise<{
        events: AuthSecurityEvent[];
    }>;
    getSecurityPreferences: () => Promise<SecurityPreferences>;
    saveSecurityPreferences: (body: Partial<Pick<SecurityPreferences, "session_timeout_minutes" | "suspicious_login_alerts" | "single_device_enforcement" | "strict_ip_check">>) => Promise<SecurityPreferences>;
    mfaRegenerateBackupCodes: (totp_code: string) => Promise<{
        backup_codes: string[];
    }>;
    /** Second factor for staff email/password login — submit the 6-digit OTP sent to the user's inbox. */
    loginOtpComplete: (mfa_token: string, otp: string) => Promise<TokenResponse>;
    /** Resend the login email OTP. Requires the mfa_token returned by /auth/login. */
    loginOtpResend: (mfa_token: string) => Promise<{
        message: string;
        dev_otp?: string;
        mfa_token?: string;
    }>;
    /** Passwordless customer sign-in: email a one-time code, finish with loginOtpComplete. */
    loginOtpRequest: (email: string) => Promise<{
        message: string;
        mfa_token: string;
        email: string;
        dev_otp?: string;
    }>;
    forgotPassword: (email: string) => Promise<{
        message: string;
    }>;
    resetPassword: (data: {
        email: string;
        token: string;
        new_password: string;
    }) => Promise<void>;
    googleStatus: () => Promise<GoogleStatusResponse>;
    googleVerify: (data: GoogleVerifyPayload) => Promise<TokenResponse>;
};
export declare const usersApi: {
    me: () => Promise<UserOut>;
    updateMe: (data: ProfileUpdate) => Promise<UserOut>;
};
//# sourceMappingURL=auth.d.ts.map