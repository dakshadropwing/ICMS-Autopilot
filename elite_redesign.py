import os
import re

def redesign_finance_dashboard():
    path = 'apps/admin/src/app/(portal)/components/finance/FinanceDashboardSection.tsx'
    with open(path, 'r') as f:
        content = f.read()

    # Enhance all stat-cards if any are left
    content = re.sub(r'stat-card stat-card--([a-z]+)', r'relative p-6 rounded-2xl bg-white dark:bg-[#111] border border-gray-100 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700 transition-all duration-300 shadow-[0_2px_10px_-4px_rgba(0,0,0,0.05)] overflow-hidden group', content)
    
    # Fix the remaining indigo or other old stat cards
    content = content.replace('<div className="stat-card">', '<div className="relative p-6 rounded-2xl bg-white dark:bg-[#111] border border-gray-100 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700 transition-all duration-300 shadow-[0_2px_10px_-4px_rgba(0,0,0,0.05)] overflow-hidden group">')

    # Improve the KPI numbers (tabular nums and tighter tracking)
    content = re.sub(r'text-2xl font-black text-\[var\(--text-primary\)\]', r'text-3xl font-black tracking-tighter text-gray-900 dark:text-white tabular-nums mt-1', content)
    content = re.sub(r'text-2xl font-bold tracking-tight text-\[var\(--text-primary\)\] tabular-nums mt-1 text-\[var\(--text-primary\)\]', r'text-3xl font-black tracking-tighter text-gray-900 dark:text-white tabular-nums mt-1', content)

    # Improve the KPI subtext
    content = content.replace('uppercase tracking-widest', 'text-[10px] uppercase tracking-widest font-bold text-gray-500 dark:text-gray-400')
    
    # Improve the icon boxes in KPIs
    content = re.sub(r'bg-\[var\(--bg-card\)\] border border-\[var\(--border-default\)\] text-([a-z]+)-600 shadow-sm rounded-xl', r'bg-\1-50 dark:bg-\1-500/10 text-\1-600 dark:text-\1-400 p-3 rounded-xl shadow-sm border border-\1-100 dark:border-\1-500/20', content)
    content = re.sub(r'p-3 bg-([a-z]+)-100 text-\1-600 rounded-xl', r'bg-\1-50 dark:bg-\1-500/10 text-\1-600 dark:text-\1-400 p-3 rounded-xl shadow-sm border border-\1-100 dark:border-\1-500/20', content)
    
    # Improve sections
    content = content.replace('p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-sm', 'p-6 rounded-3xl bg-white dark:bg-[#111] border border-gray-100 dark:border-gray-800 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]')
    
    # Table headers
    content = content.replace('bg-[var(--bg-surface)]/80 text-[var(--text-muted)] text-xs uppercase font-bold tracking-wider border-b border-slate-100', 'bg-gray-50/50 dark:bg-gray-900/50 text-gray-500 dark:text-gray-400 text-[10px] uppercase font-black tracking-widest border-b border-gray-100 dark:border-gray-800')
    content = content.replace('border border-[var(--border-default)] bg-[var(--bg-card)]', 'border border-gray-100 dark:border-gray-800 bg-white dark:bg-[#111]')
    
    with open(path, 'w') as f:
        f.write(content)

def redesign_invoices():
    path = 'apps/admin/src/app/(portal)/components/InvoicesSection.tsx'
    with open(path, 'r') as f:
        content = f.read()

    # Tab row
    content = content.replace('bg-gray-100 text-gray-600 hover:bg-gray-200', 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700')
    content = content.replace('bg-[var(--brand-primary)] text-white shadow-sm', 'bg-black text-white dark:bg-white dark:text-black shadow-md')
    
    # Filter pill background
    content = content.replace('bg-[var(--bg-surface)]', 'bg-white dark:bg-[#111]')
    
    # Table styling
    content = content.replace('bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl shadow-sm', 'bg-white dark:bg-[#111] border border-gray-100 dark:border-gray-800 rounded-2xl shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] overflow-hidden')
    content = content.replace('bg-[var(--bg-surface-hover)] border-y border-[var(--border-default)]', 'bg-gray-50/50 dark:bg-gray-900/50 border-y border-gray-100 dark:border-gray-800')
    
    with open(path, 'w') as f:
        f.write(content)

def redesign_payments():
    path = 'apps/admin/src/app/(portal)/components/PaymentsSection.tsx'
    with open(path, 'r') as f:
        content = f.read()
    
    content = content.replace('bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl shadow-sm', 'bg-white dark:bg-[#111] border border-gray-100 dark:border-gray-800 rounded-2xl shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] overflow-hidden')
    content = content.replace('bg-[var(--bg-surface-hover)] border-y border-[var(--border-default)]', 'bg-gray-50/50 dark:bg-gray-900/50 border-y border-gray-100 dark:border-gray-800')
    
    with open(path, 'w') as f:
        f.write(content)

def redesign_vendor_bills():
    path = 'apps/admin/src/app/(portal)/vendor-bills/page.tsx'
    with open(path, 'r') as f:
        content = f.read()
    
    # KPIs
    content = content.replace('relative p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-hover)] transition-colors overflow-hidden group', 'relative p-6 rounded-2xl bg-white dark:bg-[#111] border border-gray-100 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700 transition-all duration-300 shadow-[0_2px_10px_-4px_rgba(0,0,0,0.05)] overflow-hidden group')
    content = content.replace('text-2xl font-bold tracking-tight text-[var(--text-primary)] tabular-nums mt-1', 'text-3xl font-black tracking-tighter text-gray-900 dark:text-white tabular-nums mt-1')
    
    # Tables
    content = content.replace('bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl shadow-sm', 'bg-white dark:bg-[#111] border border-gray-100 dark:border-gray-800 rounded-2xl shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] overflow-hidden')

    with open(path, 'w') as f:
        f.write(content)

redesign_finance_dashboard()
redesign_invoices()
redesign_payments()
redesign_vendor_bills()
print("Elite UI redesign applied.")
