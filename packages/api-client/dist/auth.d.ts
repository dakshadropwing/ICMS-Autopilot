/**
 * Authentication and user APIs
 */
import type { TokenResponse, RegisterPayload, LoginPayload, ProfileUpdate, UserOut } from './types';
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
};
export declare const usersApi: {
    me: () => Promise<UserOut>;
    updateMe: (data: ProfileUpdate) => Promise<UserOut>;
};
//# sourceMappingURL=auth.d.ts.map