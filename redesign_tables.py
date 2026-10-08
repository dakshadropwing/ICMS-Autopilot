import os

# Files to upgrade
files = [
    'apps/admin/src/app/(portal)/components/InvoicesSection.tsx',
    'apps/admin/src/app/(portal)/components/PaymentsSection.tsx'
]

for file_path in files:
    with open(file_path, 'r', encoding='utf-8') as f:
        content = f.read()

    # Redesign the filter pills
    content = content.replace('inline-flex items-center gap-1 px-2.5 py-1 bg-[var(--bg-card)] border border-gray-200 rounded-full font-medium text-gray-700',
                              'inline-flex items-center gap-1.5 px-2.5 py-1 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-md text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider')
    content = content.replace('text-gray-400 hover:text-red-500', 'text-[var(--text-muted)] hover:text-rose-500 transition-colors')

    # Redesign tables
    content = content.replace('<table className="data-table">', 
                              '<table className="w-full text-left text-sm whitespace-nowrap">')
    content = content.replace('<div className="overflow-x-auto">', 
                              '<div className="overflow-x-auto rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-sm">')
    
    # Table headers
    content = content.replace('bg-gray-50/70 border-t border-b border-gray-200', 
                              'bg-[var(--bg-surface-hover)] border-y border-[var(--border-default)]')
    content = content.replace('border-b border-gray-100', 'border-b border-[var(--border-default)]')
    content = content.replace('hover:bg-gray-50/50', 'hover:bg-[var(--bg-surface)] transition-colors')

    # Alerts
    content = content.replace('alert alert-error', 'p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 font-semibold text-sm')
    
    # Table Header font
    content = content.replace('<thead>\n                <tr>', '<thead className="bg-[var(--bg-surface)]/80 text-[var(--text-muted)] text-[11px] uppercase font-bold tracking-wider">\n                <tr>')
    
    # Typography fixes for numbers/money
    content = content.replace('fmtCurr(amt)', '<span className="font-mono font-medium text-[var(--text-primary)]">{fmtCurr(amt)}</span>')
    content = content.replace('fmtCurr(pay.amount)', '<span className="font-mono font-medium text-[var(--text-primary)]">{fmtCurr(pay.amount)}</span>')
    content = content.replace('<span className="font-medium text-[var(--text-primary)]">{pay.transaction_ref}</span>', '<span className="font-mono text-[var(--text-primary)]">{pay.transaction_ref}</span>')

    with open(file_path, 'w', encoding='utf-8') as f:
        f.write(content)

print("Invoices and Payments redesigned.")
