"""Phase 1 unit tests for Customer Booking Chatbot slot sequence, validators, and spelling autocorrection."""
import asyncio

from app.customer_ai.autocorrect import (
    autocorrect_city,
    autocorrect_country,
    autocorrect_indian_state,
    autocorrect_item_description,
    autocorrect_street_address,
    check_email_typo_hint,
)
from app.customer_ai.extractor import extract_fields_with_llm_fallback
from app.customer_ai.validation import (
    compute_missing_fields,
    compute_next_chat_slot,
    validate_extracted_updates,
)


def _run(coro):
    return asyncio.run(coro)


def test_autocorrect_safe_text_fields_and_preserves_identifiers():
    city, c_corr = autocorrect_city("Banglore", country="India", field_name="sender.city")
    assert city == "Bengaluru"
    assert c_corr and c_corr["original"] == "Banglore" and c_corr["corrected"] == "Bengaluru"

    state, s_corr = autocorrect_indian_state("Maharastra")
    assert state == "Maharashtra"
    assert s_corr and s_corr["corrected"] == "Maharashtra"

    state2, _ = autocorrect_indian_state("tamilnadu")
    assert state2 == "Tamil Nadu"

    country, co_corr = autocorrect_country("Untied States")
    assert country == "United States"
    assert co_corr and co_corr["corrected"] == "United States"

    addr, a_corr = autocorrect_street_address("42 MG Raod, Appartment 4B", field_name="sender.address_line1")
    assert addr == "42 MG Road, Apartment 4B"
    assert a_corr and "4B" in addr

    desc, d_corr = autocorrect_item_description("clths and documnts")
    assert desc == "clothes and documents"
    assert d_corr

    # Email domain typo yields read-only hint and never mutates the email
    hint = check_email_typo_hint("aarav@gmial.com")
    assert hint == "Did you mean aarav@gmail.com?"


def test_extractor_and_atomic_validation_accepts_partial_and_rejects_invalid(db):
    # Multi-slot turn: valid name + valid email + INVALID short Indian phone
    det = _run(
        extract_fields_with_llm_fallback(
            "My name is Priya Nair, phone 12345, email priya@example.com",
            current_step=1,
            missing_fields=["sender.full_name", "sender.phone", "sender.email"],
            existing_summary={},
        )
    )
    accepted, rejected, prohibited = validate_extracted_updates(
        db,
        tenant_id=1,
        current_pkg={},
        current_sender={},
        current_receiver={},
        current_customs={},
        candidate_updates=det,
    )
    assert not prohibited
    assert accepted["sender_data"]["full_name"] == "Priya Nair"
    assert accepted["sender_data"]["email"] == "priya@example.com"
    assert "phone" not in accepted["sender_data"]
    assert len(rejected) == 1
    assert rejected[0]["field"] == "sender.phone"
    assert "10-digit Indian mobile" in rejected[0]["reason"] or "6, 7, 8, or 9" in rejected[0]["reason"]


