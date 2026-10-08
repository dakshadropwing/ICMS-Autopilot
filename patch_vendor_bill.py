import re

with open("backend/app/services/vendor_bill_service.py", "r") as f:
    c = f.read()

c = c.replace("def list_vendor_bills(", "def list_vendor_bills(\n    hub_id: Optional[int] = None,")
c = c.replace("query = db.query(VendorBill).filter(VendorBill.tenant_id == tenant_id)", "query = db.query(VendorBill).filter(VendorBill.tenant_id == tenant_id)\n    if hub_id:\n        query = query.filter(VendorBill.hub_id == hub_id)")

with open("backend/app/services/vendor_bill_service.py", "w") as f:
    f.write(c)

with open("backend/app/api/vendor_bills.py", "r") as f:
    c = f.read()

c = c.replace("    tenant_id: int = Depends(get_tenant_id),", "    tenant_id: int = Depends(get_tenant_id),\n    hub_id: Optional[int] = Query(default=None),")
c = c.replace("        tenant_id=tenant_id,", "        tenant_id=tenant_id,\n        hub_id=hub_id if current_user.role != 'hub_manager' else current_user.hub_id,")

with open("backend/app/api/vendor_bills.py", "w") as f:
    f.write(c)

