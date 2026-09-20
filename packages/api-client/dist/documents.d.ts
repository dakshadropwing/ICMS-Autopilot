/**
 * Document generation and download APIs (AWB, invoice, label, KYC, merged)
 */
export declare const documentsApi: {
    awbUrl: (shipmentId: number) => string;
    labelUrl: (shipmentId: number) => string;
    invoiceUrl: (shipmentId: number) => string;
    mergedUrl: (shipmentId: number) => string;
    kycUrl: (shipmentId: number) => string;
    proformaInvoiceUrl: (shipmentId: number) => string;
    downloadInvoice: (shipmentId: number, bookingNumber?: string) => Promise<void>;
    downloadAwb: (shipmentId: number, bookingNumber?: string) => Promise<void>;
    downloadProformaInvoice: (shipmentId: number, bookingNumber?: string) => Promise<void>;
    downloadLabel: (shipmentId: number, bookingNumber?: string) => Promise<void>;
    downloadMerged: (shipmentId: number, bookingNumber?: string) => Promise<void>;
    downloadKyc: (shipmentId: number, bookingNumber?: string) => Promise<void>;
    checkAvailableDocuments: (shipmentId: number) => Promise<any>;
};
//# sourceMappingURL=documents.d.ts.map