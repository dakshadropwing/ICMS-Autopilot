import { HubOut, ManifestShipmentsResponse, GenerateManifestPdfPayload, DispatchManifestPayload, DispatchManifestResponse, ManifestHistoryResponse, ManifestDetailResponse, GenerateManifestResponse } from './types';
export declare const manifestApi: {
    getHubs: () => Promise<HubOut[]>;
    getShipments: (params?: {
        carrier_code?: string;
        status?: string;
        from_date?: string;
        to_date?: string;
        hub_id?: number;
        search?: string;
    }) => Promise<ManifestShipmentsResponse>;
    generate: (payload: GenerateManifestPdfPayload) => Promise<GenerateManifestResponse>;
    generatePdf: (payload: GenerateManifestPdfPayload) => Promise<Blob>;
    getHistory: (params?: {
        carrier_code?: string;
        status?: string;
        from_date?: string;
        to_date?: string;
        search?: string;
        hub_id?: number;
        page?: number;
        limit?: number;
    }) => Promise<ManifestHistoryResponse>;
    getById: (manifestId: number) => Promise<ManifestDetailResponse>;
    downloadPdf: (manifestId: number) => Promise<Blob>;
    dispatch: (payload: DispatchManifestPayload) => Promise<DispatchManifestResponse>;
};
//# sourceMappingURL=manifest.d.ts.map