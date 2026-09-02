"use strict";
/**
 * @uniex/tenant-config
 *
 * Shared tenant configuration and metadata.
 * Fetched from backend and cached by all apps.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.getCachedTenantConfig = exports.cacheTenantConfig = exports.resolveTenant = exports.getTenantConfig = void 0;
var utils_1 = require("./utils");
Object.defineProperty(exports, "getTenantConfig", { enumerable: true, get: function () { return utils_1.getTenantConfig; } });
Object.defineProperty(exports, "resolveTenant", { enumerable: true, get: function () { return utils_1.resolveTenant; } });
Object.defineProperty(exports, "cacheTenantConfig", { enumerable: true, get: function () { return utils_1.cacheTenantConfig; } });
Object.defineProperty(exports, "getCachedTenantConfig", { enumerable: true, get: function () { return utils_1.getCachedTenantConfig; } });
