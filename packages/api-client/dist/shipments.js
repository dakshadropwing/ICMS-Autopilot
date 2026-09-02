"use strict";
/**
 * Shipment, tracking, addresses, admin, and field operation APIs
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.fieldApi = exports.operationsApi = exports.adminApi = exports.addressesApi = exports.trackingApi = exports.shipmentsApi = void 0;
var core_1 = require("./core");
exports.shipmentsApi = {
    create: function (data) {
        return (0, core_1.request)('/api/shipments', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    list: function () { return (0, core_1.request)('/api/shipments'); },
    get: function (id) { return (0, core_1.request)("/api/shipments/".concat(id)); },
    getByBooking: function (bookingNumber) {
        return (0, core_1.request)("/api/tracking/".concat(encodeURIComponent(bookingNumber)));
    },
};
exports.trackingApi = {
    get: function (bookingNumber) {
        return (0, core_1.request)("/api/tracking/".concat(encodeURIComponent(bookingNumber)));
    },
};
exports.addressesApi = {
    list: function () { return (0, core_1.request)('/api/users/addresses'); },
    create: function (data) {
        return (0, core_1.request)('/api/users/addresses', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    delete: function (id) {
        return (0, core_1.request)("/api/users/addresses/".concat(id), { method: 'DELETE' });
    },
};
exports.adminApi = {
    getStats: function () { return (0, core_1.request)('/api/admin/stats'); },
    getShipments: function (skip, limit, status) {
        if (skip === void 0) { skip = 0; }
        if (limit === void 0) { limit = 50; }
        return (0, core_1.request)("/api/admin/shipments?skip=".concat(skip, "&limit=").concat(limit).concat(status ? "&status=".concat(status) : ''));
    },
    updateStatus: function (id, data) {
        return (0, core_1.request)("/api/shipments/".concat(id, "/status"), {
            method: 'PATCH',
            body: JSON.stringify(data),
        });
    },
    addTracking: function (id, data) {
        return (0, core_1.request)("/api/shipments/".concat(id, "/tracking"), {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    setAWB: function (id, data) {
        return (0, core_1.request)("/api/shipments/".concat(id, "/awb"), {
            method: 'PATCH',
            body: JSON.stringify(data),
        });
    },
    getUsers: function (skip, limit, kyc_status) {
        if (skip === void 0) { skip = 0; }
        if (limit === void 0) { limit = 50; }
        return (0, core_1.request)("/api/admin/users?skip=".concat(skip, "&limit=").concat(limit).concat(kyc_status ? "&kyc_status=".concat(kyc_status) : ''));
    },
    getAddresses: function (skip, limit) {
        if (skip === void 0) { skip = 0; }
        if (limit === void 0) { limit = 100; }
        return (0, core_1.request)("/api/admin/addresses?skip=".concat(skip, "&limit=").concat(limit));
    },
    getReportsOverview: function () {
        return (0, core_1.request)('/api/admin/reports/overview');
    },
    getDayEndReport: function (date) {
        return (0, core_1.request)("/api/admin/reports/day-end?date=".concat(encodeURIComponent(date)));
    },
};
exports.operationsApi = {
    // Alias for backward compatibility
    getStats: function () { return exports.adminApi.getStats(); },
};
exports.fieldApi = {
    runSheet: function (limit) {
        if (limit === void 0) { limit = 100; }
        return (0, core_1.request)("/api/field/run-sheet?limit=".concat(limit));
    },
    summary: function () { return (0, core_1.request)('/api/field/summary'); },
    setStatus: function (id, data) {
        return (0, core_1.request)("/api/shipments/".concat(id, "/status"), {
            method: 'PATCH',
            body: JSON.stringify(data),
        });
    },
    requestPickupOtp: function (id) {
        return (0, core_1.request)("/api/shipments/".concat(id, "/pickup-otp"), {
            method: 'POST',
        });
    },
    verifyPickupOtp: function (id, otp) {
        return (0, core_1.request)("/api/shipments/".concat(id, "/verify-pickup-otp"), {
            method: 'POST',
            body: JSON.stringify({ otp: otp }),
        });
    },
    requestCashOtp: function (id) {
        return (0, core_1.request)("/api/shipments/".concat(id, "/cash-otp"), {
            method: 'POST',
        });
    },
    verifyCashOtp: function (id, data) {
        return (0, core_1.request)("/api/shipments/".concat(id, "/verify-cash-otp"), {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    completePickup: function (id) {
        return (0, core_1.request)("/api/shipments/".concat(id, "/complete-pickup"), {
            method: 'POST',
        });
    },
    retryNotification: function (id) {
        return (0, core_1.request)("/api/shipments/".concat(id, "/retry-notification"), {
            method: 'POST',
        });
    },
    recordPod: function (id, data) {
        return (0, core_1.request)("/api/shipments/".concat(id, "/pod"), {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    getPod: function (id) { return (0, core_1.request)("/api/shipments/".concat(id, "/pod")); },
    logNdr: function (id, data) {
        return (0, core_1.request)("/api/shipments/".concat(id, "/ndr"), {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    listNdr: function (id) {
        return (0, core_1.request)("/api/shipments/".concat(id, "/ndr"));
    },
};
//# sourceMappingURL=shipments.js.map