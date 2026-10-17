/**
 * Document generation and download APIs (AWB, invoice, label, KYC, merged)
 */
export declare const documentsApi: {
    /** Rider-captured scale-weight evidence photo at pickup or hub inward. */
    uploadScalePhoto: (shipmentId: number, file: File | Blob, scaleWeight?: number) => Promise<{
        success: boolean;
        shipment_id: number;
        scale_photo_url: string;
        verified_scale_weight: number | null;
        weight_mismatch_pct: number | null;
    }>;
    /** Pickup executive captured parcel condition photo at doorstep pickup. */
    uploadPackagePhoto: (shipmentId: number, file: File | Blob) => Promise<{
        success: boolean;
        shipment_id: number;
        package_photo_url: string;
    }>;
    /** Hub operator / receiver captured parcel condition photo during hub handover / inward. */
    uploadHandoverPhoto: (shipmentId: number, file: File | Blob) => Promise<{
        success: boolean;
        shipment_id: number;
        handover_photo_url: string;
    }>;
    awbUrl: (shipmentId: number) => string;
    labelUrl: (shipmentId: number) => string;
    mergedUrl: (shipmentId: number) => string;
    kycUrl: (shipmentId: number) => string;
    proformaInvoiceUrl: (shipmentId: number) => string;
    downloadAwb: (shipmentId: number, bookingNumber?: string) => Promise<void>;
    downloadProformaInvoice: (shipmentId: number, bookingNumber?: string) => Promise<void>;
    downloadLabel: (shipmentId: number, bookingNumber?: string) => Promise<void>;
    downloadMerged: (shipmentId: number, bookingNumber?: string) => Promise<void>;
    downloadKyc: (shipmentId: number, bookingNumber?: string) => Promise<void>;
    checkAvailableDocuments: (shipmentId: number) => Promise<any>;
};
//# sourceMappingURL=documents.d.ts.map