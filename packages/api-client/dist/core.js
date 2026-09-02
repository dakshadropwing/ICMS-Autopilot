"use strict";
/**
 * Core API utilities: request configuration, URL resolution, token management
 */
var __assign = (this && this.__assign) || function () {
    __assign = Object.assign || function(t) {
        for (var s, i = 1, n = arguments.length; i < n; i++) {
            s = arguments[i];
            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p))
                t[p] = s[p];
        }
        return t;
    };
    return __assign.apply(this, arguments);
};
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __generator = (this && this.__generator) || function (thisArg, body) {
    var _ = { label: 0, sent: function() { if (t[0] & 1) throw t[1]; return t[1]; }, trys: [], ops: [] }, f, y, t, g = Object.create((typeof Iterator === "function" ? Iterator : Object).prototype);
    return g.next = verb(0), g["throw"] = verb(1), g["return"] = verb(2), typeof Symbol === "function" && (g[Symbol.iterator] = function() { return this; }), g;
    function verb(n) { return function (v) { return step([n, v]); }; }
    function step(op) {
        if (f) throw new TypeError("Generator is already executing.");
        while (g && (g = 0, op[0] && (_ = 0)), _) try {
            if (f = 1, y && (t = op[0] & 2 ? y["return"] : op[0] ? y["throw"] || ((t = y["return"]) && t.call(y), 0) : y.next) && !(t = t.call(y, op[1])).done) return t;
            if (y = 0, t) op = [op[0] & 2, t.value];
            switch (op[0]) {
                case 0: case 1: t = op; break;
                case 4: _.label++; return { value: op[1], done: false };
                case 5: _.label++; y = op[1]; op = [0]; continue;
                case 7: op = _.ops.pop(); _.trys.pop(); continue;
                default:
                    if (!(t = _.trys, t = t.length > 0 && t[t.length - 1]) && (op[0] === 6 || op[0] === 2)) { _ = 0; continue; }
                    if (op[0] === 3 && (!t || (op[1] > t[0] && op[1] < t[3]))) { _.label = op[1]; break; }
                    if (op[0] === 6 && _.label < t[1]) { _.label = t[1]; t = op; break; }
                    if (t && _.label < t[2]) { _.label = t[2]; _.ops.push(op); break; }
                    if (t[2]) _.ops.pop();
                    _.trys.pop(); continue;
            }
            op = body.call(thisArg, _);
        } catch (e) { op = [6, e]; y = 0; } finally { f = t = 0; }
        if (op[0] & 5) throw op[1]; return { value: op[0] ? op[1] : void 0, done: true };
    }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BASE_URL = void 0;
exports.getApiBaseUrl = getApiBaseUrl;
exports.isDevelopmentEnvironment = isDevelopmentEnvironment;
exports.request = request;
function getApiBaseUrl() {
    if (process.env.NEXT_PUBLIC_API_URL &&
        process.env.NEXT_PUBLIC_API_URL !== 'http://localhost:8000') {
        return process.env.NEXT_PUBLIC_API_URL;
    }
    if (typeof window !== 'undefined') {
        var host = window.location.hostname.toLowerCase();
        var protocol = window.location.protocol;
        if (host !== 'localhost' &&
            host !== '127.0.0.1' &&
            !host.startsWith('192.168.') &&
            !host.startsWith('10.')) {
            var parts = host.split('.');
            if (parts.length >= 2) {
                var rootDomain = parts.slice(-2).join('.');
                var apiSub = process.env.NEXT_PUBLIC_API_SUBDOMAIN || 'api';
                return "".concat(protocol, "//").concat(apiSub, ".").concat(rootDomain);
            }
        }
    }
    return process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
}
exports.BASE_URL = getApiBaseUrl();
function getToken() {
    if (typeof window === 'undefined')
        return null;
    return localStorage.getItem('icms_token');
}
function isDevelopmentEnvironment() {
    if (process.env.NODE_ENV === 'development')
        return true;
    if (typeof window !== 'undefined') {
        var host = window.location.hostname.toLowerCase();
        if (host === 'localhost' ||
            host === '127.0.0.1' ||
            host.startsWith('192.168.') ||
            host.startsWith('10.')) {
            return true;
        }
    }
    return false;
}
function request(path_1) {
    return __awaiter(this, arguments, void 0, function (path, options) {
        var token, headers, primaryBaseUrl, method, isSafeMethod, res, primaryErr_1, _a, detail, err, _b;
        if (options === void 0) { options = {}; }
        return __generator(this, function (_c) {
            switch (_c.label) {
                case 0:
                    token = getToken();
                    headers = __assign({}, options.headers);
                    if (!(options.body instanceof FormData)) {
                        headers['Content-Type'] = 'application/json';
                    }
                    if (token) {
                        headers['Authorization'] = "Bearer ".concat(token);
                    }
                    primaryBaseUrl = getApiBaseUrl();
                    method = (options.method || 'GET').toUpperCase();
                    isSafeMethod = method === 'GET';
                    _c.label = 1;
                case 1:
                    _c.trys.push([1, 3, , 10]);
                    return [4 /*yield*/, fetch("".concat(primaryBaseUrl).concat(path), __assign(__assign({}, options), { headers: headers }))];
                case 2:
                    res = _c.sent();
                    return [3 /*break*/, 10];
                case 3:
                    primaryErr_1 = _c.sent();
                    if (!(isSafeMethod &&
                        isDevelopmentEnvironment() &&
                        primaryBaseUrl !== 'http://localhost:8000')) return [3 /*break*/, 8];
                    _c.label = 4;
                case 4:
                    _c.trys.push([4, 6, , 7]);
                    return [4 /*yield*/, fetch("http://localhost:8000".concat(path), __assign(__assign({}, options), { headers: headers }))];
                case 5:
                    res = _c.sent();
                    return [3 /*break*/, 7];
                case 6:
                    _a = _c.sent();
                    throw new Error('Unable to connect to server. Please check your network connection or try again.');
                case 7: return [3 /*break*/, 9];
                case 8:
                    if (primaryErr_1 instanceof TypeError || (primaryErr_1 === null || primaryErr_1 === void 0 ? void 0 : primaryErr_1.name) === 'TypeError') {
                        throw new Error('Unable to connect to server. Please check your network connection or try again.');
                    }
                    throw primaryErr_1;
                case 9: return [3 /*break*/, 10];
                case 10:
                    if (!!res.ok) return [3 /*break*/, 15];
                    detail = "HTTP ".concat(res.status);
                    _c.label = 11;
                case 11:
                    _c.trys.push([11, 13, , 14]);
                    return [4 /*yield*/, res.json()];
                case 12:
                    err = _c.sent();
                    if (typeof err.detail === 'string') {
                        detail = err.detail;
                    }
                    else if (Array.isArray(err.detail)) {
                        detail = err.detail.map(function (e) { return e.msg || JSON.stringify(e); }).join(', ');
                    }
                    else if (typeof err.detail === 'object' && err.detail !== null) {
                        detail = JSON.stringify(err.detail);
                    }
                    else if (err.message) {
                        detail = err.message;
                    }
                    return [3 /*break*/, 14];
                case 13:
                    _b = _c.sent();
                    return [3 /*break*/, 14];
                case 14: throw new Error(detail);
                case 15:
                    if (res.status === 204)
                        return [2 /*return*/, undefined];
                    return [2 /*return*/, res.json()];
            }
        });
    });
}
//# sourceMappingURL=core.js.map