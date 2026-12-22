import { request } from './core';
export function sendHubAgentMessage(payload) {
    return request('/api/ai/hub/message', {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}
export function confirmHubAgentAction(payload) {
    const headers = {};
    if (payload.idempotency_key) {
        headers['Idempotency-Key'] = payload.idempotency_key;
    }
    return request('/api/ai/hub/confirm', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
    });
}
export function getHubAgentOverview() {
    return request('/api/ai/hub/overview');
}
export function getHubAgentCapabilities() {
    return request('/api/ai/hub/capabilities');
}
export function getHubAgentContext(hubId) {
    return request(`/api/ai/hub/${hubId}/context`);
}
export const hubAgentApi = {
    sendMessage: sendHubAgentMessage,
    confirmAction: confirmHubAgentAction,
    getOverview: getHubAgentOverview,
    getCapabilities: getHubAgentCapabilities,
    getContext: getHubAgentContext,
};
//# sourceMappingURL=hubAgent.js.map