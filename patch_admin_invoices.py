import re

with open("backend/app/api/admin_invoices.py", "r") as f:
    c = f.read()

# Replace _get_or_create_invoice body
old_func_regex = re.compile(r"def _get_or_create_invoice.*?def _to_detail_out", re.DOTALL)

new_func = """def _get_or_create_invoice(shipment: Shipment, db: Session, tenant_id: int) -> Invoice:
    \"\"\"Find existing Invoice for shipment or initialize a draft record from shipment data.\"\"\"
    inv = db.query(Invoice).filter(Invoice.shipment_id == shipment.id).first()
    if inv:
        return inv

    # Derive Shipping Charge rows from shipment pricing fields
    base_price = getattr(shipment, "base_price", 0.0) or 0.0
    fuel_surcharge = getattr(shipment, "fuel_surcharge", 0.0) or 0.0
    remote_area_surcharge = getattr(shipment, "remote_area_surcharge", 0.0) or 0.0
    medicine_surcharge = getattr(shipment, "medicine_surcharge", 0.0) or 0.0
    electronics_surcharge = getattr(shipment, "electronics_surcharge", 0.0) or 0.0
    
    rows = []
    
    # 1. Base Freight Charge
    if base_price > 0:
        rows.append({
            "id": "r_base",
            "description": f"Freight Charge ({shipment.sender_city or 'Origin'} to {shipment.receiver_city or 'Destination'})",
            "hsn_code": "996812", 
            "qty": 1.0,
            "unit_value": base_price,
            "total": base_price,
            "igst_rate": 18.0,
            "igst_amount": round(base_price * 0.18, 2)
        })
    elif shipment.total_price:
        # Fallback if base_price is not set but total_price is
        rows.append({
            "id": "r_base",
            "description": f"Freight Charge ({shipment.sender_city or 'Origin'} to {shipment.receiver_city or 'Destination'})",
            "hsn_code": "996812", 
            "qty": 1.0,
            "unit_value": shipment.total_price,
            "total": shipment.total_price,
            "igst_rate": 0.0,
            "igst_amount": 0.0
        })
    
    # 2. Fuel Surcharge
    if fuel_surcharge > 0:
        rows.append({
            "id": "r_fuel",
            "description": "Fuel Surcharge",
            "hsn_code": "996812",
            "qty": 1.0,
            "unit_value": fuel_surcharge,
            "total": fuel_surcharge,
            "igst_rate": 18.0,
            "igst_amount": round(fuel_surcharge * 0.18, 2)
        })

    # 3. Remote Area
    if remote_area_surcharge > 0:
        rows.append({
            "id": "r_remote",
            "description": "Remote Area Surcharge",
            "hsn_code": "996812",
            "qty": 1.0,
            "unit_value": remote_area_surcharge,
            "total": remote_area_surcharge,
            "igst_rate": 18.0,
            "igst_amount": round(remote_area_surcharge * 0.18, 2)
        })

    # 4. Medicine Surcharge
    if medicine_surcharge > 0:
        rows.append({
            "id": "r_med",
            "description": "Medicine Handling Surcharge",
            "hsn_code": "996812",
            "qty": 1.0,
            "unit_value": medicine_surcharge,
            "total": medicine_surcharge,
            "igst_rate": 18.0,
            "igst_amount": round(medicine_surcharge * 0.18, 2)
        })

    # 5. Electronics Surcharge
    if electronics_surcharge > 0:
        rows.append({
            "id": "r_elec",
            "description": "Electronics Handling Surcharge",
            "hsn_code": "996812",
            "qty": 1.0,
            "unit_value": electronics_surcharge,
            "total": electronics_surcharge,
            "igst_rate": 18.0,
            "igst_amount": round(electronics_surcharge * 0.18, 2)
        })
        
    if not rows:
        rows.append({
            "id": "r_default",
            "description": f"Freight Charge ({shipment.sender_city or 'Origin'} to {shipment.receiver_city or 'Destination'})",
            "hsn_code": "996812", 
            "qty": 1.0,
            "unit_value": 0.0,
            "total": 0.0,
            "igst_rate": 0.0,
            "igst_amount": 0.0
        })

    from app.utils.formatting import num_to_words_inr
    calc_total = round(sum(r["total"] for r in rows), 2)
    words = f"INR {num_to_words_inr(calc_total)} ONLY"
    awb_str = shipment.awb_number or shipment.booking_number
    
    import datetime
    created_dt = shipment.created_at or datetime.datetime.utcnow()
    date_str = created_dt.strftime("%d-%m-%Y")

    # Shipper address
    s_addr_parts = [shipment.sender_address or "", shipment.sender_city or "", shipment.sender_state or ""]
    if shipment.sender_pincode:
        s_addr_parts.append(f"PIN: {shipment.sender_pincode}")
    s_addr_full = ", ".join(p for p in s_addr_parts if p.strip()) or "N/A"

    # Consignee address
    c_addr_parts = [shipment.receiver_address or "", shipment.receiver_city or "", shipment.receiver_state or ""]
    if shipment.receiver_pincode:
        c_addr_parts.append(f"PIN: {shipment.receiver_pincode}")
    c_addr_parts.append(shipment.receiver_country or "")
    c_addr_full = ", ".join(p for p in c_addr_parts if p.strip()) or "N/A"

    # Get KYC ID if available
    kyc_id_number = "ON FILE"
    if shipment.customer_id:
        from app.models.kyc import KYCDocument
        kyc = db.query(KYCDocument).filter(
            KYCDocument.user_id == shipment.customer_id,
            KYCDocument.status == "approved"
        ).first()
        if kyc:
            kyc_id_number = f"VERIFIED ({kyc.doc_type.upper()})"

    import json
    inv = Invoice(
        tenant_id=tenant_id,
        shipment_id=shipment.id,
        invoice_number=shipment.invoice_number or f"INV-{shipment.booking_number}",
        invoice_date=created_dt.date() if isinstance(created_dt, datetime.datetime) else datetime.date.today(),
        status="draft",
        shipper_name=shipment.sender_name or "SHIPPER",
        shipper_address=s_addr_full,
        shipper_phone=shipment.sender_phone,
        shipper_aadhar=kyc_id_number,
        consignee_name=shipment.receiver_name or "CONSIGNEE",
        consignee_address=c_addr_full,
        consignee_phone=shipment.receiver_phone,
        date_of_invoice=date_str,
        airwaybill_no=awb_str,
        country_of_origin="India",
        final_destination=(shipment.receiver_country or "INTERNATIONAL").upper(),
        no_of_boxes=getattr(shipment, "pieces", None) or 1,
        total_weight=float(shipment.chargeable_weight or shipment.actual_weight or 1.0),
        items_json=json.dumps(rows),
        grand_total=calc_total,
        amount_in_words=words,
        currency="INR",
        declaration_statement="I/We hereby declare that the information provided in this invoice is true and correct and that the contents of this shipment are as stated above.",
        signature_label=f"For, {(shipment.sender_name or 'Shipper').upper()}",
    )
    db.add(inv)
    db.commit()
    db.refresh(inv)
    return inv


def _to_detail_out"""

c = old_func_regex.sub(new_func, c)

with open("backend/app/api/admin_invoices.py", "w") as f:
    f.write(c)

