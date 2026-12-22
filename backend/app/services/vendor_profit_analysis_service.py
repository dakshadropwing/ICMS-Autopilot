"""Read-only 3rd-party vendor rate comparison, margin simulation, and P&L service.

All calculations wrap the existing deterministic pricing and rate-card engines
(`pricing_service.py` and `partner_rate_service.py`) without modifying any
existing pricing, quote, or booking formulas.
"""
import csv
import datetime
import io
import json
import logging
from collections import defaultdict
from typing import Any, Dict, Iterable, List, Optional, Tuple

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.timeutils import ist_now
from app.models.delivery_partner import (
    DeliveryPartner,
    PartnerRateSlab,
    PartnerZoneRule,
)
from app.models.pricing_rule import PricingConfig
from app.models.shipment import Shipment
from app.models.vendor_bill import VendorBill
from app.schemas.pricing import CourierOption, PricingRequest
from app.schemas.vendor_profit import (
    RealizedVendorPnlRow,
    VendorConfigDiagnostic,
    VendorProfitAnalysisOut,
    VendorProfitFiltersApplied,
    VendorProfitSummaryKPIs,
    VendorRateComparisonRow,
    VendorWeightMatrixGroup,
)
from app.services import partner_rate_service
from app.services.carrier_performance_service import resolve_vendor_code
from app.services.pricing_service import (
    calculate_courier_bill,
    calculate_pricing,
    get_pricing_config,
)

logger = logging.getLogger("icms.finance.vendor_profit")

DEFAULT_BENCHMARK_COUNTRIES = [
    "United States",
    "United Kingdom",
    "UAE",
    "Canada",
    "Australia",
    "Germany",
    "Singapore",
]

DEFAULT_BENCHMARK_WEIGHTS_KG = [0.5, 1.0, 2.0, 5.0, 10.0, 20.0]

_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def _safe_csv_cell(value: Any) -> Any:
    """Neutralize spreadsheet formula injection on string CSV cells."""
    if isinstance(value, str) and value.startswith(_FORMULA_PREFIXES):
        return f"'{value}"
    return value


def _round2(value: float) -> float:
    return round(float(value), 2)


class _SingleRowQueryStub:
    """Read-only query stub returning an in-memory PricingConfig without DB writes."""

    def __init__(self, obj: PricingConfig):
        self._obj = obj

    def filter(self, *args, **kwargs):
        return self

    def filter_by(self, **kwargs):
        return self

    def order_by(self, *args, **kwargs):
        return self

    def first(self):
        return self._obj

    def all(self):
        return [self._obj]


class _ReadOnlySessionProxy:
    """Strictly read-only SQLAlchemy Session proxy with per-request query deduplication."""

    def __init__(self, db: Session, pricing_config: PricingConfig):
        self._db = db
        self._pricing_config = pricing_config
        self._query_cache: Dict[Tuple[str, str, Tuple[Tuple[str, Any], ...]], Any] = {}

    def query(self, *entities, **kwargs):
        if len(entities) == 1 and entities[0] is PricingConfig:
            return _SingleRowQueryStub(self._pricing_config)
        return _CachedReadOnlyQuery(self._db.query(*entities, **kwargs), self._db, self._query_cache)

    def add(self, *args, **kwargs):
        return None

    def add_all(self, *args, **kwargs):
        return None

    def flush(self, *args, **kwargs):
        return None

    def commit(self, *args, **kwargs):
        return None

    def refresh(self, *args, **kwargs):
        return None

    def rollback(self, *args, **kwargs):
        return None

    def merge(self, instance, load: bool = True, **kwargs):
        if isinstance(instance, PricingConfig):
            return self._pricing_config
        return instance


class _CachedReadOnlyQuery:
    """Forwards chainable filter/order_by calls and memoizes identical SQL reads within one request."""

    def __init__(self, q, db: Session, cache: Dict[Any, Any]):
        self._q = q
        self._db = db
        self._cache = cache

    def filter(self, *args, **kwargs):
        return _CachedReadOnlyQuery(self._q.filter(*args, **kwargs), self._db, self._cache)

    def filter_by(self, **kwargs):
        return _CachedReadOnlyQuery(self._q.filter_by(**kwargs), self._db, self._cache)

    def order_by(self, *args, **kwargs):
        return _CachedReadOnlyQuery(self._q.order_by(*args, **kwargs), self._db, self._cache)

    def distinct(self, *args, **kwargs):
        return _CachedReadOnlyQuery(self._q.distinct(*args, **kwargs), self._db, self._cache)

    def limit(self, *args, **kwargs):
        return _CachedReadOnlyQuery(self._q.limit(*args, **kwargs), self._db, self._cache)

    def offset(self, *args, **kwargs):
        return _CachedReadOnlyQuery(self._q.offset(*args, **kwargs), self._db, self._cache)

    def _cache_key(self, op: str):
        compiled = self._q.statement.compile(dialect=self._db.bind.dialect)
        norm_params = []
        for k, v in sorted(compiled.params.items()):
            if isinstance(v, datetime.datetime):
                v_repr = v.replace(second=0, microsecond=0).isoformat()
            else:
                v_repr = repr(v)
            norm_params.append((str(k), v_repr))
        return (op, str(compiled), tuple(norm_params))

    def first(self):
        key = self._cache_key("first")
        if key not in self._cache:
            self._cache[key] = self._q.first()
        return self._cache[key]

    def all(self):
        key = self._cache_key("all")
        if key not in self._cache:
            self._cache[key] = self._q.all()
        return self._cache[key]


