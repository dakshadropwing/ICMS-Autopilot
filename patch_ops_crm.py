import re

with open('apps/admin/src/app/(portal)/components/DashboardSection.tsx', 'r') as f:
    content = f.read()

# 1. Add TONES import if not present
if "import { TONES, IconChip }" not in content:
    content = content.replace(
        "import { cn } from '@/lib/utils';",
        "import { cn } from '@/lib/utils';\nimport { TONES, IconChip } from './crm/CrmDashboardPanels';"
    )
    if "import { TONES, IconChip }" not in content:
        # If cn is not there, put it after first import
        content = re.sub(r"(import .*?;\n)", r"\1import { cn } from '@/lib/utils';\nimport { TONES, IconChip } from './crm/CrmDashboardPanels';\n", content, count=1)

# 2. Patch primaryStats definition to include tone
old_primary_def = """  const primaryStats = [
    {
      label: 'Total Shipments',
      value: total,
      sub: 'Click to show all',
      icon: Package,
      tint: 'stat-card--indigo',
      iconBg: 'bg-indigo-50 text-indigo-600',
      onClick: handleClearAllFilters,
      active: colFilters.status === '' && !activeFilterName,
    },"""

new_primary_def = """  const primaryStats = [
    {
      label: 'Total Shipments',
      value: total,
      sub: 'Click to show all',
      icon: Package,
      tone: 'sky',
      onClick: handleClearAllFilters,
      active: colFilters.status === '' && !activeFilterName,
    },"""

content = content.replace(old_primary_def, new_primary_def)

# Patch the rest of primary stats definition
content = re.sub(
    r"label: 'Pending',\n\s*value: pending,\n\s*sub: 'Booked, unassigned',\n\s*icon: Clock,\n\s*tint: '[^']+',\n\s*iconBg: '[^']+',",
    "label: 'Pending',\n      value: pending,\n      sub: 'Booked, unassigned',\n      icon: Clock,\n      tone: 'amber',",
    content
)
content = re.sub(
    r"label: 'In Transit',\n\s*value: inTransit,\n\s*sub: 'Moving toward destination',\n\s*icon: TrendingUp,\n\s*tint: '[^']+',\n\s*iconBg: '[^']+',",
    "label: 'In Transit',\n      value: inTransit,\n      sub: 'Moving toward destination',\n      icon: TrendingUp,\n      tone: 'brand',",
    content
)
content = re.sub(
    r"label: 'Delivered',\n\s*value: delivered,\n\s*sub: 'Proof of delivery captured',\n\s*icon: CheckCircle2,\n\s*tint: '[^']+',\n\s*iconBg: '[^']+',",
    "label: 'Delivered',\n      value: delivered,\n      sub: 'Proof of delivery captured',\n      icon: CheckCircle2,\n      tone: 'emerald',",
    content
)

# Replace emerald tone with brand, since emerald doesn't exist in TONES (it has brand)
content = content.replace("tone: 'emerald',", "tone: 'brand',")


# 3. Patch the UI rendering of primaryStats
old_primary_render = re.search(r'      \{/\* ── Primary KPI row.*?(?=      \{/\* ── Secondary stats)', content, re.DOTALL).group(0)

new_primary_render = """      {/* ── Primary KPI row (CRM Style) ─────────────── */}
      <div className="@container">
        <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)] @5xl:grid-cols-4">
          {primaryStats.map((c, i) => {
            const Icon = c.icon;
            return (
              <li key={c.label} className="bg-[var(--bg-card)]">
                <button
                  type="button"
                  onClick={c.onClick}
                  title={c.sub}
                  className={cn(
                    'flex h-full w-full cursor-pointer flex-col items-stretch px-4 py-4 text-left transition-colors focus-visible:relative focus-visible:z-10',
                    TONES[(c as any).tone as keyof typeof TONES]?.tint || 'bg-slate-50',
                    'hover:brightness-95 dark:hover:brightness-125',
                    c.active ? 'ring-2 ring-[var(--brand-primary)]' : ''
                  )}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                      {c.label}
                    </span>
                    <IconChip icon={Icon} tone={(c as any).tone as any} />
                  </span>
                  <span className="mt-2 flex items-end justify-between gap-2">
                    <span className="text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                      {c.value}
                    </span>
                  </span>
                  <span className="mt-1 text-xs text-[var(--text-muted)]">{c.sub}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>\n"""

content = content.replace(old_primary_render, new_primary_render)

# 4. Patch secondary stats def to use tone
content = re.sub(
    r"icon: DollarSign,\n\s*iconCls: '[^']+',",
    "icon: DollarSign,\n      tone: 'slate',",
    content
)
content = re.sub(
    r"icon: PackageCheck,\n\s*iconCls: '[^']+',",
    "icon: PackageCheck,\n      tone: 'indigo',",
    content
)
content = re.sub(
    r"icon: XCircle,\n\s*iconCls: '[^']+',",
    "icon: XCircle,\n      tone: 'red',",
    content
)
content = re.sub(
    r"icon: Users,\n\s*iconCls: '[^']+',",
    "icon: Users,\n      tone: 'violet',",
    content
)

# 5. Patch secondary stats rendering (CRM style flat grid)
old_secondary_render = re.search(r'      \{/\* ── Secondary stats.*?</div>\n', content, re.DOTALL).group(0)

new_secondary_render = """      {/* ── Secondary stats (CRM Style) ─────────── */}
      <div className="@container">
        <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)] @5xl:grid-cols-4">
          {secondaryStats.map(c => {
            const Comp = c.onClick ? 'button' : 'div';
            const Icon = c.icon;
            return (
              <li key={c.label} className="bg-[var(--bg-card)]">
                <Comp
                  type={c.onClick ? 'button' : undefined}
                  onClick={c.onClick}
                  title={c.sub}
                  className={cn(
                    'flex h-full w-full flex-col items-stretch px-4 py-4 text-left transition-colors focus-visible:relative focus-visible:z-10',
                    c.onClick ? 'cursor-pointer hover:bg-[color-mix(in_srgb,var(--bg-card)_95%,black)] dark:hover:bg-[color-mix(in_srgb,var(--bg-card)_95%,white)]' : '',
                    c.active ? 'ring-2 ring-[var(--brand-primary)]' : ''
                  )}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                      {c.label}
                    </span>
                    <IconChip icon={Icon} tone={(c as any).tone as any} />
                  </span>
                  <span className="mt-2 flex items-end justify-between gap-2">
                    <span className="text-xl font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                      {c.value}
                    </span>
                  </span>
                  <span className="mt-1 text-[10px] text-[var(--text-muted)] truncate">{c.sub}</span>
                </Comp>
              </li>
            );
          })}
        </ul>
      </div>\n"""

content = content.replace(old_secondary_render, new_secondary_render)

with open('apps/admin/src/app/(portal)/components/DashboardSection.tsx', 'w') as f:
    f.write(content)

print("Applied CRM UI theme to Operations dashboard cards")
