import re

with open("backend/app/api/vendor_bills.py", "r") as f:
    c = f.read()

# Add CarrierRegistry import if not exists
if "from app.carriers.registry import carrier_registry" not in c:
    c = c.replace(
        "from app.models.vendor_bill import VendorBill, VendorBillPayment",
        "from app.models.vendor_bill import VendorBill, VendorBillPayment\nfrom app.carriers.registry import carrier_registry"
    )

sync_endpoint = """
@router.post("/sync-from-carrier", response_model=VendorBillOut, status_code=status.HTTP_201_CREATED)
def sync_vendor_bill_from_carrier(
    carrier_code: str = Query(..., description="E.g. 'shiprocket'"),
    days: int = Query(7, description="Fetch bills/shipments for the last N days"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "finance")),
):
    \"\"\"
    Connect to a 3PL Carrier (like Shiprocket or Aftership), fetch the total 
    shipping charges for the requested time period, and generate a Vendor Bill.
    \"\"\"
    adapter = carrier_registry.get_adapter(carrier_code)
    if not adapter:
        raise HTTPException(status_code=404, detail=f"Carrier adapter '{carrier_code}' not found.")
        
    caps = adapter.get_capabilities()
    if not getattr(caps, "billing_sync", False):
        raise HTTPException(status_code=400, detail=f"Carrier '{carrier_code}' does not support billing sync.")
        
    try:
        bill_data = adapter.get_billing_summary(days=days)
    except NotImplementedError:
        raise HTTPException(status_code=501, detail="Billing sync not implemented for this carrier.")
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Carrier billing error: {str(e)}")
        
    # Create the Vendor Bill record
    bill = VendorBill(
        tenant_id=current_user.tenant_id,
        vendor_code=bill_data.get("vendor_code", carrier_code.upper()),
        vendor_name=bill_data.get("vendor_name", carrier_code.title()),
        bill_number=bill_data.get("bill_number"),
        bill_date=datetime.date.today(),
        due_date=datetime.date.today() + datetime.timedelta(days=7),
        period_start=datetime.date.today() - datetime.timedelta(days=days),
        period_end=datetime.date.today(),
        currency="INR",
        subtotal=bill_data.get("subtotal", 0.0),
        tax_amount=bill_data.get("tax_amount", 0.0),
        other_charges=0.0,
        total_amount=bill_data.get("total_amount", 0.0),
        paid_amount=0.0,
        balance_amount=bill_data.get("total_amount", 0.0),
        payment_status="unpaid",
        awb_count=bill_data.get("awb_count", 0),
        notes=f"Auto-synced from {carrier_code.title()} for the last {days} days.",
        created_by_user_id=current_user.id
    )
    
    db.add(bill)
    db.commit()
    db.refresh(bill)
    return bill
"""

if "/sync-from-carrier" not in c:
    c = c + "\n" + sync_endpoint

with open("backend/app/api/vendor_bills.py", "w") as f:
    f.write(c)
