/**
 * Delivery-partner rate-card administration: vendor config, manual zone/slab
 * entry, and rule-based rate-sheet import.
 */
import type { ZoneResolutionResult, ZonePreviewRow } from './types';
export interface DeliveryPartner {
    id: number;
    code: string;
    name: string;
    is_active: boolean;
    pricing_mode: 'RATE_CARD' | 'DERIVED';
    derived_multiplier: number;
    derived_reference: string;
    fuel_percentage: number;
    gst_percentage: number | null;
    awb_fee: number;
    covid_surcharge: number;
    emergency_surcharge?: number;
    percentage_surcharge: number | null;
    per_kg_surcharge: number | null;
    margin_percentage: number | null;
    margin_flat_inr: number | null;
    margin_per_kg_inr: number | null;
    min_chargeable_weight_kg: number | null;
    min_cost: number | null;
    estimated_days: string;
    default_service: string | null;
    zone_count: number;
    slab_count: number;
}
export interface PartnerZone {
    id: number;
    partner_code: string;
    match_type: 'COUNTRY' | 'POSTCODE_PREFIX' | 'POSTCODE_RANGE';
    match_value: string;
    country: string | null;
    zone: string;
    service: string | null;
    source: string | null;
    is_active: boolean;
}
/** DOC/PARCEL feed the live quote engine's document-vs-parcel split; the
 * finer categories are for rate cards that price differently by item type
 * and are matched by the importer/admin form but not yet split further by
 * the pricing engine itself. */
export type PartnerRateCategory = 'DOC' | 'PARCEL' | 'ELECTRONICS' | 'CLOTHING' | 'OTHER';
export interface PartnerRateSlab {
    id: number;
    partner_code: string;
    service: string;
    category: PartnerRateCategory;
    zone: string;
    from_weight_kg: number;
    upto_weight_kg: number;
    rate: number;
    rate_basis: 'FLAT' | 'PER_KG' | 'INCREMENTAL_PER_KG';
    base_rate?: number | null;
    base_weight_kg?: number | null;
    increment_step_kg?: number | null;
    min_charge?: number | null;
    min_weight_kg?: number | null;
    source: string | null;
    effective_from: string | null;
    effective_to: string | null;
    is_active: boolean;
}
export interface PartnerZoneRule {
    id: number;
    partner_code: string;
    zone: string;
    percentage_surcharge: number | null;
    per_kg_surcharge: number | null;
    min_cost: number | null;
    margin_percentage: number | null;
    margin_flat_inr: number | null;
    margin_per_kg_inr: number | null;
}
export interface ImportResult {
    dry_run: boolean;
    zones_found?: number;
    slabs_found?: number;
    zones_imported?: number;
    slabs_imported?: number;
    warnings: string[];
    preview_rows?: ZonePreviewRow[];
    sample_zones?: Partial<PartnerZone>[];
    sample_slabs?: Partial<PartnerRateSlab>[];
}
/** One rate-card field a column can be mapped to. `null` means "not present
 * in this file" — a valid, explicit choice, not a missing value. */