def _get_pricing_config_readonly(db: Session, tenant_id: int) -> PricingConfig:
    """Resolve tenant-specific or platform PricingConfig without ever writing to DB."""
    cfg = db.query(PricingConfig).filter(PricingConfig.tenant_id == tenant_id).first()
    if cfg is None:
        cfg = db.query(PricingConfig).filter(PricingConfig.tenant_id.is_(None)).first()
    if cfg is not None:
        return cfg

    # Hydrate SQLAlchemy column defaults in memory when pricing_configs is empty.
    in_mem = PricingConfig(tenant_id=None)
    for col in PricingConfig.__table__.columns:
        if getattr(in_mem, col.name, None) is None and col.default is not None:
            arg = col.default.arg
            if not callable(arg):
                setattr(in_mem, col.name, arg)
    return in_mem


def _build_partner_lookup(partners: List[DeliveryPartner]) -> Tuple[Dict[str, DeliveryPartner], Dict[str, str]]:
    """Build in-memory code and alias->canonical_code maps to eliminate N+1 DB lookups."""
    by_code: Dict[str, DeliveryPartner] = {}
    alias_to_code: Dict[str, str] = {}
    for p in partners:
        code = p.code.strip().upper()
        by_code[code] = p
        alias_to_code[code] = code
        if p.name:
            alias_to_code[p.name.strip().upper()] = code
    return by_code, alias_to_code


def _resolve_code_from_map(
    raw_name: Optional[str],
    alias_to_code: Dict[str, str],
) -> Optional[str]:
    clean = (raw_name or "").strip().upper()
    if not clean:
        return None
    return alias_to_code.get(clean)


def _canonical_code_for_option(
    option: CourierOption,
    partners_by_upper: Dict[str, DeliveryPartner],
    db: Session,
) -> str:
    raw = (option.courier_name or "").strip()
    if raw.upper() in partners_by_upper:
        return partners_by_upper[raw.upper()].code
    resolved = resolve_vendor_code(db, raw)
    if resolved:
        return resolved
    return raw.upper().replace(" ", "_") or "UNKNOWN"


def _compute_max_safe_discount_pct(
    gross_rate: float,
    taxable_cost: float,
    min_margin_floor_pct: float,
) -> float:
    """Exact algebraic threshold keeping ((rate - taxable) / rate) * 100 >= floor."""
    if gross_rate <= 0 or min_margin_floor_pct >= 100.0:
        return 0.0
    denominator = gross_rate * (1.0 - (min_margin_floor_pct / 100.0))
    if denominator <= 0:
        return 0.0
    max_discount = 100.0 * (1.0 - (taxable_cost / denominator))
    return _round2(min(99.99, max(0.0, max_discount)))


def _lookup_vendor_card_landed_cost(
    db: Session,
    partner: DeliveryPartner,
    country: str,
    chargeable_weight: float,
    *,
    postal_code: Optional[str],
    origin_country: Optional[str] = None,
    is_document: bool,
    service_hint: Optional[str],
    category: str,
    zone_rules: Dict[Tuple[str, str], PartnerZoneRule],
    partners_by_code: Dict[str, DeliveryPartner],
    invalid_rate_partners: Optional[set] = None,
) -> Optional[Dict[str, Any]]:
    """Query DeliveryPartner rate-card cost + vendor-side surcharges if configured."""
    reference_cost: Optional[float] = None
    if partner.pricing_mode == "DERIVED":
        ref_code = (partner.derived_reference or "DHL").upper()
        ref_partner = partners_by_code.get(ref_code)
        if not ref_partner or not ref_partner.is_active:
            return None
        ref_quote = partner_rate_service.get_partner_quote(
            db,
            ref_partner,
            country,
            chargeable_weight,
            postal_code=postal_code,
            is_document=is_document,
            service=service_hint,
            category=category,
        )
        if not ref_quote:
            return None
        reference_cost = float(ref_quote["base_cost"])

    quote = partner_rate_service.get_partner_quote(
        db,
        partner,
        country,
        chargeable_weight,
        postal_code=postal_code,
        is_document=is_document,
        reference_cost=reference_cost,
        service=service_hint,
        category=category,
    )
    if not quote:
        return None

    zone_str = str(quote.get("zone") or "")
    zone_rule = zone_rules.get((partner.code.upper(), zone_str))

    pct_surcharge = (
        zone_rule.percentage_surcharge
        if zone_rule and zone_rule.percentage_surcharge is not None
        else (partner.percentage_surcharge or 0.0)
    )
    per_kg_surcharge = (
        zone_rule.per_kg_surcharge
        if zone_rule and zone_rule.per_kg_surcharge is not None
        else (partner.per_kg_surcharge or 0.0)
    )
    min_cost = (
        zone_rule.min_cost
        if zone_rule and zone_rule.min_cost is not None
        else (partner.min_cost or 0.0)
    )

    raw_base = float(quote["base_cost"])
    if raw_base <= 0.0 and float(min_cost or 0.0) <= 0.0:
        if invalid_rate_partners is not None:
            invalid_rate_partners.add(partner.code.upper())
        return None

    base_cost = max(raw_base, float(min_cost))
    fuel_amt = _round2(base_cost * (float(partner.fuel_percentage or 0.0) / 100.0))
    covid_amt = _round2(float(partner.covid_surcharge or 0.0))
    awb_amt = _round2(float(partner.awb_fee or 0.0))
    extra_surcharges = _round2(
        covid_amt
        + awb_amt
        + (base_cost * (float(pct_surcharge) / 100.0))
        + (float(per_kg_surcharge) * chargeable_weight)
    )
    landed = _round2(base_cost + fuel_amt + extra_surcharges)

    return {
        "base_cost": _round2(base_cost),
        "fuel_inr": fuel_amt,
        "other_surcharges_inr": extra_surcharges,
        "landed_cost_inr": landed,
        "zone": quote.get("zone"),
        "rate_basis": quote.get("rate_basis"),
        "service": quote.get("service"),
    }


