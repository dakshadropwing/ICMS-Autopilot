"""Courier options: cheapest first, one set of customer badges, margin pick kept internal."""
from types import SimpleNamespace

from app.services.pricing_service import _rank_options


def option(tier, total, days, carrier="DHL"):
    return SimpleNamespace(
        service_tier=tier, total=total, estimated_days=days, courier_name=carrier,
        rank=None, badges=[], badge=None, is_recommended=False, internal_recommended=False,
    )


def test_options_are_ordered_cheapest_first_not_by_tier():
    express = option("EXPRESS", 4910.63, "3-5 Days")
    standard = option("STANDARD", 5407.23, "4-8 Days")
    economy = option("ECONOMY", 1475.0, "4-7 Days")
    ordered = _rank_options([express, standard, economy])
    assert [o.service_tier for o in ordered] == ["ECONOMY", "EXPRESS", "STANDARD"]
    assert [o.rank for o in ordered] == [1, 2, 3]


def test_best_value_is_the_cheapest_and_fastest_is_the_shortest_transit():
    express = option("EXPRESS", 4910.63, "3-5 Days")
    standard = option("STANDARD", 5407.23, "4-8 Days")
    economy = option("ECONOMY", 1475.0, "4-7 Days")
    ordered = _rank_options([express, standard, economy])
    by_tier = {o.service_tier: o for o in ordered}
    assert by_tier["ECONOMY"].badges == ["Best Value"]
    assert by_tier["EXPRESS"].badges == ["Fastest"]
    assert by_tier["STANDARD"].badges == []
    assert by_tier["ECONOMY"].is_recommended is True
    assert by_tier["EXPRESS"].is_recommended is False


def test_one_option_can_carry_both_badges():
    fast_and_cheap = option("EXPRESS", 1200.0, "2-4 Days")
    slow = option("ECONOMY", 1500.0, "6-9 Days")
    ordered = _rank_options([slow, fast_and_cheap])
    assert ordered[0].badges == ["Best Value", "Fastest"]
    assert ordered[0].badge == "Best Value / Fastest"
    assert ordered[1].badges == []


def test_equal_prices_break_ties_by_transit_then_tier():
    a = option("STANDARD", 2000.0, "5-7 Days")
    b = option("EXPRESS", 2000.0, "3-5 Days")
    ordered = _rank_options([a, b])
    assert ordered[0].service_tier == "EXPRESS"
    assert ordered[0].badges == ["Best Value", "Fastest"]


def test_margin_pick_is_never_a_customer_badge():
    cheap = option("ECONOMY", 1475.0, "4-7 Days")
    cheap.internal_recommended = True
    ordered = _rank_options([cheap, option("EXPRESS", 4910.0, "3-5 Days")])
    assert "Recommended" not in (ordered[0].badge or "")
    assert ordered[0].internal_recommended is True


def test_empty_list_is_returned_unchanged():
    assert _rank_options([]) == []
