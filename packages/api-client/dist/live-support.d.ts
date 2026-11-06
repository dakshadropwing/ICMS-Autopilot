/**
 * Tenant / Customer Live Support API
 */
import type { LiveConversation, LiveMessage, LiveConversationDetail } from './types';
export declare const tenantLiveSupportApi: {
    listConversations: (status?: string) => Promise<LiveConversation[]>;
    inbox: () => Promise<LiveConversation[]>;
    getConversation: (id: number) => Promise<LiveConversationDetail>;
    sendMessage: (id: number, body: string, attachment_url?: string) => Promise<LiveMessage>;
    setStatus: (id: number, status: "open" | "pending" | "resolved" | "closed") => Promise<LiveConversation>;
    createConversation: (data: {
        subject?: string;
        message: string;
        priority?: string;
    }) => Promise<LiveConversationDetail>;
    assignAgent: (id: number, agent_id: number) => Promise<LiveConversation>;
};
/**
 * Build the WebSocket URL for a live-support conversation room (Tenant/Customer). The session travels in the
 * httpOnly cookie the browser attaches to the handshake; the URL carries only the app id, never a token.
 */
export declare function tenantSupportWsUrl(conversationId: number): string;
//# sourceMappingURL=live-support.d.ts.map