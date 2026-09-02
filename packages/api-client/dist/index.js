"use strict";
/**
 * @uniex/api-client
 *
 * Comprehensive type-safe API client for UNiEx backend.
 *
 * This is the main export file. All API methods and types are re-exported here
 * for easy importing across all frontend applications.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.NDR_ACTIONS = exports.NDR_REASONS = exports.incentivesApi = exports.walletApi = exports.carrierApi = exports.notificationsApi = exports.superadminApi = exports.crmApi = exports.pricingAdminApi = exports.couponsApi = exports.supportApi = exports.kycApi = exports.documentsApi = exports.paymentsApi = exports.fieldApi = exports.operationsApi = exports.adminApi = exports.addressesApi = exports.trackingApi = exports.shipmentsApi = exports.pricingApi = exports.usersApi = exports.authApi = exports.isDevelopmentEnvironment = exports.BASE_URL = exports.getApiBaseUrl = void 0;
// Core API utilities and configuration
var core_1 = require("./core");
Object.defineProperty(exports, "getApiBaseUrl", { enumerable: true, get: function () { return core_1.getApiBaseUrl; } });
Object.defineProperty(exports, "BASE_URL", { enumerable: true, get: function () { return core_1.BASE_URL; } });
Object.defineProperty(exports, "isDevelopmentEnvironment", { enumerable: true, get: function () { return core_1.isDevelopmentEnvironment; } });
// API namespaces and methods
var auth_1 = require("./auth");
Object.defineProperty(exports, "authApi", { enumerable: true, get: function () { return auth_1.authApi; } });
Object.defineProperty(exports, "usersApi", { enumerable: true, get: function () { return auth_1.usersApi; } });
var pricing_1 = require("./pricing");
Object.defineProperty(exports, "pricingApi", { enumerable: true, get: function () { return pricing_1.pricingApi; } });
var shipments_1 = require("./shipments");
Object.defineProperty(exports, "shipmentsApi", { enumerable: true, get: function () { return shipments_1.shipmentsApi; } });
Object.defineProperty(exports, "trackingApi", { enumerable: true, get: function () { return shipments_1.trackingApi; } });
Object.defineProperty(exports, "addressesApi", { enumerable: true, get: function () { return shipments_1.addressesApi; } });
Object.defineProperty(exports, "adminApi", { enumerable: true, get: function () { return shipments_1.adminApi; } });
Object.defineProperty(exports, "operationsApi", { enumerable: true, get: function () { return shipments_1.operationsApi; } });
Object.defineProperty(exports, "fieldApi", { enumerable: true, get: function () { return shipments_1.fieldApi; } });
var payments_1 = require("./payments");
Object.defineProperty(exports, "paymentsApi", { enumerable: true, get: function () { return payments_1.paymentsApi; } });
var documents_1 = require("./documents");
Object.defineProperty(exports, "documentsApi", { enumerable: true, get: function () { return documents_1.documentsApi; } });
var kyc_1 = require("./kyc");
Object.defineProperty(exports, "kycApi", { enumerable: true, get: function () { return kyc_1.kycApi; } });
var support_1 = require("./support");
Object.defineProperty(exports, "supportApi", { enumerable: true, get: function () { return support_1.supportApi; } });
var coupons_1 = require("./coupons");
Object.defineProperty(exports, "couponsApi", { enumerable: true, get: function () { return coupons_1.couponsApi; } });
var pricing_admin_1 = require("./pricing-admin");
Object.defineProperty(exports, "pricingAdminApi", { enumerable: true, get: function () { return pricing_admin_1.pricingAdminApi; } });
var crm_1 = require("./crm");
Object.defineProperty(exports, "crmApi", { enumerable: true, get: function () { return crm_1.crmApi; } });
var superadmin_1 = require("./superadmin");
Object.defineProperty(exports, "superadminApi", { enumerable: true, get: function () { return superadmin_1.superadminApi; } });
Object.defineProperty(exports, "notificationsApi", { enumerable: true, get: function () { return superadmin_1.notificationsApi; } });
var carriers_1 = require("./carriers");
Object.defineProperty(exports, "carrierApi", { enumerable: true, get: function () { return carriers_1.carrierApi; } });
var wallet_1 = require("./wallet");
Object.defineProperty(exports, "walletApi", { enumerable: true, get: function () { return wallet_1.walletApi; } });
var incentives_1 = require("./incentives");
Object.defineProperty(exports, "incentivesApi", { enumerable: true, get: function () { return incentives_1.incentivesApi; } });
// Constants
var field_1 = require("./field");
Object.defineProperty(exports, "NDR_REASONS", { enumerable: true, get: function () { return field_1.NDR_REASONS; } });
Object.defineProperty(exports, "NDR_ACTIONS", { enumerable: true, get: function () { return field_1.NDR_ACTIONS; } });
//# sourceMappingURL=index.js.map