def _build_row_from_option(
    *,
    option: CourierOption,
    partner_code: str,
    country: str,
    postal_code: Optional[str],
    weight_kg: float,
    category: str,
    is_remote_area: bool,
    discount_percentage: float,
    pricing_mode: str,
    config: PricingConfig,
    card_quote: Optional[Dict[str, Any]],
) -> VendorRateComparisonRow:
    customer_total = _round2(option.total)
    customer_gst = _round2(option.gst)
    customer_subtotal_ex_gst = _round2(customer_total - customer_gst)
    customer_gross_rate = _round2(option.protected_price)
    discount_amt = _round2(option.discount_amount)
    engine_taxable = _round2(option.taxable_amount)

    if card_quote:
        effective_vendor_cost = _round2(card_quote["landed_cost_inr"])
        rate_card_source = "PARTNER_RATE_CARD"
        has_card = True
    else:
        effective_vendor_cost = engine_taxable
        rate_card_source = "PRICING_ENGINE_BASE"
        has_card = False

    pickup_payout = partner_rate_service.compute_pickup_payout(
        config,
        option.chargeable_weight,
        customer_total,
    )
    net_profit_vs_effective = _round2(customer_subtotal_ex_gst - effective_vendor_cost)
    net_after_pickup = _round2(net_profit_vs_effective - pickup_payout)
    net_margin_pct = (
        _round2((net_after_pickup / customer_subtotal_ex_gst) * 100.0)
        if customer_subtotal_ex_gst > 0
        else 0.0
    )

    floor_pct = float(config.min_margin_floor_pct or 3.0)
    max_safe_discount = _compute_max_safe_discount_pct(
        gross_rate=customer_gross_rate,
        taxable_cost=engine_taxable,
        min_margin_floor_pct=floor_pct,
    )

    return VendorRateComparisonRow(
        country=country,
        postal_code=postal_code,
        weight_kg=weight_kg,
        chargeable_weight_kg=option.chargeable_weight,
        category=category,
        is_remote_area=is_remote_area,
        partner_code=partner_code,
        courier_name=option.courier_name,
        service_name=option.service_name,
        estimated_days=option.estimated_days,
        pricing_mode=pricing_mode,
        rate_card_source=rate_card_source,
        vendor_rate_card_available=has_card,
        zone=card_quote.get("zone") if card_quote else None,
        rate_basis=card_quote.get("rate_basis") if card_quote else None,
        engine_base_rate_inr=_round2(option.base_rate),
        engine_fuel_surcharge_inr=_round2(option.fuel_surcharge),
        engine_other_surcharges_inr=_round2(option.surcharges),
        engine_taxable_cost_inr=engine_taxable,
        vendor_card_base_cost_inr=card_quote["base_cost"] if card_quote else None,
        vendor_card_fuel_inr=card_quote["fuel_inr"] if card_quote else None,
        vendor_card_surcharges_inr=card_quote["other_surcharges_inr"] if card_quote else None,
        vendor_card_landed_cost_inr=card_quote["landed_cost_inr"] if card_quote else None,
        effective_vendor_cost_inr=effective_vendor_cost,
        customer_gross_rate_inr=customer_gross_rate,
        discount_percentage=_round2(discount_percentage),
        discount_amount_inr=discount_amt,
        customer_gst_inr=customer_gst,
        customer_subtotal_ex_gst_inr=customer_subtotal_ex_gst,
        customer_total_incl_gst_inr=customer_total,
        engine_margin_amount_inr=_round2(option.gross_margin_amount),
        engine_margin_pct=_round2(option.gross_margin_percentage),
        pickup_payout_inr=pickup_payout,
        net_profit_vs_effective_cost_inr=net_profit_vs_effective,
        net_contribution_after_pickup_inr=net_after_pickup,
        net_margin_pct=net_margin_pct,
        max_safe_discount_pct=max_safe_discount,
        margin_health_badge=option.margin_health_badge,
        requires_ceo_approval=option.requires_ceo_approval,
        winner_tags=[],
    )


def _tag_group_winners(rows: List[VendorRateComparisonRow]) -> VendorWeightMatrixGroup:
    first = rows[0]
    if len(rows) == 1:
        rows[0].winner_tags = [
            "CHEAPEST_VENDOR_COST",
            "HIGHEST_PROFIT_INR",
            "HIGHEST_MARGIN_PCT",
            "CHEAPEST_CUSTOMER_PRICE",
        ]
        return VendorWeightMatrixGroup(
            country=first.country,
            weight_kg=first.weight_kg,
            category=first.category,
            cheapest_vendor_cost_partner=first.partner_code,
            highest_profit_partner=first.partner_code,
            highest_margin_pct_partner=first.partner_code,
            cheapest_customer_price_partner=first.partner_code,
            profit_spread_inr=0.0,
            rows=rows,
        )

    cheapest_cost = min(rows, key=lambda r: (r.effective_vendor_cost_inr, r.partner_code))
    best_profit = max(rows, key=lambda r: (r.net_contribution_after_pickup_inr, -len(r.partner_code), r.partner_code))
    best_margin = max(rows, key=lambda r: (r.net_margin_pct, -len(r.partner_code), r.partner_code))
    cheapest_customer = min(rows, key=lambda r: (r.customer_total_incl_gst_inr, r.partner_code))
    worst_profit = min(rows, key=lambda r: (r.net_contribution_after_pickup_inr, r.partner_code))

    for row in rows:
        tags: List[str] = []
        if row.effective_vendor_cost_inr == cheapest_cost.effective_vendor_cost_inr:
            tags.append("CHEAPEST_VENDOR_COST")
        if row.net_contribution_after_pickup_inr == best_profit.net_contribution_after_pickup_inr:
            tags.append("HIGHEST_PROFIT_INR")
        if row.net_margin_pct == best_margin.net_margin_pct:
            tags.append("HIGHEST_MARGIN_PCT")
        if row.customer_total_incl_gst_inr == cheapest_customer.customer_total_incl_gst_inr:
            tags.append("CHEAPEST_CUSTOMER_PRICE")
        row.winner_tags = tags

    spread = _round2(best_profit.net_contribution_after_pickup_inr - worst_profit.net_contribution_after_pickup_inr)
    return VendorWeightMatrixGroup(
        country=first.country,
        weight_kg=first.weight_kg,
        category=first.category,
        cheapest_vendor_cost_partner=cheapest_cost.partner_code,
        highest_profit_partner=best_profit.partner_code,
        highest_margin_pct_partner=best_margin.partner_code,
        cheapest_customer_price_partner=cheapest_customer.partner_code,
        profit_spread_inr=spread,
        rows=rows,
    )


