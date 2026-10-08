import os

file_path = 'apps/admin/src/app/(portal)/vendor-bills/page.tsx'
with open(file_path, 'r', encoding='utf-8') as f:
    content = f.read()

# Update main wrapper
content = content.replace(
    'className="max-w-[1400px] mx-auto flex flex-col gap-8 animate-in fade-in slide-in-from-bottom-4 duration-700 pb-16"',
    'className="crm-smooth flex flex-col gap-6 sm:-m-4 lg:-m-8 pb-16 animate-in fade-in duration-300"'
)

# Replace table class
content = content.replace('<table className="w-full text-left text-sm whitespace-nowrap">', '<table className="w-full text-left text-sm whitespace-nowrap">')
content = content.replace('bg-white border border-[var(--border-default)] rounded-xl shadow-sm', 'bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl shadow-sm')

# Replace badges
content = content.replace('bg-emerald-100 text-emerald-800 border border-emerald-300', 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20 dark:text-emerald-400')
content = content.replace('bg-blue-100 text-blue-800 border border-blue-300', 'bg-sky-500/10 text-sky-700 border-sky-500/20 dark:text-sky-400')
content = content.replace('bg-red-100 text-red-800 border border-red-300', 'bg-rose-500/10 text-rose-700 border-rose-500/20 dark:text-rose-400')
content = content.replace('bg-amber-100 text-amber-800 border border-amber-300', 'bg-amber-500/10 text-amber-700 border-amber-500/20 dark:text-amber-400')

# Card headers
content = content.replace('bg-[var(--bg-surface-hover)] border-y border-[var(--border-default)]', 'bg-[var(--bg-surface-hover)] border-y border-[var(--border-default)]')

# Typography for stats
content = content.replace('text-2xl font-black text-gray-900', 'text-2xl font-bold tracking-tight text-[var(--text-primary)] tabular-nums mt-1')

# Stat cards
content = content.replace('bg-white rounded-2xl border border-gray-200 p-5 shadow-sm', 'relative p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-hover)] transition-colors overflow-hidden group')

# Update icon backgrounds
content = content.replace('bg-emerald-100 text-emerald-600', 'bg-[var(--bg-card)] border border-[var(--border-default)] text-emerald-600 shadow-sm')
content = content.replace('bg-amber-100 text-amber-600', 'bg-[var(--bg-card)] border border-[var(--border-default)] text-amber-600 shadow-sm')
content = content.replace('bg-blue-100 text-blue-600', 'bg-[var(--bg-card)] border border-[var(--border-default)] text-sky-600 shadow-sm')
content = content.replace('bg-rose-100 text-rose-600', 'bg-[var(--bg-card)] border border-[var(--border-default)] text-rose-600 shadow-sm')

with open(file_path, 'w', encoding='utf-8') as f:
    f.write(content)

print("Vendor bills redesigned.")
