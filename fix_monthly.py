import re

file_path = 'apps/admin/src/app/(portal)/components/OperationsDashboardSection.tsx'
with open(file_path, 'r') as f:
    content = f.read()

old_code = """  const monthly = useMemo(
    () => (shipments ? buildMonthlyShipments(shipments, 6) : null),
    [shipments]
  );"""

new_code = """  const monthly = useMemo(
    () => (shipments ? buildMonthlyShipments(shipments, 6).map(m => ({
      key: m.month,
      label: m.month,
      leads: m.count,
      converted: m.delivered,
      value: 0
    })) : null),
    [shipments]
  );"""

content = content.replace(old_code, new_code)

with open(file_path, 'w') as f:
    f.write(content)
print("Fixed TS error")
