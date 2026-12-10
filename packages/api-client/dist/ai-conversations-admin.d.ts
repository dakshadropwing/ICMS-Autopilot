import type { AIConversationListItem, AIConversationDetail, AIConversationAssignmentEvent } from './types';
export type AIConsoleAgentType = 'website_assistant' | 'lead_agent' | 'quotation_agent' | 'customer_support_agent' | 'operations_agent' | 'pricing_agent' | 'booking_agent' | 'pickup_agent' | 'payment_agent' | 'accounts_agent' | 'vendor_agent' | 'qa_exception_agent' | 'marketing_agent' | 'retention_agent';
export declare const aiConversationsAdminApi: {
    list: (params?: {
        agentType?: AIConsoleAgentType;
        escalatedOnly?: boolean;
        search?: string;
        limit?: number;
        offset?: number;
    }) => Promise<AIConversationListItem[]>;
    get: (id: number, agentType?: AIConsoleAgentType) => Promise<AIConversationDetail>;
    claim: (id: number) => Promise<AIConversationDetail>;
    transfer: (id: number, body: {
        to_user_id: number;
        reason?: string;
    }) => Promise<AIConversationDetail>;
    release: (id: number, body: {
        target: "ai" | "queue";
        reason?: string;
    }) => Promise<AIConversationDetail>;
    reply: (id: number, body: {
        message: string;
    }) => Promise<AIConversationDetail>;
    getAssignmentHistory: (id: number) => Promise<AIConversationAssignmentEvent[]>;
};
//# sourceMappingURL=ai-conversations-admin.d.ts.map