export interface ExceptionRecord {
    id: number;
    exception_type: string;
    severity?: string | null;
    status?: string | null;
    shipment_id?: number | null;
    cash_transaction_id?: number | null;
    title: string;
    detail?: string | null;
    resolved_by_id?: number | null;
    resolved_at?: string | null;
    resolution_note?: string | null;
    assigned_to_id?: number | null;
    assigned_at?: string | null;
    escalated_to_id?: number | null;
    escalated_at?: string | null;
    escalation_reason?: string | null;
    created_at?: string | null;
}
export interface ExceptionResolveResult {
    exception: ExceptionRecord;
    already_resolved: boolean;
    release_gate_ready?: boolean | null;
}
export declare const exceptionsApi: {
    list: (params?: {
        status?: string;
        severity?: string;
        exceptionType?: string;
        assignedToId?: number;
        limit?: number;
        offset?: number;
    }) => Promise<ExceptionRecord[]>;
    get: (id: number) => Promise<ExceptionRecord>;
    assign: (id: number, assigneeReference: string) => Promise<ExceptionRecord>;
    escalate: (id: number, escalateToReference: string, reason: string) => Promise<ExceptionRecord>;
    resolve: (id: number, resolutionNote: string) => Promise<ExceptionResolveResult>;
};
//# sourceMappingURL=exceptions.d.ts.map