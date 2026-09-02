"use strict";
/**
 * Pricing administration APIs
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.pricingAdminApi = void 0;
var core_1 = require("./core");
exports.pricingAdminApi = {
    getConfig: function () { return (0, core_1.request)('/api/pricing/config'); },
    updateConfig: function (data) {
        return (0, core_1.request)('/api/pricing/config', {
            method: 'PATCH',
            body: JSON.stringify(data),
        });
    },
    createOverride: function (data) {
        return (0, core_1.request)('/api/pricing/rate-override', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
};
//# sourceMappingURL=pricing-admin.js.map