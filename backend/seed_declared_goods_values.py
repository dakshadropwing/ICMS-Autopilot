"""
Seed & Sync Script: Populates realistic Declared Customs Goods Value (Customer Product Value)
and Performa Invoice records for all demo shipments.
"""
import json
import random
from sqlalchemy.orm import Session
from app.database import engine, SessionLocal
from app.models.shipment import Shipment
from app.models.invoice import Invoice
from app.api.admin_invoices import _get_or_create_invoice, num_to_words_inr

SAMPLE_GOODS = [
    [
        {"id": "r1", "box_no": 1, "description": "COTTON APPAREL & READYMADE GARMENTS", "hsn_code": "62044220", "qty": 3.0, "unit": "NOS", "unit_value": 2400.0, "total": 7200.0, "total_value": 7200.0, "igst_rate": 0.0, "igst_amount": 0.0},
        {"id": "r2", "box_no": 1, "description": "HANDLOOM SILK STOLES & SCARVES", "hsn_code": "62141020", "qty": 2.0, "unit": "NOS", "unit_value": 1850.0, "total": 3700.0, "total_value": 3700.0, "igst_rate": 0.0, "igst_amount": 0.0},
    ],
    [
        {"id": "r1", "box_no": 1, "description": "HANDCRAFTED BRASS ARTIFACTS & SOUVENIRS", "hsn_code": "74198030", "qty": 2.0, "unit": "NOS", "unit_value": 4200.0, "total": 8400.0, "total_value": 8400.0, "igst_rate": 0.0, "igst_amount": 0.0},
        {"id": "r2", "box_no": 1, "description": "WOODEN INLAY JEWELLERY BOXES", "hsn_code": "44209010", "qty": 1.0, "unit": "NOS", "unit_value": 2600.0, "total": 2600.0, "total_value": 2600.0, "igst_rate": 0.0, "igst_amount": 0.0},
    ],
    [
        {"id": "r1", "box_no": 1, "description": "ORGANIC ROASTED COFFEE BEANS & SPICE SAMPLES", "hsn_code": "09012190", "qty": 5.0, "unit": "NOS", "unit_value": 950.0, "total": 4750.0, "total_value": 4750.0, "igst_rate": 0.0, "igst_amount": 0.0},
        {"id": "r2", "box_no": 1, "description": "HERBAL AYURVEDIC WELLNESS TEAS", "hsn_code": "21069099", "qty": 4.0, "unit": "NOS", "unit_value": 650.0, "total": 2600.0, "total_value": 2600.0, "igst_rate": 0.0, "igst_amount": 0.0},
    ],
    [
        {"id": "r1", "box_no": 1, "description": "COMMERCIAL PRINTED BOOKS & CATALOGS", "hsn_code": "49019900", "qty": 10.0, "unit": "NOS", "unit_value": 550.0, "total": 5500.0, "total_value": 5500.0, "igst_rate": 0.0, "igst_amount": 0.0},
    ],
    [
        {"id": "r1", "box_no": 1, "description": "ELECTRONIC SENSOR MODULES & IC SAMPLES", "hsn_code": "85423100", "qty": 4.0, "unit": "NOS", "unit_value": 3800.0, "total": 15200.0, "total_value": 15200.0, "igst_rate": 0.0, "igst_amount": 0.0},
        {"id": "r2", "box_no": 1, "description": "TEST BENCH INTERFACE ADAPTERS", "hsn_code": "85366990", "qty": 2.0, "unit": "NOS", "unit_value": 2400.0, "total": 4800.0, "total_value": 4800.0, "igst_rate": 0.0, "igst_amount": 0.0},
    ],
    [
        {"id": "r1", "box_no": 1, "description": "AUTHENTIC INDIAN SPICE BOX (CARDAMOM, CLOVE)", "hsn_code": "09083100", "qty": 3.0, "unit": "NOS", "unit_value": 1600.0, "total": 4800.0, "total_value": 4800.0, "igst_rate": 0.0, "igst_amount": 0.0},
        {"id": "r2", "box_no": 1, "description": "DRIED SAFFRON STRANDS GIFT PACK", "hsn_code": "09102010", "qty": 1.0, "unit": "NOS", "unit_value": 5200.0, "total": 5200.0, "total_value": 5200.0, "igst_rate": 0.0, "igst_amount": 0.0},
    ],
    [
        {"id": "r1", "box_no": 1, "description": "CUSTOM DESIGNED LEATHER WALLETS & BELTS", "hsn_code": "42023120", "qty": 4.0, "unit": "NOS", "unit_value": 2100.0, "total": 8400.0, "total_value": 8400.0, "igst_rate": 0.0, "igst_amount": 0.0},
        {"id": "r2", "box_no": 1, "description": "LEATHER TRAVEL POUCHES", "hsn_code": "42029100", "qty": 2.0, "unit": "NOS", "unit_value": 2800.0, "total": 5600.0, "total_value": 5600.0, "igst_rate": 0.0, "igst_amount": 0.0},
    ],
]


def seed_declared_values():
    db: Session = SessionLocal()
    try:
        shipments = db.query(Shipment).all()
        print(f"Found {len(shipments)} shipments to populate/update with Customer Product Values...")

        updated_count = 0
        for idx, s in enumerate(shipments):
            sample_template = SAMPLE_GOODS[idx % len(SAMPLE_GOODS)]
            total_prod_val = round(sum(r["total"] for r in sample_template), 2)
            desc_str = ", ".join(r["description"] for r in sample_template)

            # Update shipment declared value (distinct from total_price)
            s.declared_value = total_prod_val
            s.customer_product_value = total_prod_val
            s.item_description = json.dumps(sample_template)

            # Ensure freight total_price is distinct
            if not s.total_price or s.total_price <= 0:
                s.base_price = round(max(0.5, s.actual_weight) * 950.0, 2)
                s.gst = round(s.base_price * 0.18, 2)
                s.total_price = round(s.base_price + s.gst, 2)

            # Create or update invoice
            inv = db.query(Invoice).filter(Invoice.shipment_id == s.id).first()
            if not inv:
                inv = Invoice(
                    tenant_id=s.tenant_id or 1,
                    shipment_id=s.id,
                    invoice_number=s.invoice_number or f"INV-2608-{1000 + s.id}",
                    status="confirmed" if (idx % 3 == 0) else "draft",
                    shipper_name=s.sender_name or "Sender",
                    shipper_address=s.sender_address or "Chennai, Tamil Nadu, India",
                    shipper_phone=s.sender_phone or "+91 98765 43210",
                    consignee_name=s.receiver_name or "Receiver",
                    consignee_address=s.receiver_address or f"{s.receiver_city}, {s.receiver_country}",
                    consignee_phone=s.receiver_phone or "+1 555 0199",
                    final_destination=s.receiver_country or "INTERNATIONAL",
                    total_weight=s.actual_weight or 1.0,
                    no_of_boxes=1,
                    items_json=json.dumps(sample_template),
                    grand_total=total_prod_val,
                    amount_in_words=f"INR {num_to_words_inr(total_prod_val)} ONLY",
                    declaration_statement="I/We hereby declare that the information provided in this invoice is true and correct and that the contents of this shipment are as stated above.",
                )
                db.add(inv)
            else:
                inv.items_json = json.dumps(sample_template)
                inv.grand_total = total_prod_val
                inv.amount_in_words = f"INR {num_to_words_inr(total_prod_val)} ONLY"

            updated_count += 1

        db.commit()
        print(f"Successfully updated {updated_count} shipments and invoices with realistic Customer Product Values!")
    finally:
        db.close()


if __name__ == "__main__":
    seed_declared_values()