def _simulate_vendor_matrix(
    db: Session,
    *,
    origin_country: Optional[str] = None,
    origin_postal_code: Optional[str] = None,
    countries: List[str],
    postal_code: Optional[str],
    weights_kg: List[float],
    category: str,
    discount_percentage: float,
    partner_filter: Optional[set],
    config: PricingConfig,
    partners: List[DeliveryPartner],
    partners_by_code: Dict[str, DeliveryPartner],
    alias_to_code: Dict[str, str],
    zone_rules: Dict[Tuple[str, str], PartnerZoneRule],
) -> Tuple[List[VendorWeightMatrixGroup], List[VendorRateComparisonRow], List[str], set]:
    from app.core.country_registry import eligible_couriers_for_lane, get_country_code

    ro_db = _ReadOnlySessionProxy(db, config)
    is_doc = category.strip().upper() == "DOC"
    req_category = "Documents" if is_doc else "General"
    groups: List[VendorWeightMatrixGroup] = []
    all_rows: List[VendorRateComparisonRow] = []
    unserviceable_countries: List[str] = []
    invalid_rate_partners: set = set()

    for country in countries:
        country_had_rows = False
        for weight in weights_kg:
            req = PricingRequest(
                origin_country=origin_country,
                origin_postal_code=origin_postal_code,
                destination_country=country,
                destination_postal_code=postal_code,
                actual_weight=weight,
                category=req_category,
                is_document=is_doc,
                discount_percentage=discount_percentage,
            )
            pricing_res = calculate_pricing(req, ro_db)
            if not getattr(pricing_res, "route_supported", True):
                continue
            orig_code = (
                getattr(pricing_res, "origin_country_code", None)
                or get_country_code(origin_country or "IN")
                or "IN"
            )
            dest_code = (
                getattr(pricing_res, "destination_country_code", None)
                or get_country_code(country)
                or ""
            )
            allowed_codes = {
                c.upper() for c in eligible_couriers_for_lane(orig_code, dest_code)
            }
            group_rows: List[VendorRateComparisonRow] = []
            seen_codes: set = set()

            for option in pricing_res.options:
                code = _resolve_code_from_map(option.courier_name, alias_to_code) or (
                    (option.courier_name or "").strip().upper().replace(" ", "_") or "UNKNOWN"
                )
                partner_obj = partners_by_code.get(code)
                # Respect DeliveryPartner.is_active == False strictly
                if partner_obj is not None and not partner_obj.is_active:
                    seen_codes.add(code)
                    continue
                if partner_filter and code not in partner_filter:
                    continue
                card_quote = None
                if partner_obj:
                    card_quote = _lookup_vendor_card_landed_cost(
                        ro_db,
                        partner_obj,
                        country,
                        pricing_res.chargeable_weight,
                        postal_code=postal_code,
                        origin_country=origin_country,
                        is_document=is_doc,
                        service_hint=option.service_name,
                        category=category.strip().upper(),
                        zone_rules=zone_rules,
                        partners_by_code=partners_by_code,
                        invalid_rate_partners=invalid_rate_partners,
                    )
                    if code in invalid_rate_partners and card_quote is None:
                        continue
                mode = partner_obj.pricing_mode if partner_obj else "PRICING_ENGINE"
                row = _build_row_from_option(
                    option=option,
                    partner_code=code,
                    country=country,
                    postal_code=postal_code,
                    weight_kg=weight,
                    category=category.strip().upper(),
                    is_remote_area=pricing_res.is_remote,
                    discount_percentage=discount_percentage,
                    pricing_mode=mode,
                    config=config,
                    card_quote=card_quote,
                )
                group_rows.append(row)
                seen_codes.add(code)

            # Include active DeliveryPartner rows with imported rate cards not emitted by calculate_pricing
            for partner_obj in partners:
                if not partner_obj.is_active:
                    continue
                code = partner_obj.code.upper()
                if code in seen_codes:
                    continue
                if origin_country and (pricing_res.origin_country_code or "IN") != "IN" and code == "ATLANTIC":
                    continue
                if partner_filter and code not in partner_filter:
                    continue
                card_quote = _lookup_vendor_card_landed_cost(
                    ro_db,
                    partner_obj,
                    country,
                    pricing_res.chargeable_weight,
                    postal_code=postal_code,
                    origin_country=origin_country,
                    is_document=is_doc,
                    service_hint=partner_obj.default_service,
                    category=category.strip().upper(),
                    zone_rules=zone_rules,
                    partners_by_code=partners_by_code,
                    invalid_rate_partners=invalid_rate_partners,
                )
                if not card_quote:
                    continue
                synthetic_opt = calculate_courier_bill(
                    courier_name=partner_obj.name,
                    service_name=card_quote.get("service") or partner_obj.default_service or f"{partner_obj.name} International",
                    estimated_days=partner_obj.estimated_days or "3-6 Business Days",
                    base_rate=card_quote["base_cost"],
                    chargeable_weight=pricing_res.chargeable_weight,
                    actual_weight=pricing_res.actual_weight,
                    volumetric_weight=pricing_res.volumetric_weight,
                    fuel_percent=float(partner_obj.fuel_percentage or 0.0),
                    covid_base=float(partner_obj.covid_surcharge or 0.0),
                    awb_charge=float(partner_obj.awb_fee or 0.0),
                    remote_area_surcharge=pricing_res.remote_area_surcharge,
                    req=req,
                    config=config,
                    rate_per_kg=_round2(card_quote["base_cost"] / pricing_res.chargeable_weight)
                    if pricing_res.chargeable_weight > 0
                    else 0.0,
                    integration_mode="rate_card",
                )
                row = _build_row_from_option(
                    option=synthetic_opt,
                    partner_code=code,
                    country=country,
                    postal_code=postal_code,
                    weight_kg=weight,
                    category=category.strip().upper(),
                    is_remote_area=pricing_res.is_remote,
                    discount_percentage=discount_percentage,
                    pricing_mode=f"{partner_obj.pricing_mode}_CARD_ONLY",
                    config=config,
                    card_quote=card_quote,
                )
                group_rows.append(row)

            if group_rows:
                country_had_rows = True
                group = _tag_group_winners(group_rows)
                groups.append(group)
                all_rows.extend(group_rows)

        if not country_had_rows:
            unserviceable_countries.append(country)

    return groups, all_rows, unserviceable_countries, invalid_rate_partners


