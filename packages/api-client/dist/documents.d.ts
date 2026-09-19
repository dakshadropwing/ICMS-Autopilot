/**
 * Document generation and download APIs (AWB, invoice)
 */
export declare const documentsApi: {
    awbUrl: (shipmentId: number) => string;
    invoiceUrl: (shipmentId: number) => string;
    downloadInvoice: (shipmentId: number, bookingNumber?: string) => Promise<void>;
    downloadAwb: (shipmentId: number, bookingNumber?: string) => Promise<void>;
    proformaInvoiceUrl: (shipmentId: number) => string;
    downloadProformaInvoice: (shipmentId: number, bookingNumber?: string) => Promise<void>;
};
//# sourceMappingURL=documents.d.ts.map