/**
 * Customer support ticket APIs
 */
import type { SupportTicket } from './types';
export declare const supportApi: {
    createTicket: (data: {
        subject: string;
        message: string;
        shipment_id?: number;
        category?: string;
        priority?: string;
    }) => Promise<SupportTicket>;
    listTickets: () => Promise<SupportTicket[]>;
    getTicket: (id: number) => Promise<SupportTicket>;
    trackTicketByNumber: (ticketNumber: string) => Promise<SupportTicket>;
    reply: (id: number, message: string) => Promise<{
        id: number;
        message: string;
        is_staff_reply: number;
        created_at: string;
    }>;
    adminAll: (status?: string, category?: string, priority?: string) => Promise<SupportTicket[]>;
    adminUpdateStatus: (id: number, status: string) => Promise<SupportTicket>;
};
//# sourceMappingURL=support.d.ts.map