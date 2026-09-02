"use strict";
/**
 * Carrier integration and management APIs
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.carrierApi = void 0;
var core_1 = require("./core");
exports.carrierApi = {
    getRegistry: function () {
        return (0, core_1.request)('/api/carriers/registry');
    },
    getEligibleOptions: function (shipmentId) {
        return (0, core_1.request)("/api/carriers/shipments/".concat(shipmentId, "/eligible-options"));
    },
    allocate: function (shipmentId, data) {
        return (0, core_1.request)("/api/carriers/shipments/".concat(shipmentId, "/allocate"), {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    createShipment: function (shipmentId, idempotencyKey) {
        return (0, core_1.request)("/api/carriers/shipments/".concat(shipmentId, "/create-shipment"), {
            method: 'POST',
            body: JSON.stringify(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
        });
    },
    getLabel: function (shipmentId, format) {
        if (format === void 0) { format = 'pdf'; }
        return (0, core_1.request)("/api/carriers/shipments/".concat(shipmentId, "/label?format=").concat(format));
    },
    syncTracking: function (shipmentId) {
        return (0, core_1.request)("/api/carriers/shipments/".concat(shipmentId, "/sync-tracking"), {
            method: 'POST',
        });
    },
    getTrackingStatus: function (shipmentId) {
        return (0, core_1.request)("/api/carriers/shipments/".concat(shipmentId, "/tracking-status"));
    },
    pollActiveBatch: function (limit) {
        if (limit === void 0) { limit = 50; }
        return (0, core_1.request)("/api/carriers/tracking/poll-active?limit=".concat(limit), {
            method: 'POST',
        });
    },
    getTelemetry: function () {
        return (0, core_1.request)('/api/carriers/tracking/telemetry');
    },
    testConnection: function (carrierCode) {
        return (0, core_1.request)("/api/carriers/".concat(carrierCode, "/test-connection"), {
            method: 'POST',
        });
    },
};
//# sourceMappingURL=carriers.js.map