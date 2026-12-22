export interface StaffOverviewStats {
    total_staff: number;
    active_staff: number;
    inactive_staff: number;
    pending_onboarding: number;
    suspended_staff: number;
    archived_staff: number;
    recently_added: number;
    requiring_profile_updates: number;
    by_role: Record<string, number>;
    by_department: Record<string, number>;
}
export interface StaffRecord {
    id: number;
    tenant_id: number;
    employee_code: string;
    full_name: string | null;
    email: string;
    phone: string | null;
    address: string | null;
    role: string;
    department: string | null;
    designation: string | null;
    employment_type: string | null;
    employment_status: 'active' | 'inactive' | 'pending_onboarding' | 'suspended' | 'archived' | string;
    is_active: boolean;
    is_on_duty: boolean;
    is_verified: boolean;
    hub_id: number | null;
    hub_name: string | null;
    hub_code: string | null;
    reporting_manager_id: number | null;
    reporting_manager_name: string | null;
    joining_date: string | null;
    profile_image_url: string | null;
    identification_ref: string | null;
    emergency_contact_name: string | null;
    emergency_contact_phone: string | null;
    vehicle_type: string | null;
    vehicle_number: string | null;
    licence_number: string | null;
    archived_at: string | null;
    suspended_reason: string | null;
    last_active_at: string | null;
    created_at: string | null;
    updated_at: string | null;
    open_pickups_count: number;
    profile_missing_fields: string[];
    requires_profile_update: boolean;
}
export interface StaffDirectoryResponse {
    items: StaffRecord[];
    total: number;
    skip: number;
    limit: number;
}
export interface StaffProfileDetail {
    staff: StaffRecord;
    permissions: string[];
    assigned_hub: {
        id: number;
        name: string;
        code: string | null;
        city: string | null;
        state: string | null;
    } | null;
    reporting_manager: {
        id: number;
        full_name: string | null;
        email: string;
        designation: string | null;
        role: string;
    } | null;
    direct_reports_count: number;
    operational_assignments: {
        open_pickups_count: number;
        total_shipments_assigned: number;
        open_tickets_assigned: number;
    };
    kyc_summary: {
        total_docs: number;
        approved: number;
        pending: number;
        rejected: number;
        latest_status: string;
        docs: Array<{
            id: number;
            doc_type: string;
            status: string;
            expires_at: string | null;
            created_at: string | null;
        }>;
    };
    linked_records_summary: {
        shipments: number;
        incentives: number;
        audit_logs: number;
        wallet_transactions: number;
        support_tickets: number;
        kyc_documents: number;
    };
    can_hard_delete: boolean;
    activity_history: Array<{
        id: number;
        action: string;
        actor_email: string | null;
        actor_role: string | null;
        reason: string | null;
        old_value: string | null;
        new_value: string | null;
        created_at: string | null;
    }>;
}
export interface StaffAgentMessageResponse {
    intent: string;
    reply: string;
    requires_confirmation: boolean;
    confirmation_token?: string;
    expires_at?: string;
    preview?: {
        operation: string;
        title: string;
        payload: Record<string, any>;
        hub_name?: string | null;
        duplicates?: string[];
        target_name?: string;
        target_email?: string;
        target_role?: string;
    };
    data: Record<string, any>;
    session_id: string;
}
export declare const staffAdminApi: {
    getOverview: () => Promise<StaffOverviewStats>;
    listStaff: (params?: {
        q?: string;
        role?: string;
        department?: string;
        employment_status?: string;
        employment_type?: string;
        hub_id?: number;
        incomplete_only?: boolean;
        sort_by?: string;
        sort_order?: "asc" | "desc";
        skip?: number;
        limit?: number;
    }) => Promise<StaffDirectoryResponse>;
    exportCsvUrl: (params?: {
        q?: string;
        role?: string;
        employment_status?: string;
    }) => string;
    getProfile: (userId: number) => Promise<StaffProfileDetail>;
    createStaff: (payload: Record<string, unknown>) => Promise<{
        staff: StaffRecord;
        invitation_mode: boolean;
        onboarding_notification_sent: boolean;
    }>;
    updateStaff: (userId: number, payload: Record<string, unknown>) => Promise<StaffRecord>;
    applyLifecycle: (userId: number, payload: {
        action: "activate" | "deactivate" | "suspend" | "reinstate" | "archive" | "delete";
        reason?: string;
        deactivation_resolution?: string;
        reassign_to_executive_id?: number;
    }) => Promise<{
        action: string;
        deleted: boolean;
        revoked_sessions?: number;
        staff?: StaffRecord;
    }>;
    deleteStaff: (userId: number, reason?: string) => Promise<{
        action: string;
        deleted: boolean;
        user_id: number;
    }>;
    runAutomationScan: () => Promise<{
        scanned: number;
        incomplete_count: number;
        pending_onboarding_stale_count: number;
        reminders_sent: number;
    }>;
    sendAgentMessage: (message: string, sessionId?: string) => Promise<StaffAgentMessageResponse>;
    confirmAgentAction: (confirmation_token: string, opts?: {
        deactivation_resolution?: string;
        reassign_to_executive_id?: number;
        reason?: string;
    }) => Promise<{
        executed: boolean;
        operation: string;
        message: string;
        result: Record<string, any>;
    }>;
    listRoles: () => Promise<{
        id: number;
        name: string;
        description: string | null;
        is_system: boolean;
        tenant_id: number | null;
        permissions: string[];
    }[]>;
    listPermissions: () => Promise<{
        id: number;
        code: string;
        description: string;
        category: string;
    }[]>;
};
//# sourceMappingURL=staff.d.ts.map