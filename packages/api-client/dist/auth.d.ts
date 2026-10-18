/**
 * Authentication and user APIs
 */
import type { TokenResponse, RegisterPayload, LoginPayload, ProfileUpdate, UserOut, GoogleStatusResponse, GoogleVerifyPayload } from './types';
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