def test_strict_rejections_email_typo_zip_domestic_weight_and_prohibited(db):
    # 1. Email typo hint rejected without silent rewrite
    det_email = _run(
        extract_fields_with_llm_fallback(
            "aarav@gmial.com",
            current_step=1,
            missing_fields=["sender.email"],
            existing_summary={},
        )
    )
    acc_e, rej_e, _ = validate_extracted_updates(
        db, tenant_id=1, current_pkg={}, current_sender={}, current_receiver={}, current_customs={},
        candidate_updates=det_email,
    )
    assert "email" not in acc_e["sender_data"]
    assert rej_e and "Did you mean aarav@gmail.com?" in rej_e[0]["reason"]

    # 2. Invalid Indian PIN (012345) & placeholder city ("asdf") rejected cleanly
    det_pin = _run(
        extract_fields_with_llm_fallback(
            "012345",
            current_step=1,
            missing_fields=["sender.pincode"],
            existing_summary={},
        )
    )
    acc_p, rej_p, _ = validate_extracted_updates(
        db, tenant_id=1, current_pkg={}, current_sender={}, current_receiver={}, current_customs={},
        candidate_updates=det_pin,
    )
    assert "pincode" not in acc_p["sender_data"]
    assert rej_p and rej_p[0]["field"] == "sender.pincode"

    det_city = _run(
        extract_fields_with_llm_fallback(
            "asdf",
            current_step=1,
            missing_fields=["sender.city"],
            existing_summary={},
        )
    )
    acc_c, rej_c, _ = validate_extracted_updates(
        db, tenant_id=1, current_pkg={}, current_sender={}, current_receiver={}, current_customs={},
        candidate_updates=det_city,
    )
    assert "city" not in acc_c["sender_data"]
    assert rej_c and rej_c[0]["field"] == "sender.city"

    # 3. US ZIP 00000 and Indian PIN on UK destination rejected
    det_us_zip = _run(
        extract_fields_with_llm_fallback(
            "00000",
            current_step=2,
            missing_fields=["receiver.postal_code"],
            existing_summary={"package": {"destination_country": "United States"}},
        )
    )
    acc_z, rej_z, _ = validate_extracted_updates(
        db, tenant_id=1, current_pkg={"destination_country": "United States"},
        current_sender={}, current_receiver={}, current_customs={},
        candidate_updates=det_us_zip,
    )
    assert "postal_code" not in acc_z["receiver_data"]
    assert rej_z and "00000" in rej_z[0]["reason"]

    # 4. Domestic India destination rejected
    det_dom = _run(
        extract_fields_with_llm_fallback(
            "India",
            current_step=2,
            missing_fields=["package.destination_country"],
            existing_summary={},
        )
    )
    acc_d, rej_d, _ = validate_extracted_updates(
        db, tenant_id=1, current_pkg={"origin_country": "India"},
        current_sender={}, current_receiver={}, current_customs={},
        candidate_updates=det_dom,
    )
    assert "destination_country" not in acc_d["package_data"]
    assert rej_d and rej_d[0]["field"] == "package.destination_country"

    # 5. Weight <= 0 and single box > 30 kg rejected
    for bad_w in ("-2 kg", "45 kg"):
        det_w = _run(
            extract_fields_with_llm_fallback(
                bad_w,
                current_step=3,
                missing_fields=["package.actual_weight"],
                existing_summary={},
            )
        )
        acc_w, rej_w, _ = validate_extracted_updates(
            db, tenant_id=1, current_pkg={}, current_sender={}, current_receiver={}, current_customs={},
            candidate_updates=det_w,
        )
        assert "actual_weight" not in acc_w["package_data"]
        assert rej_w and rej_w[0]["field"] == "package.actual_weight"

    # 6. Misspelled prohibited item ("litium batery") caught and flagged prohibited_blocked=True
    det_proh = _run(
        extract_fields_with_llm_fallback(
            "litium batery",
            current_step=3,
            missing_fields=["package.item_description"],
            existing_summary={"package": {"destination_country": "United Kingdom"}},
        )
    )
    acc_pr, rej_pr, blocked = validate_extracted_updates(
        db, tenant_id=1, current_pkg={"destination_country": "United Kingdom"},
        current_sender={}, current_receiver={}, current_customs={},
        candidate_updates=det_proh,
    )
    assert blocked is True
    assert "item_description" not in acc_pr["package_data"]
    assert rej_pr and rej_pr[0]["field"] == "package.item_description"


def test_receiver_dial_code_validation_and_step_sequence_order(db):
    # Receiver US phone must respect +1 dial code and local digit minimum
    det_bad_rcvp = _run(
        extract_fields_with_llm_fallback(
            "+919876543210",
            current_step=2,
            missing_fields=["receiver.phone"],
            existing_summary={"package": {"destination_country": "United States"}},
        )
    )
    acc_r, rej_r, _ = validate_extracted_updates(
        db, tenant_id=1, current_pkg={"destination_country": "United States"},
        current_sender={}, current_receiver={}, current_customs={},
        candidate_updates=det_bad_rcvp,
    )
    assert "phone" not in acc_r["receiver_data"]
    assert rej_r and "+1" in rej_r[0]["reason"]

    # Verify ordered sequence: Step 1 Sender -> Step 2 Receiver -> Step 3 Package
    missing_empty = compute_missing_fields({}, {}, {}, {})
    assert missing_empty[:7] == [
        "sender.full_name",
        "sender.phone",
        "sender.email",
        "sender.pincode",
        "sender.address_line1",
        "sender.city",
        "sender.state",
    ]
    assert missing_empty[7:14] == [
        "package.destination_country",
        "receiver.full_name",
        "receiver.phone",
        "receiver.address",
        "receiver.city",
        "receiver.state",
        "receiver.postal_code",
    ]
    assert missing_empty[14:] == [
        "package.category",
        "package.item_description",
        "package.actual_weight",
        "package.declared_value",
        "customs.shipment_purpose",
    ]

    # Documents & weight_pending skip declared_value/item_description/actual_weight blockers
    doc_missing = compute_missing_fields(
        {"destination_country": "United States", "category": "Document & Parcels", "weight_pending": True},
        {"full_name": "Aarav Mehta", "phone": "+919876543210", "email": "a@example.com", "pincode": "411001", "address_line1": "42 MG Road", "city": "Pune", "state": "Maharashtra"},
        {"full_name": "John Doe", "phone": "+14155550199", "address": "742 Market Street", "city": "San Francisco", "state": "CA", "postal_code": "94103"},
        {},
    )
    assert doc_missing == []

    # Optional address_line2 slot offered right after address_line1 and skipped cleanly
    nxt = compute_next_chat_slot(
        {},
        {"full_name": "Aarav", "phone": "+919876543210", "email": "a@example.com", "pincode": "411001", "address_line1": "42 MG Road"},
        {},
        {},
    )
    assert nxt == "sender.address_line2"
    nxt_after_skip = compute_next_chat_slot(
        {},
        {"full_name": "Aarav", "phone": "+919876543210", "email": "a@example.com", "pincode": "411001", "address_line1": "42 MG Road", "address_line2_skipped": True},
        {},
        {},
    )
    assert nxt_after_skip == "sender.city"
