import { ManifestShipmentsResponse, GenerateManifestPdfPayload, DispatchManifestPayload, DispatchManifestResponse } from './types';
export declare const manifestApi: {
    getShipments: (params?: {
        carrier_code?: string;
        status?: string;
        from_date?: string;
        to_date?: string;
        hub_id?: number;
        search?: string;
    }) => Promise<ManifestShipmentsResponse>;
    generatePdf: (payload: GenerateManifestPdfPayload) => Promise<Blob>;
    dispatch: (payload: DispatchManifestPayload) => Promise<DispatchManifestResponse>;
};
//# sourceMappingURL=manifest.d.ts.map