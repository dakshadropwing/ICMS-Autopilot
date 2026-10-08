import re
import sys

file_path = 'apps/admin/src/app/(portal)/components/crm/CrmDashboardPanels.tsx'
with open(file_path, 'r') as f:
    content = f.read()

# Replace the operations KPIs with added deltas and sparks
old_kpis = """    {
      key: 'total',
      label: 'Total shipments',
      value: num.format(stats.totalLeads),
      note: `${num.format(0)} new`,
      noteTone: 'sky',
      icon: Users,
      tone: 'sky',
      title: 'View all shipments',
      onClick: () => onNavigate('shipments'),
    },
    {
      key: 'qualified',
      label: 'In transit',
      value: num.format(stats.qualified),
      note: 'Moving',
      noteTone: isBlueTone ? 'indigo' : 'violet',
      icon: Target,
      tone: isBlueTone ? 'indigo' : 'violet',
      title: 'Filter in-transit shipments',
      onClick: () => onNavigate('shipments'),
    },
    {
      key: 'won',
      label: 'Delivered',
      value: num.format(stats.converted),
      note: 'Completed',
      noteTone: 'brand',
      icon: BadgeCheck,
      tone: 'brand',
      title: 'Filter delivered shipments',
      onClick: () => onNavigate('shipments'),
    },
    {
      key: 'followups',
      label: 'Pending',
      value: num.format(stats.followupsOverdue),
      note: 'Awaiting action',
      noteTone: 'amber',
      icon: Bell,
      tone: 'amber',
      title: 'View pending shipments',
      onClick: () => onNavigate('shipments'),
    },
    {
      key: 'revenue',
      label: 'Operations',
      value: '—',
      note: 'All metrics',
      icon: IndianRupee,
      tone: isBlueTone ? 'indigo' : 'brand',
      featured: true,
      title: 'View all operations',
      onClick: () => onNavigate('operations'),
    },"""

new_kpis = """    {
      key: 'total',
      label: 'Total shipments',
      value: num.format(stats.totalLeads),
      note: `${num.format(0)} new`,
      noteTone: 'sky',
      icon: Users,
      tone: 'sky',
      delta: last && prev ? trendDelta(last.leads, prev.leads) : undefined,
      spark: monthly?.map((m) => m.leads),
      sparkTone: 'sky',
      title: 'View all shipments',
      onClick: () => onNavigate('shipments'),
    },
    {
      key: 'qualified',
      label: 'In transit',
      value: num.format(stats.qualified),
      note: 'Moving',
      noteTone: isBlueTone ? 'indigo' : 'violet',
      icon: Target,
      tone: isBlueTone ? 'indigo' : 'violet',
      delta: last && prev ? trendDelta((last as any).inTransit ?? 0, (prev as any).inTransit ?? 0) : undefined,
      spark: monthly?.map((m) => (m as any).inTransit ?? 0),
      title: 'Filter in-transit shipments',
      onClick: () => onNavigate('shipments'),
    },
    {
      key: 'won',
      label: 'Delivered',
      value: num.format(stats.converted),
      note: 'Completed',
      noteTone: 'brand',
      icon: BadgeCheck,
      tone: 'brand',
      delta: last && prev ? trendDelta(last.converted, prev.converted) : undefined,
      spark: monthly?.map((m) => m.converted),
      sparkTone: 'brand',
      title: 'Filter delivered shipments',
      onClick: () => onNavigate('shipments'),
    },
    {
      key: 'followups',
      label: 'Pending',
      value: num.format(stats.followupsOverdue),
      note: 'Awaiting action',
      noteTone: 'amber',
      icon: Bell,
      tone: 'amber',
      delta: last && prev ? trendDelta((last as any).pending ?? 0, (prev as any).pending ?? 0) : undefined,
      spark: monthly?.map((m) => (m as any).pending ?? 0),
      title: 'View pending shipments',
      onClick: () => onNavigate('shipments'),
    },
    {
      key: 'revenue',
      label: 'Operations',
      value: '—',
      note: 'All metrics',
      icon: IndianRupee,
      tone: isBlueTone ? 'indigo' : 'brand',
      featured: true,
      title: 'View all operations',
      onClick: () => onNavigate('operations'),
    },"""

if old_kpis in content:
    content = content.replace(old_kpis, new_kpis)
    with open(file_path, 'w') as f:
        f.write(content)
    print("Updated KpiStrip.")
else:
    print("Could not find old KPIs.")

file2 = 'apps/admin/src/app/(portal)/components/OperationsDashboardSection.tsx'
with open(file2, 'r') as f:
    c2 = f.read()

c2 = c2.replace("value: 0", "value: 0, inTransit: m.inTransit, pending: m.pending")
with open(file2, 'w') as f:
    f.write(c2)
print("Updated OperationsDashboardSection.")

