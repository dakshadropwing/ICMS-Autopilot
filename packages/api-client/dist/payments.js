"use strict";
/**
 * Payment processing APIs
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.paymentsApi = void 0;
var core_1 = require("./core");
exports.paymentsApi = {
    createOrder: function (shipment_id) {
        return (0, core_1.request)('/api/payments/create-order', {
            method: 'POST',
            body: JSON.stringify({ shipment_id: shipment_id }),
        });
    },
    verify: function (data) {
        return (0, core_1.request)('/api/payments/verify', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
};
//# sourceMappingURL=payments.js.map