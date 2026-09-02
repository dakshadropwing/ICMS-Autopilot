"use strict";
/**
 * Staff incentive management APIs
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.incentivesApi = void 0;
var core_1 = require("./core");
exports.incentivesApi = {
    getMyIncentives: function () {
        return (0, core_1.request)('/api/incentives/my-incentives');
    },
    getAdminSummary: function (staffId) {
        return (0, core_1.request)("/api/incentives/admin/summary".concat(staffId ? "?staff_id=".concat(staffId) : ''));
    },
    settleIncentive: function (id) {
        return (0, core_1.request)("/api/incentives/admin/".concat(id, "/settle"), {
            method: 'POST',
        });
    },
};
//# sourceMappingURL=incentives.js.map