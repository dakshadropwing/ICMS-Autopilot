import re

with open("backend/app/api/admin_invoices.py", "r") as f:
    c = f.read()

c = re.sub(r"        if calc_total > MAX_PERFORMA_INVOICE_VALUE:.*?desk.\"\s*\),\s*\)", "", c, flags=re.DOTALL)
c = re.sub(r"    elif invoice.grand_total > MAX_PERFORMA_INVOICE_VALUE:.*?limit.\"\s*\)", "", c, flags=re.DOTALL)

with open("backend/app/api/admin_invoices.py", "w") as f:
    f.write(c)

