/**
 * Operational Exceptions — admin workspace client.
 * Mirrors backend/app/schemas/exceptions.py and backend/app/api/exceptions.py
 * exactly — every mutation goes through the real, persisted Exception_
 * lifecycle, the same service the QA/Exception Agent's tools call.
 */
import { request } from './core';
export const exceptionsApi = {
    list: (params) => {
        const q = new URLSearchParams();
        if (params?.status)
            q.set('status', params.status);
        if (params?.severity)
            q.set('severity', params.severity);
        if (params?.exceptionType)
            q.set('exception_type', params.exceptionType);
        if (params?.assignedToId != null)
            q.set('assigned_to_id', String(params.assignedToId));
        if (params?.limit != null)
            q.set('limit', String(params.limit));
        if (params?.offset != null)
            q.set('offset', String(params.offset));
        const qs = q.toString();
        return request(`/api/exceptions${qs ? `?${qs}` : ''}`);
    },
    get: (id) => request(`/api/exceptions/${id}`),
    assign: (id, assigneeReference) => request(`/api/exceptions/${id}/assign`, {
        method: 'POST',
        body: JSON.stringify({ assignee_reference: assigneeReference }),
    }),
    escalate: (id, escalateToReference, reason) => request(`/api/exceptions/${id}/escalate`, {
        method: 'POST',
        body: JSON.stringify({ escalate_to_reference: escalateToReference, reason }),
    }),
    resolve: (id, resolutionNote) => request(`/api/exceptions/${id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ resolution_note: resolutionNote }),
    }),
};
//# sourceMappingURL=exceptions.js.map