def _bill_has_itemized_awbs(bill: VendorBill) -> bool:
    if not bill.awb_list:
        return False
    try:
        parsed = json.loads(bill.awb_list)
    except (TypeError, ValueError):
        return False
    return isinstance(parsed, list) and any(
        isinstance(item, dict) and ("billed_cost" in item or "billed_weight" in item)
        for item in parsed
    )


def _compute_realized_vendor_pnl(
    db: Session,
    *,
    tenant_id: int,
    period_start: datetime.date,
    period_end: datetime.date,
    partner_filter: Optional[set],
    partners_by_code: Dict[str, DeliveryPartner],
    alias_to_code: Dict[str, str],
) -> Tuple[List[RealizedVendorPnlRow], bool, bool, bool, int, List[str]]:
    start_dt = datetime.datetime.combine(period_start, datetime.time.min)
    end_dt = datetime.datetime.combine(period_end, datetime.time.max)

    shipments = (
        db.query(Shipment)
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.status != "cancelled",
            or_(Shipment.payment_status.is_(None), Shipment.payment_status != "refunded"),
            Shipment.created_at >= start_dt,
            Shipment.created_at <= end_dt,
        )
        .all()
    )
    bills = (
        db.query(VendorBill)
        .filter(
            VendorBill.tenant_id == tenant_id,
            or_(VendorBill.payment_status.is_(None), VendorBill.payment_status != "cancelled"),
            VendorBill.bill_date >= period_start,
            VendorBill.bill_date <= period_end,
        )
        .all()
    )

    has_shipments = len(shipments) > 0
    has_vendor_bills = len(bills) > 0
    any_per_awb = any(_bill_has_itemized_awbs(b) for b in bills)
    unresolved_shipment_count = 0
    non_inr_currencies: set = set()

    buckets: Dict[str, Dict[str, Any]] = defaultdict(
        lambda: {
            "shipment_count": 0,
            "delivered_count": 0,
            "rto_count": 0,
            "rev_incl": 0.0,
            "gst": 0.0,
            "est_cost": 0.0,
            "reweight_count": 0,
            "balance_due": 0.0,
            "billed": 0.0,
            "paid": 0.0,
            "bill_balance": 0.0,
            "bill_count": 0,
            "per_awb": False,
        }
    )

    for s in shipments:
        code = _resolve_code_from_map(s.courier_name, alias_to_code)
        if not code:
            unresolved_shipment_count += 1
        key = code or ((s.courier_name or "").strip().upper() or "UNMAPPED")
        if partner_filter and key not in partner_filter:
            continue
        b = buckets[key]
        b["shipment_count"] += 1
        st = (s.status or "").lower()
        if st == "delivered":
            b["delivered_count"] += 1
        elif st == "return_to_origin":
            b["rto_count"] += 1

        total_p = float(s.total_price or 0.0)
        gst_p = float(s.gst or 0.0)
        est_c = float(s.base_price or 0.0) + float(s.fuel_surcharge or 0.0) + float(s.remote_area_surcharge or 0.0)
        b["rev_incl"] += total_p
        b["gst"] += gst_p
        b["est_cost"] += est_c
        b["balance_due"] += max(0.0, float(s.balance_due or 0.0))
        decl_w = float(s.chargeable_weight or s.actual_weight or 0.0)
        if s.verified_scale_weight is not None and decl_w > 0 and float(s.verified_scale_weight) > decl_w:
            b["reweight_count"] += 1

    for bill in bills:
        cur = (bill.currency or "INR").strip().upper()
        if cur != "INR":
            non_inr_currencies.add(cur)
        code = _resolve_code_from_map(bill.vendor_code, alias_to_code)
        key = code or ((bill.vendor_code or "").strip().upper() or "UNMAPPED")
        if partner_filter and key not in partner_filter:
            continue
        b = buckets[key]
        b["bill_count"] += 1
        if cur == "INR":
            b["billed"] += float(bill.total_amount or 0.0)
            b["paid"] += float(bill.paid_amount or 0.0)
            b["bill_balance"] += float(bill.balance_amount or 0.0)
        if _bill_has_itemized_awbs(bill):
            b["per_awb"] = True

    rows: List[RealizedVendorPnlRow] = []
    for code, data in sorted(buckets.items()):
        rev_incl = _round2(data["rev_incl"])
        gst_tot = _round2(data["gst"])
        rev_ex_gst = _round2(max(0.0, rev_incl - gst_tot))
        est_cost = _round2(data["est_cost"])
        billed = _round2(data["billed"])
        realized_profit = _round2(rev_ex_gst - est_cost)
        realized_margin_pct = _round2((realized_profit / rev_ex_gst) * 100.0) if rev_ex_gst > 0 else 0.0
        partner_obj = partners_by_code.get(code)
        rows.append(
            RealizedVendorPnlRow(
                vendor_code=code,
                vendor_name=partner_obj.name if partner_obj else code,
                shipment_count=data["shipment_count"],
                delivered_count=data["delivered_count"],
                rto_count=data["rto_count"],
                total_customer_revenue_incl_gst_inr=rev_incl,
                total_customer_revenue_ex_gst_inr=rev_ex_gst,
                total_gst_inr=gst_tot,
                estimated_vendor_cost_inr=est_cost,
                actual_vendor_billed_inr=billed,
                actual_vendor_paid_inr=_round2(data["paid"]),
                vendor_bill_balance_inr=_round2(data["bill_balance"]),
                vendor_bill_count=data["bill_count"],
                bill_variance_inr=_round2(billed - est_cost) if billed > 0 else 0.0,
                reweight_leakage_count=data["reweight_count"],
                uncollected_balance_due_inr=_round2(data["balance_due"]),
                realized_gross_profit_inr=realized_profit,
                realized_margin_pct=realized_margin_pct,
                per_awb_reconciliation_available=data["per_awb"],
            )
        )
    return rows, has_shipments, has_vendor_bills, any_per_awb, unresolved_shipment_count, sorted(non_inr_currencies)


