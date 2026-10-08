import re

with open("backend/app/carriers/base.py", "r") as f:
    c = f.read()

cap_target = "    health_check: bool = False"
cap_replace = "    health_check: bool = False\n    billing_sync: bool = False"
c = c.replace(cap_target, cap_replace)

method_append = """

    def get_billing_summary(self, days: int = 7) -> dict:
        \"\"\"
        Fetch aggregated billing/invoicing data from the carrier for the last N days.
        Returns a dict: {"bill_number": str, "total_amount": float, "awb_count": int, "tax_amount": float}
        \"\"\"
        raise NotImplementedError
"""
c += method_append

with open("backend/app/carriers/base.py", "w") as f:
    f.write(c)
