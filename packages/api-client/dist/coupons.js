"use strict";
/**
 * Coupon and discount code APIs
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.couponsApi = void 0;
var core_1 = require("./core");
exports.couponsApi = {
    validate: function (data) {
        return (0, core_1.request)('/api/coupons/validate', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    adminList: function () { return (0, core_1.request)('/api/coupons/admin'); },
    adminCreate: function (data) {
        return (0, core_1.request)('/api/coupons/admin', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    adminUpdate: function (id, data) {
        return (0, core_1.request)("/api/coupons/admin/".concat(id), {
            method: 'PATCH',
            body: JSON.stringify(data),
        });
    },
    adminDelete: function (id) {
        return (0, core_1.request)("/api/coupons/admin/".concat(id), { method: 'DELETE' });
    },
};
//# sourceMappingURL=coupons.js.map