export type RateCardFieldMapping = Record<string, number | null>;
export interface RateCardTableSuggestion {
    table_index: number;
    header_row_index: number;
    suggested_mapping: RateCardFieldMapping;
    confidence: number;
    row_count: number;
    /** First ~10 raw rows of this table, for rendering a mapping-confirmation preview. */
    sample_rows: string[][];
}
export interface RateCardImportPreview {
    import_token: string;
    filename: string;
    tables: RateCardTableSuggestion[];
}
export interface RateCardImportCommitPayload {
    import_token: string;
    table_index: number;
    header_row_index: number;
    column_mapping: RateCardFieldMapping;
    dry_run: boolean;
}
export interface CourierBreakdown {
    courier_name: string;
    carrier_code?: string;
    service_name: string;
    zone?: string;
    zone_match_type?: string;
    zone_match_value?: string;
    zone_country?: string;
    vendor_cost: number;
    fuel_surcharge: number;
    other_surcharges: number;
    gst: number;
    margin_amount: number;
    margin_percentage: number;
    pickup_executive_payout: number;
    customer_total: number;
    requires_ceo_approval: boolean;
    margin_health_badge: string;
}
export declare const deliveryPartnersApi: {
    list: () => Promise<DeliveryPartner[]>;
    create: (code: string, name: string, pricing_mode?: "RATE_CARD" | "DERIVED") => Promise<DeliveryPartner>;
    update: (code: string, data: Partial<DeliveryPartner>) => Promise<DeliveryPartner>;
    delete: (code: string) => Promise<{
        success: boolean;
        message: string;
    }>;
    seedFromDoc: () => Promise<{
        success: boolean;
        message: string;
        partners: any[];
    }>;
    listZones: (code: string, params?: {
        q?: string;
        limit?: number;
        offset?: number;
    }) => Promise<{
        total: number;
        rows: PartnerZone[];
    }>;
    createZone: (code: string, data: Partial<PartnerZone>) => Promise<PartnerZone>;
    updateZone: (zoneId: number, data: Partial<PartnerZone>) => Promise<PartnerZone>;
    deleteZone: (zoneId: number) => Promise<{
        deleted: boolean;
    }>;
    listZoneRules: (code: string) => Promise<PartnerZoneRule[]>;
    createZoneRule: (code: string, data: Partial<PartnerZoneRule>) => Promise<PartnerZoneRule>;
    updateZoneRule: (ruleId: number, data: Partial<PartnerZoneRule>) => Promise<PartnerZoneRule>;
    deleteZoneRule: (ruleId: number) => Promise<{
        deleted: boolean;
    }>;
    listSlabs: (code: string, params?: {
        zone?: string;
        limit?: number;
        offset?: number;
    }) => Promise<{
        total: number;
        rows: PartnerRateSlab[];
    }>;
    createSlab: (code: string, data: Partial<PartnerRateSlab>) => Promise<PartnerRateSlab>;
    updateSlab: (arg1: string | number, arg2: number | Partial<PartnerRateSlab>, arg3?: Partial<PartnerRateSlab>) => Promise<PartnerRateSlab>;
    deleteSlab: (slabId: number) => Promise<{
        deleted: boolean;
    }>;
    /** Step 1: upload a vendor's rate card (any layout — Excel/CSV/PDF/image)
     * and get back every table AWS Textract found, each with a suggested
     * column mapping to confirm/override before committing. */
    previewRateCardImport: (code: string, file: File) => Promise<RateCardImportPreview>;
    /** Step 2: apply a confirmed column mapping against the grids cached by
     * `previewRateCardImport` and run the usual stage/verify/commit pipeline. */
    commitRateCardImport: (code: string, payload: RateCardImportCommitPayload) => Promise<ImportResult>;
    calculateBreakdown: (payload: Record<string, any>) => Promise<{
        quote: any;
        breakdown: CourierBreakdown[];
    }>;
    resolveZone: (arg1: string | {
        code?: string;
        country: string;
        postal_code?: string;
        service?: string;
    }, country?: string, postal_code?: string, service?: string) => Promise<ZoneResolutionResult>;
    listLanes: (params?: {
        q?: string;
        limit?: number;
        offset?: number;
    }) => Promise<{
        total: number;
        rows: DestinationLaneRow[];
    }>;
    createLane: (data: {
        code: string;
        name: string;
        carrier?: string;
        service_name?: string;
        transit_days?: string;
        default_zone?: string;
        is_active?: boolean;
    }) => Promise<DestinationLaneRow>;
    updateLane: (laneId: number, data: Partial<DestinationLaneRow>) => Promise<DestinationLaneRow>;
    deleteLane: (laneId: number) => Promise<{
        deleted: boolean;
    }>;
    listLaneCountries: (laneCode: string) => Promise<LaneCountryRow[]>;
    createLaneCountry: (laneCode: string, country_name: string) => Promise<LaneCountryRow>;
    deleteLaneCountry: (countryId: number) => Promise<{
        deleted: boolean;
    }>;
    listLaneSlabs: (laneCode: string) => Promise<LaneRateRow[]>;
    createLaneSlab: (laneCode: string, data: {
        zone?: string;
        upto_weight_kg: number;
        rate_per_kg: number;
        source?: string;
    }) => Promise<LaneRateRow>;
    updateLaneSlab: (slabId: number, data: Partial<LaneRateRow>) => Promise<LaneRateRow>;
    deleteLaneSlab: (slabId: number) => Promise<{
        deleted: boolean;
    }>;
};
export interface DestinationLaneRow {
    id: number;
    code: string;
    name: string;
    carrier: string | null;
    service_name: string | null;
    transit_days: string | null;
    default_zone: string | null;
    is_active: boolean;
    country_count: number;
    slab_count: number;
}
export interface LaneCountryRow {
    id: number;
    country_name: string;
    lane_code: string;
}
export interface LaneRateRow {
    id: number;
    lane_code: string;
    zone: string;
    upto_weight_kg: number;
    rate_per_kg: number;
    source: string | null;
    is_active: boolean;
}
//# sourceMappingURL=delivery-partners.d.ts.map