"use strict";
/**
 * Tenant configuration utilities
 *
 * Implements actual tenant API calls and resolution.
 */
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __generator = (this && this.__generator) || function (thisArg, body) {
    var _ = { label: 0, sent: function() { if (t[0] & 1) throw t[1]; return t[1]; }, trys: [], ops: [] }, f, y, t, g = Object.create((typeof Iterator === "function" ? Iterator : Object).prototype);
    return g.next = verb(0), g["throw"] = verb(1), g["return"] = verb(2), typeof Symbol === "function" && (g[Symbol.iterator] = function() { return this; }), g;
    function verb(n) { return function (v) { return step([n, v]); }; }
    function step(op) {
        if (f) throw new TypeError("Generator is already executing.");
        while (g && (g = 0, op[0] && (_ = 0)), _) try {
            if (f = 1, y && (t = op[0] & 2 ? y["return"] : op[0] ? y["throw"] || ((t = y["return"]) && t.call(y), 0) : y.next) && !(t = t.call(y, op[1])).done) return t;
            if (y = 0, t) op = [op[0] & 2, t.value];
            switch (op[0]) {
                case 0: case 1: t = op; break;
                case 4: _.label++; return { value: op[1], done: false };
                case 5: _.label++; y = op[1]; op = [0]; continue;
                case 7: op = _.ops.pop(); _.trys.pop(); continue;
                default:
                    if (!(t = _.trys, t = t.length > 0 && t[t.length - 1]) && (op[0] === 6 || op[0] === 2)) { _ = 0; continue; }
                    if (op[0] === 3 && (!t || (op[1] > t[0] && op[1] < t[3]))) { _.label = op[1]; break; }
                    if (op[0] === 6 && _.label < t[1]) { _.label = t[1]; t = op; break; }
                    if (t && _.label < t[2]) { _.label = t[2]; _.ops.push(op); break; }
                    if (t[2]) _.ops.pop();
                    _.trys.pop(); continue;
            }
            op = body.call(thisArg, _);
        } catch (e) { op = [6, e]; y = 0; } finally { f = t = 0; }
        if (op[0] & 5) throw op[1]; return { value: op[0] ? op[1] : void 0, done: true };
    }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getTenantConfig = getTenantConfig;
exports.resolveTenant = resolveTenant;
exports.cacheTenantConfig = cacheTenantConfig;
exports.getCachedTenantConfig = getCachedTenantConfig;
// Use env var for API URL, defaulting to standard dev port
var API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
function getTenantConfig() {
    return __awaiter(this, void 0, void 0, function () {
        var host, response, data, error_1;
        var _a;
        return __generator(this, function (_b) {
            switch (_b.label) {
                case 0:
                    _b.trys.push([0, 3, , 4]);
                    host = (_a = resolveTenant()) === null || _a === void 0 ? void 0 : _a.domain;
                    if (!host)
                        return [2 /*return*/, null];
                    return [4 /*yield*/, fetch("".concat(API_BASE_URL, "/api/tenant/public/config"), {
                            method: 'GET',
                            headers: {
                                'Accept': 'application/json',
                                // In browser, host header is set automatically, but origin might be used by backend
                            },
                        })];
                case 1:
                    response = _b.sent();
                    if (!response.ok) {
                        console.warn('Failed to fetch tenant config:', response.statusText);
                        return [2 /*return*/, null];
                    }
                    return [4 /*yield*/, response.json()];
                case 2:
                    data = _b.sent();
                    return [2 /*return*/, {
                            id: data.tenant_id,
                            name: data.company_name,
                            domain: host,
                            status: 'active', // Derived or default
                            tier: 'starter',
                            branding: {
                                name: data.company_name,
                                logo_url: data.branding.logo_url,
                                favicon_url: data.branding.favicon_url,
                                primary_color: data.branding.primary_color,
                                secondary_color: data.branding.secondary_color,
                                contact_email: data.email || data.branding.contact_email,
                                contact_phone: data.phone || data.branding.contact_phone,
                                support_url: data.branding.support_url,
                                custom_domain: data.branding.custom_domain,
                            },
                            features: {
                                payment_mock_mode: data.payment_mock_mode,
                                is_production: data.is_production
                            },
                            created_at: new Date().toISOString(),
                        }];
                case 3:
                    error_1 = _b.sent();
                    console.error('Error fetching tenant config:', error_1);
                    return [2 /*return*/, null];
                case 4: return [2 /*return*/];
            }
        });
    });
}
function resolveTenant() {
    // Resolve tenant from window location
    if (typeof window === 'undefined')
        return null;
    var host = window.location.host;
    // Clean port if present to get just the domain
    var domain = host.split(':')[0];
    return { id: 0, domain: domain }; // ID is resolved by backend, returning 0 as placeholder
}
function cacheTenantConfig(tenant) {
    if (typeof window === 'undefined')
        return;
    // We can cache it globally for the domain
    sessionStorage.setItem("tenant_config_".concat(tenant.domain), JSON.stringify(tenant));
}
function getCachedTenantConfig(domain) {
    if (typeof window === 'undefined')
        return null;
    var cached = sessionStorage.getItem("tenant_config_".concat(domain));
    return cached ? JSON.parse(cached) : null;
}
