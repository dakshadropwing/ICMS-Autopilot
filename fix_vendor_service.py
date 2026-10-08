with open("backend/app/services/vendor_bill_service.py", "r") as f:
    lines = f.readlines()

new_lines = []
for line in lines:
    if line.startswith("    hub_id: Optional[int] = None,") and "def list_vendor_bills" in "".join(new_lines[-2:]):
        continue # remove the one before db: Session
    new_lines.append(line)

with open("backend/app/services/vendor_bill_service.py", "w") as f:
    f.writelines(new_lines)

