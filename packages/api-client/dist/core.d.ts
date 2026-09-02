/**
 * Core API utilities: request configuration, URL resolution, token management
 */
export declare function getApiBaseUrl(): string;
export declare const BASE_URL: string;
export declare function isDevelopmentEnvironment(): boolean;
export declare function request<T>(path: string, options?: RequestInit): Promise<T>;
//# sourceMappingURL=core.d.ts.map