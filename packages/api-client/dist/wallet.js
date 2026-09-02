"use strict";
/**
 * Customer wallet management APIs
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.walletApi = void 0;
var core_1 = require("./core");
exports.walletApi = {
    getBalance: function () { return (0, core_1.request)('/api/wallet/balance'); },
    getTransactions: function (limit) {
        if (limit === void 0) { limit = 50; }
        return (0, core_1.request)("/api/wallet/transactions?limit=".concat(limit));
    },
    topup: function (amount, payment_reference) {
        return (0, core_1.request)('/api/wallet/topup', {
            method: 'POST',
            body: JSON.stringify({ amount: amount, payment_reference: payment_reference }),
        });
    },
    payWithWallet: function (shipment_id, amount) {
        return (0, core_1.request)('/api/wallet/pay', {
            method: 'POST',
            body: JSON.stringify({ shipment_id: shipment_id, amount: amount }),
        });
    },
};
//# sourceMappingURL=wallet.js.map