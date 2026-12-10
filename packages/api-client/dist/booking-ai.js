/**
 * Unified Customer AI Booking Assistant, Live Recommendation, Quote & Synchronized Order API Client.
 */
import { request } from './core';
export const bookingAssistantApi = {
    getCountries: () => request('/api/booking-assistant/countries'),
    getCategories: () => request('/api/booking-assistant/categories'),
    createOrResumeSession: (payload = {}) => request('/api/booking-assistant/session', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    getSession: (sessionId) => request(`/api/booking-assistant/session/${encodeURIComponent(sessionId)}`),
    patchSession: (sessionId, payload) => request(`/api/booking-assistant/session/${encodeURIComponent(sessionId)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
    }),
    sendMessage: (sessionId, payload) => request(`/api/booking-assistant/session/${encodeURIComponent(sessionId)}/message`, {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    confirmSession: (sessionId, payload = { confirm: true }, idempotencyKey) => request(`/api/booking-assistant/session/${encodeURIComponent(sessionId)}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ confirm: true, ...payload }),
        headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    }),
    listOrders: () => request('/api/booking-assistant/orders'),
};
//# sourceMappingURL=booking-ai.js.map