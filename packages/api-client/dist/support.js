"use strict";
/**
 * Customer support ticket APIs
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.supportApi = void 0;
var core_1 = require("./core");
exports.supportApi = {
    createTicket: function (data) {
        return (0, core_1.request)('/api/support/tickets', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    listTickets: function () { return (0, core_1.request)('/api/support/tickets'); },
    getTicket: function (id) {
        return (0, core_1.request)("/api/support/tickets/".concat(id));
    },
    reply: function (id, message) {
        return (0, core_1.request)("/api/support/tickets/".concat(id, "/reply"), {
            method: 'POST',
            body: JSON.stringify({ message: message }),
        });
    },
    adminAll: function (status, category, priority) {
        var params = new URLSearchParams();
        if (status)
            params.set('status', status);
        if (category)
            params.set('category', category);
        if (priority)
            params.set('priority', priority);
        var qs = params.toString();
        return (0, core_1.request)("/api/support/admin/all".concat(qs ? "?".concat(qs) : ''));
    },
    adminUpdateStatus: function (id, status) {
        return (0, core_1.request)("/api/support/admin/".concat(id, "/status"), {
            method: 'PATCH',
            body: JSON.stringify({ status: status }),
        });
    },
};
//# sourceMappingURL=support.js.map