def _build_diagnostics_and_recommendations(
    db: Session,
    *,
    partners: List[DeliveryPartner],
    groups: List[VendorWeightMatrixGroup],
    rows: List[VendorRateComparisonRow],
    realized_pnl: List[RealizedVendorPnlRow],
    per_awb_reconciliation_available: bool,
    unserviceable_countries: List[str],
    invalid_rate_partners: set,
    unresolved_shipment_count: int,
    non_inr_currencies: List[str],
) -> Tuple[List[VendorConfigDiagnostic], List[str]]:
    diagnostics: List[VendorConfigDiagnostic] = []
    recommendations: List[str] = []
    now = datetime.datetime.utcnow()

    expired_counts_rows = (
        db.query(PartnerRateSlab.partner_code, func.count(PartnerRateSlab.id))
        .filter(
            PartnerRateSlab.is_active.is_(True),
            PartnerRateSlab.effective_to.isnot(None),
            PartnerRateSlab.effective_to < now,
        )
        .group_by(PartnerRateSlab.partner_code)
        .all()
    )
    expired_by_code = {str(code).upper(): int(cnt) for code, cnt in expired_counts_rows}

    for p in partners:
        code_u = p.code.upper()
        if p.is_active and p.pricing_mode == "DERIVED":
            diagnostics.append(
                VendorConfigDiagnostic(
                    partner_code=p.code,
                    severity="info",
                    code="DERIVED_MODE",
                    message=(
                        f"{p.name} uses DERIVED pricing ({p.derived_multiplier or 1.0:.2f}x of "
                        f"{p.derived_reference or 'DHL'}) rather than an imported vendor rate card."
                    ),
                )
            )
        if p.is_active and p.margin_percentage is not None and p.margin_percentage < 5.0 and (p.margin_flat_inr or 0.0) == 0.0:
            diagnostics.append(
                VendorConfigDiagnostic(
                    partner_code=p.code,
                    severity="warning",
                    code="LOW_MARGIN_RULE",
                    message=f"{p.name} has a configured partner margin of {p.margin_percentage:.1f}% with no flat INR buffer.",
                )
            )
        expired_count = expired_by_code.get(code_u, 0)
        if expired_count > 0:
            diagnostics.append(
                VendorConfigDiagnostic(
                    partner_code=p.code,
                    severity="warning",
                    code="EXPIRED_SLAB",
                    message=f"{p.name} has {expired_count} active rate slab(s) past effective_to expiry.",
                )
            )

    for bad_code in sorted(invalid_rate_partners):
        diagnostics.append(
            VendorConfigDiagnostic(
                partner_code=bad_code,
                severity="warning",
                code="INVALID_VENDOR_RATE",
                message=f"{bad_code} returned a <= INR 0 base rate slab and was excluded to prevent false zero-cost margin calculations.",
            )
        )

    for bad_country in unserviceable_countries:
        diagnostics.append(
            VendorConfigDiagnostic(
                partner_code="ALL",
                severity="warning",
                code="UNSERVICEABLE_LANE",
                message=f"No serviceable vendor rates found for destination '{bad_country}'.",
            )
        )

    if unresolved_shipment_count > 0:
        diagnostics.append(
            VendorConfigDiagnostic(
                partner_code="UNMAPPED",
                severity="warning",
                code="UNRESOLVED_CARRIER",
                message=f"{unresolved_shipment_count} shipment(s) have courier names that did not map to a canonical DeliveryPartner code.",
            )
        )

    if non_inr_currencies:
        diagnostics.append(
            VendorConfigDiagnostic(
                partner_code="ALL",
                severity="warning",
                code="NON_INR_VENDOR_BILL",
                message=f"VendorBill row(s) in non-INR currency ({', '.join(non_inr_currencies)}) were excluded from INR totals to prevent un-converted currency mixing.",
            )
        )

    total_uncollected = sum(r.uncollected_balance_due_inr for r in realized_pnl)
    if total_uncollected > 0:
        diagnostics.append(
            VendorConfigDiagnostic(
                partner_code="ALL",
                severity="warning",
                code="UNCOLLECTED_REWEIGHT",
                message=f"INR {total_uncollected:,.2f} in uncollected shipment balance_due from scale/re-weight adjustments.",
            )
        )

    if not per_awb_reconciliation_available:
        diagnostics.append(
            VendorConfigDiagnostic(
                partner_code="ALL",
                severity="info",
                code="PERIOD_LEVEL_BILLS_ONLY",
                message="VendorBill records are aggregated at period level; itemized per-AWB vendor invoice matching is not populated yet.",
            )
        )

    # Top deterministic routing opportunities (largest INR profit spread per lane/weight)
    ranked_groups = sorted((g for g in groups if len(g.rows) >= 2 and g.profit_spread_inr > 0), key=lambda g: g.profit_spread_inr, reverse=True)
    for g in ranked_groups[:5]:
        best = max(g.rows, key=lambda r: r.net_contribution_after_pickup_inr)
        worst = min(g.rows, key=lambda r: r.net_contribution_after_pickup_inr)
        recommendations.append(
            f"For {g.country} ({g.weight_kg:g} kg {g.category}), {best.courier_name} yields INR "
            f"{best.net_contribution_after_pickup_inr:,.2f} net profit ({best.net_margin_pct:.1f}%) — "
            f"INR {g.profit_spread_inr:,.2f} more per shipment than {worst.courier_name}."
        )

    red_rows = [r for r in rows if r.requires_ceo_approval]
    if red_rows:
        recommendations.append(
            f"{len(red_rows)} simulated vendor quote(s) fell below the margin floor at the requested discount and flagged RED_MARGIN_RISK."
        )

    return diagnostics, recommendations


