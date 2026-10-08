import re

with open('apps/admin/src/app/(portal)/components/DashboardSection.tsx', 'r') as f:
    content = f.read()

old_primary_render = """      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5">
        {primaryStats.map((c, i) => (
          <button
            key={c.label}
            type="button"
            onClick={c.onClick}
            style={{ animationDelay: `${i * 60}ms` }}
            className={`stat-card ${c.tint} text-left cursor-pointer group ${c.active ? 'ring-2 ring-[var(--brand-primary)]' : ''}`}
          >
            {c.active && (
              <div className="absolute top-3 right-3 flex items-center gap-1 bg-[var(--brand-primary)] text-white text-[9px] font-bold px-2 py-0.5 rounded-full">
                <Check size={9} strokeWidth={3} /> Filtered
              </div>
            )}
            <div className="flex items-center gap-4">
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${c.iconBg} group-hover:scale-105 transition-transform`}>
                <c.icon size={20} strokeWidth={2.5} />
              </div>
              <div className="min-w-0">
                <div className="text-2xl font-extrabold text-slate-900 tracking-tight tabular-nums leading-none">{c.value}</div>
                <div className="text-xs font-bold text-slate-500 mt-1.5">{c.label}</div>
              </div>
            </div>
            <div className="text-[11px] text-slate-400 font-medium mt-3 pt-3 border-t border-slate-100">{c.sub}</div>
          </button>
        ))}
      </div>"""

new_primary_render = """      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5">
        {primaryStats.map((c, i) => (
          <button
            key={c.label}
            type="button"
            onClick={c.onClick}
            style={{ animationDelay: `${i * 60}ms` }}
            className={`premium-bezel p-5 text-left cursor-pointer group transition-all duration-300 hover:-translate-y-1 hover:shadow-md flex flex-col justify-between relative ${c.active ? 'ring-2 ring-[var(--brand-primary)] bg-[var(--brand-light)] dark:bg-[var(--brand-primary)]/10' : 'hover:bg-slate-50/50 dark:hover:bg-white/[0.02]'}`}
          >
            {c.active && (
              <div className="absolute top-4 right-4 flex items-center gap-1 bg-[var(--brand-primary)] text-white text-[9px] font-bold px-2 py-0.5 rounded-full shadow-sm">
                <Check size={9} strokeWidth={3} /> Filtered
              </div>
            )}
            <div className="flex items-center justify-between w-full mb-4">
              <span className={`text-[11px] font-bold uppercase tracking-wider ${c.active ? 'text-[var(--brand-primary)]' : 'text-slate-500 dark:text-slate-400'}`}>{c.label}</span>
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${c.iconBg} group-hover:scale-110 transition-transform duration-300 shadow-xs`}>
                <c.icon size={16} strokeWidth={2.5} />
              </div>
            </div>
            <div className="min-w-0 mt-auto">
              <div className="text-3xl font-extrabold text-slate-900 tracking-tight tabular-nums leading-none mb-2">{c.value}</div>
              <div className="text-[11px] text-slate-400 font-medium">{c.sub}</div>
            </div>
          </button>
        ))}
      </div>"""

content = content.replace(old_primary_render, new_primary_render)

old_secondary_render = """      {/* ── Secondary stats — revenue, throughput, headcount ─────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {secondaryStats.map(c => {
          const Comp = c.onClick ? 'button' : 'div';
          return (
            <Comp
              key={c.label}
              type={c.onClick ? 'button' : undefined}
              onClick={c.onClick}
              className={`premium-bezel p-4 flex items-center gap-3 text-left ${c.onClick ? 'cursor-pointer hover:bg-slate-50/60' : ''} ${c.active ? 'ring-2 ring-[var(--brand-primary)]' : ''} transition-colors`}
            >
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${c.iconCls}`}>
                <c.icon size={16} strokeWidth={2.5} />
              </div>
              <div className="min-w-0">
                <div className="text-lg font-extrabold text-slate-900 tabular-nums leading-none truncate">{c.value}</div>
                <div className="text-[10px] font-bold text-slate-500 mt-1 uppercase tracking-wide">{c.label}</div>
                <div className="text-[10px] text-slate-400 font-medium truncate">{c.sub}</div>
              </div>
            </Comp>
          );
        })}
      </div>"""

new_secondary_render = """      {/* ── Secondary stats — revenue, throughput, headcount ─────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {secondaryStats.map(c => {
          const Comp = c.onClick ? 'button' : 'div';
          return (
            <Comp
              key={c.label}
              type={c.onClick ? 'button' : undefined}
              onClick={c.onClick}
              className={`premium-bezel p-4 flex flex-col gap-3 text-left ${c.onClick ? 'cursor-pointer hover:-translate-y-0.5 hover:shadow-sm' : ''} ${c.active ? 'ring-2 ring-[var(--brand-primary)] bg-[var(--brand-light)] dark:bg-[var(--brand-primary)]/10' : 'hover:bg-slate-50/50 dark:hover:bg-white/[0.02]'} transition-all duration-300`}
            >
              <div className="flex items-center gap-2 mb-1">
                <div className={`w-6 h-6 rounded flex items-center justify-center flex-shrink-0 ${c.iconCls} shadow-xs`}>
                  <c.icon size={12} strokeWidth={3} />
                </div>
                <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wide truncate">{c.label}</div>
              </div>
              <div className="min-w-0">
                <div className="text-xl font-extrabold text-slate-900 tabular-nums leading-none truncate mb-1">{c.value}</div>
                <div className="text-[10px] text-slate-400 font-medium truncate">{c.sub}</div>
              </div>
            </Comp>
          );
        })}
      </div>"""

content = content.replace(old_secondary_render, new_secondary_render)

old_charts_wrapper = """      {/* ── Charts row ────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Shipment Status Donut with Filterable Legend */}
        <div className="premium-bezel p-6 sm:p-8 flex flex-col">"""

new_charts_wrapper = """      {/* ── Charts row ────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Shipment Status Donut with Filterable Legend */}
        <div className="premium-bezel p-6 sm:p-8 flex flex-col hover:shadow-md transition-shadow duration-300">"""
        
content = content.replace(old_charts_wrapper, new_charts_wrapper)

with open('apps/admin/src/app/(portal)/components/DashboardSection.tsx', 'w') as f:
    f.write(content)

print("Patched cards successfully")
