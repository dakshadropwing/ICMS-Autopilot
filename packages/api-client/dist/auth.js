"use strict";
/**
 * Authentication and user APIs
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.usersApi = exports.authApi = void 0;
var core_1 = require("./core");
exports.authApi = {
    register: function (data) {
        return (0, core_1.request)('/api/auth/register', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    login: function (data) {
        return (0, core_1.request)('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
    phoneOtpSend: function (phone) {
        return (0, core_1.request)('/api/auth/phone/otp/send', {
            method: 'POST',
            body: JSON.stringify({ phone: phone }),
        });
    },
    phoneOtpVerify: function (phone, otp) {
        return (0, core_1.request)('/api/auth/phone/otp/verify', {
            method: 'POST',
            body: JSON.stringify({ phone: phone, otp: otp }),
        });
    },
    me: function () { return (0, core_1.request)('/api/auth/me'); },
    changePassword: function (data) {
        return (0, core_1.request)('/api/auth/change-password', {
            method: 'POST',
            body: JSON.stringify(data),
        });
    },
};
exports.usersApi = {
    me: function () { return (0, core_1.request)('/api/users/me'); },
    updateMe: function (data) {
        return (0, core_1.request)('/api/users/me', {
            method: 'PATCH',
            body: JSON.stringify(data),
        });
    },
};
//# sourceMappingURL=auth.js.map