def build_vendor_profit_analysis(
    db: Session,
    *,
    tenant_id: int,
    origin_country: Optional[str] = None,
    origin_postal_code: Optional[str] = None,
    countries: Optional[List[str]] = None,
    postal_code: Optional[str] = None,
    weights_kg: Optional[List[float]] = None,
    category: str = "PARCEL",
    discount_percentage: float = 0.0,
    period_days: int = 30,
    partner_codes: Optional[List[str]] = None,
) -> VendorProfitAnalysisOut:
    """Execute read-only vendor rate comparison and P&L analysis for a tenant."""
    raw_countries = [c.strip() for c in (countries or DEFAULT_BENCHMARK_COUNTRIES) if c and c.strip()]
    seen_c: set = set()
    clean_countries: List[str] = []
    for c in raw_countries:
        if c.lower() not in seen_c:
            seen_c.add(c.lower())
            clean_countries.append(c)
    if not clean_countries:
        clean_countries = list(DEFAULT_BENCHMARK_COUNTRIES)

    clean_weights = sorted({round(float(w), 3) for w in (weights_kg or DEFAULT_BENCHMARK_WEIGHTS_KG) if float(w) > 0})
    if not clean_weights:
        clean_weights = list(DEFAULT_BENCHMARK_WEIGHTS_KG)

    clean_category = "DOC" if (category or "").strip().upper() == "DOC" else "PARCEL"
    partner_filter = {c.strip().upper() for c in partner_codes if c and c.strip()} if partner_codes else None

    period_end = ist_now().date()
    period_start = period_end - datetime.timedelta(days=max(1, period_days))

    config = _get_pricing_config_readonly(db, tenant_id)
    partners = db.query(DeliveryPartner).all()
    partners_by_code, alias_to_code = _build_partner_lookup(partners)
    zone_rules = {
        (r.partner_code.upper(), str(r.zone)): r
        for r in db.query(PartnerZoneRule).all()
    }

    groups, rows, unserviceable_countries, invalid_rate_partners = _simulate_vendor_matrix(
        db,
        origin_country=origin_country.strip() if origin_country else None,
        origin_postal_code=origin_postal_code.strip() if origin_postal_code else None,
        countries=clean_countries,
        postal_code=postal_code.strip() if postal_code else None,
        weights_kg=clean_weights,
        category=clean_category,
        discount_percentage=float(discount_percentage or 0.0),
        partner_filter=partner_filter,
        config=config,
        partners=partners,
        partners_by_code=partners_by_code,
        alias_to_code=alias_to_code,
        zone_rules=zone_rules,
    )

    realized_pnl, has_shipments, has_vendor_bills, per_awb_avail, unresolved_cnt, non_inr_cur = _compute_realized_vendor_pnl(
        db,
        tenant_id=tenant_id,
        period_start=period_start,
        period_end=period_end,
        partner_filter=partner_filter,
        partners_by_code=partners_by_code,
        alias_to_code=alias_to_code,
    )

    diagnostics, recommendations = _build_diagnostics_and_recommendations(
        db,
        partners=partners,
        groups=groups,
        rows=rows,
        realized_pnl=realized_pnl,
        per_awb_reconciliation_available=per_awb_avail,
        unserviceable_countries=unserviceable_countries,
        invalid_rate_partners=invalid_rate_partners,
        unresolved_shipment_count=unresolved_cnt,
        non_inr_currencies=non_inr_cur,
    )

    best_profit_row = max(rows, key=lambda r: (r.net_contribution_after_pickup_inr, r.partner_code)) if rows else None
    best_margin_row = max(rows, key=lambda r: (r.net_margin_pct, r.partner_code)) if rows else None
    lowest_cost_row = min(rows, key=lambda r: (r.effective_vendor_cost_inr, r.partner_code)) if rows else None

    summary = VendorProfitSummaryKPIs(
        simulated_lanes_count=len(groups),
        simulated_options_count=len(rows),
        best_profit_partner=best_profit_row.partner_code if best_profit_row else None,
        best_profit_inr=best_profit_row.net_contribution_after_pickup_inr if best_profit_row else 0.0,
        highest_margin_partner=best_margin_row.partner_code if best_margin_row else None,
        highest_margin_pct=best_margin_row.net_margin_pct if best_margin_row else 0.0,
        lowest_cost_partner=lowest_cost_row.partner_code if lowest_cost_row else None,
        lowest_vendor_cost_inr=lowest_cost_row.effective_vendor_cost_inr if lowest_cost_row else 0.0,
        red_margin_risk_count=sum(1 for r in rows if r.requires_ceo_approval),
        realized_shipments_count=sum(r.shipment_count for r in realized_pnl),
        realized_revenue_incl_gst_inr=_round2(sum(r.total_customer_revenue_incl_gst_inr for r in realized_pnl)),
        realized_estimated_cost_inr=_round2(sum(r.estimated_vendor_cost_inr for r in realized_pnl)),
        realized_gross_profit_inr=_round2(sum(r.realized_gross_profit_inr for r in realized_pnl)),
        realized_vendor_billed_inr=_round2(sum(r.actual_vendor_billed_inr for r in realized_pnl)),
        total_uncollected_reweight_due_inr=_round2(sum(r.uncollected_balance_due_inr for r in realized_pnl)),
    )

    return VendorProfitAnalysisOut(
        filters_applied=VendorProfitFiltersApplied(
            countries=clean_countries,
            postal_code=postal_code,
            weights_kg=clean_weights,
            category=clean_category,
            discount_percentage=_round2(discount_percentage),
            period_days=period_days,
            period_start=period_start,
            period_end=period_end,
            partner_codes=sorted(partner_filter) if partner_filter else None,
        ),
        summary_kpis=summary,
        matrix_groups=groups,
        rows=rows,
        realized_pnl=realized_pnl,
        diagnostics=diagnostics,
        recommendations=recommendations,
        has_shipments=has_shipments,
        has_vendor_bills=has_vendor_bills,
        per_awb_reconciliation_available=per_awb_avail,
        generated_at=ist_now(),
    )


