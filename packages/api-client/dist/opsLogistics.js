import { request } from './core';
export function sendOpsLogisticsMessage(payload) {
    return request('/api/ai/ops-logistics/message', {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}
export function confirmOpsLogisticsAction(payload) {
    const headers = {};
    if (payload.idempotency_key) {
        headers['Idempotency-Key'] = payload.idempotency_key;
    }
    return request('/api/ai/ops-logistics/confirm', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
    });
}
export function getOpsLogisticsOverview() {
    return request('/api/ai/ops-logistics/overview');
}
export function getOpsLogisticsCapabilities() {
    return request('/api/ai/ops-logistics/capabilities');
}
export function getOpsLogisticsHistory(limit = 20) {
    return request(`/api/ai/ops-logistics/history?limit=${limit}`);
}
export function getOpsLogisticsConversation(sessionId) {
    return request(`/api/ai/ops-logistics/conversations/${encodeURIComponent(sessionId)}`);
}
export const opsLogisticsApi = {
    sendMessage: sendOpsLogisticsMessage,
    confirmAction: confirmOpsLogisticsAction,
    getOverview: getOpsLogisticsOverview,
    getCapabilities: getOpsLogisticsCapabilities,
    getHistory: getOpsLogisticsHistory,
    getConversation: getOpsLogisticsConversation,
};
//# sourceMappingURL=opsLogistics.js.map