import re

with open('apps/admin/src/app/(portal)/components/DashboardSection.tsx', 'r') as f:
    content = f.read()

# Replace everything from "Secondary stats" up to "Charts row"
pattern = r"      \{/\* ── Secondary stats.*?(?=      \{/\* ── Charts row)"
replacement = """      {/* ── Secondary stats (CRM Style) ─────────── */}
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
      </div>

"""

content = re.sub(pattern, replacement, content, flags=re.DOTALL)

with open('apps/admin/src/app/(portal)/components/DashboardSection.tsx', 'w') as f:
    f.write(content)

print("Fixed syntax")