def render_vendor_profit_csv(analysis: VendorProfitAnalysisOut) -> str:
    """Render vendor rate comparison & realized P&L analysis safely to CSV."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "Section",
        "Country",
        "Weight (kg)",
        "Category",
        "Partner Code",
        "Service",
        "Buy Cost Source",
        "Zone",
        "Effective Vendor Cost (INR)",
        "Customer Subtotal Ex-GST (INR)",
        "Customer GST (INR)",
        "Customer Total Incl-GST (INR)",
        "Pickup Payout (INR)",
        "Net Contribution Profit (INR)",
        "Net Margin %",
        "Max Safe Discount %",
        "Margin Health",
        "Winner Tags",
    ])
    for row in analysis.rows:
        writer.writerow([
            "SIMULATION",
            _safe_csv_cell(row.country),
            row.weight_kg,
            _safe_csv_cell(row.category),
            _safe_csv_cell(row.partner_code),
            _safe_csv_cell(row.service_name),
            _safe_csv_cell(row.rate_card_source),
            _safe_csv_cell(row.zone or ""),
            row.effective_vendor_cost_inr,
            row.customer_subtotal_ex_gst_inr,
            row.customer_gst_inr,
            row.customer_total_incl_gst_inr,
            row.pickup_payout_inr,
            row.net_contribution_after_pickup_inr,
            row.net_margin_pct,
            row.max_safe_discount_pct,
            _safe_csv_cell(row.margin_health_badge),
            _safe_csv_cell(", ".join(row.winner_tags)),
        ])

    writer.writerow([])
    writer.writerow([
        "Section",
        "Vendor Code",
        "Vendor Name",
        "Shipments",
        "Delivered",
        "RTO",
        "Revenue Ex-GST (INR)",
        "Revenue Incl-GST (INR)",
        "Estimated Cost (INR)",
        "Vendor Billed Period Total (INR)",
        "Vendor Paid (INR)",
        "Realized Gross Profit (INR)",
        "Realized Margin %",
        "Uncollected Reweight Balance Due (INR)",
        "Per-AWB Recon Available",
    ])
    for pnl in analysis.realized_pnl:
        writer.writerow([
            "REALIZED_PNL",
            _safe_csv_cell(pnl.vendor_code),
            _safe_csv_cell(pnl.vendor_name),
            pnl.shipment_count,
            pnl.delivered_count,
            pnl.rto_count,
            pnl.total_customer_revenue_ex_gst_inr,
            pnl.total_customer_revenue_incl_gst_inr,
            pnl.estimated_vendor_cost_inr,
            pnl.actual_vendor_billed_inr,
            pnl.actual_vendor_paid_inr,
            pnl.realized_gross_profit_inr,
            pnl.realized_margin_pct,
            pnl.uncollected_balance_due_inr,
            pnl.per_awb_reconciliation_available,
        ])
    return buf.getvalue()
