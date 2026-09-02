"use strict";
/**
 * Pricing calculation APIs
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.pricingApi = void 0;
var core_1 = require("./core");
exports.pricingApi = {
    calculate: function (data) {
        return (0, core_1.request)('/api/pricing/calculate', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
};
//# sourceMappingURL=pricing.js.map