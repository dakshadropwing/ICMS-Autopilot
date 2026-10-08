import os

file_path = 'apps/admin/src/app/(portal)/components/finance/FinanceDashboardSection.tsx'
with open(file_path, 'r', encoding='utf-8') as f:
    content = f.read()

# Make a series of replacements to upgrade the UI

# 1. Update the top level div (just to be safe)
content = content.replace('className="max-w-[1400px] mx-auto flex flex-col gap-8 animate-in fade-in slide-in-from-bottom-4 duration-700"', 'className="crm-smooth max-w-[1440px] mx-auto flex flex-col gap-6 sm:-m-4 lg:-m-8 pb-16 animate-in fade-in duration-300"')

# 2. Fix the KPI stats grid
content = content.replace('<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">', '<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">')

# Replace the generic stat cards with premium ones
content = content.replace('stat-card stat-card--brand', 'relative p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-hover)] transition-colors overflow-hidden group')
content = content.replace('stat-card stat-card--amber', 'relative p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-hover)] transition-colors overflow-hidden group')
content = content.replace('stat-card stat-card--emerald', 'relative p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-hover)] transition-colors overflow-hidden group')
content = content.replace('stat-card stat-card--rose', 'relative p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-hover)] transition-colors overflow-hidden group')

# Update icon wrappers
content = content.replace('bg-brand-100 text-brand-600', 'bg-[var(--bg-card)] border border-[var(--border-default)] text-[var(--text-primary)] shadow-sm')
content = content.replace('bg-amber-100 text-amber-600', 'bg-[var(--bg-card)] border border-[var(--border-default)] text-amber-600 shadow-sm')
content = content.replace('bg-emerald-100 text-emerald-600', 'bg-[var(--bg-card)] border border-[var(--border-default)] text-emerald-600 shadow-sm')
content = content.replace('bg-rose-100 text-rose-600', 'bg-[var(--bg-card)] border border-[var(--border-default)] text-rose-600 shadow-sm')

# Typography improvements for KPIs
content = content.replace('text-2xl font-black', 'text-2xl font-bold tracking-tight text-[var(--text-primary)] tabular-nums mt-1')
content = content.replace('uppercase tracking-wider', 'uppercase tracking-widest')

# Fix cards
content = content.replace('card p-6 border border-slate-100', 'p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-sm')
content = content.replace('table-card overflow-x-auto', 'overflow-x-auto rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)]')

# Typography for sections
content = content.replace('text-sm font-black uppercase tracking-wide', 'text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]')

# Badges
content = content.replace('badge ${inv.status === \'paid\' ? \'bg-emerald-100 text-emerald-700\' : \'bg-[var(--brand-light)] text-[var(--brand-hover)]\'}', 
                          'inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border ${inv.status === \'paid\' ? \'bg-emerald-500/10 text-emerald-700 border-emerald-500/20 dark:text-emerald-400\' : \'bg-amber-500/10 text-amber-700 border-amber-500/20 dark:text-amber-400\'}')

# Alert card
content = content.replace('card p-6 border border-rose-100 bg-rose-50/30', 'p-6 rounded-2xl bg-rose-500/5 border border-rose-500/20')
content = content.replace('text-[10px] font-bold uppercase px-3 py-1.5 bg-rose-100 text-rose-700 rounded-lg hover:bg-rose-200', 'text-[11px] font-semibold uppercase px-3 py-1 bg-[var(--bg-card)] border border-rose-500/20 text-rose-600 rounded-md hover:bg-rose-50')

# Table rows
content = content.replace('hover:bg-[var(--bg-surface)]/50', 'hover:bg-[var(--bg-hover)]')

with open(file_path, 'w', encoding='utf-8') as f:
    f.write(content)

print("FinanceDashboardSection redesigned.")
