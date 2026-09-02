"use strict";
/**
 * Type definitions for all API responses and requests
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.NDR_ACTIONS = exports.NDR_REASONS = void 0;
exports.NDR_REASONS = [
    'customer_unavailable',
    'wrong_address',
    'phone_unreachable',
    'customer_refused',
    'payment_issue',
    'customs_issue',
    'restricted_item',
    'other',
];
exports.NDR_ACTIONS = [
    'retry_delivery',
    'contact_customer',
    'reschedule',
    'hold',
    'return_to_origin',
    'escalate',
];
//# sourceMappingURL=types.js.map