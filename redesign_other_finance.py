import os

files = [
    'apps/admin/src/app/(portal)/cash-handover/page.tsx',
    'apps/admin/src/app/(portal)/cash-reconciliation/page.tsx',
    'apps/admin/src/app/(portal)/wallet/page.tsx',
    'apps/admin/src/app/(portal)/my-wallet/page.tsx'
]

for file_path in files:
    with open(file_path, 'r', encoding='utf-8') as f:
        content = f.read()

    # Redesign the badges
    content = content.replace('bg-emerald-100 text-emerald-800', 'bg-emerald-500/10 text-emerald-700 border border-emerald-500/20 dark:text-emerald-400')
    content = content.replace('bg-rose-100 text-rose-800', 'bg-rose-500/10 text-rose-700 border border-rose-500/20 dark:text-rose-400')
    content = content.replace('bg-amber-100 text-amber-800', 'bg-amber-500/10 text-amber-700 border border-amber-500/20 dark:text-amber-400')
    content = content.replace('bg-blue-100 text-blue-800', 'bg-sky-500/10 text-sky-700 border border-sky-500/20 dark:text-sky-400')
    
    # Remove fully rounded pills
    content = content.replace('rounded-full', 'rounded-md')
    
    # Table redesigns
    content = content.replace('<table className="w-full text-left text-sm whitespace-nowrap">', '<table className="w-full text-left text-sm whitespace-nowrap">')
    content = content.replace('<div className="overflow-x-auto bg-white border border-gray-200 rounded-xl shadow-sm">', '<div className="overflow-x-auto bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl shadow-sm">')
    content = content.replace('<div className="overflow-x-auto bg-white border border-[var(--border-default)] rounded-xl shadow-sm">', '<div className="overflow-x-auto bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl shadow-sm">')
    
    # Table headers
    content = content.replace('bg-[var(--bg-surface-hover)] border-y border-[var(--border-default)]', 'bg-[var(--bg-surface-hover)] border-y border-[var(--border-default)]')
    content = content.replace('hover:bg-gray-50', 'hover:bg-[var(--bg-hover)] transition-colors')
    
    # Search panel
    content = content.replace('className="premium-bezel p-4 flex items-center gap-3"', 'className="p-4 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl flex items-center gap-3 shadow-sm"')
    
    # Text changes
    content = content.replace('text-2xl font-black text-gray-900', 'text-2xl font-bold tracking-tight text-[var(--text-primary)] tabular-nums mt-1')

    with open(file_path, 'w', encoding='utf-8') as f:
        f.write(content)

print("Other finance pages redesigned.")
