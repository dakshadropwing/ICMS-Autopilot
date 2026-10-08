import re

file_path = 'apps/admin/src/app/(portal)/components/InvoicesSection.tsx'
with open(file_path, 'r') as f:
    content = f.read()

# Replace table wrapper
old_wrapper = r'<div className="overflow-x-auto border border-gray-200 dark:border-gray-800 rounded-xl bg-white dark:bg-[#111]">'
new_wrapper = '<div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)] overflow-x-auto ring-1 ring-black/5 dark:ring-white/5 @container">'
content = re.sub(old_wrapper, new_wrapper, content)

# If it didn't find that specific wrapper, let's find whatever wrapper it has
# It might be just a div with overflow-x-auto
old_wrapper2 = r'<div className="bg-\[var\(--bg-card\)\] rounded-xl border border-\[var\(--border-soft\)\] overflow-hidden shadow-sm">'
content = re.sub(old_wrapper2, new_wrapper, content)

# Table tag
old_table = r'<table className="w-full text-left text-sm whitespace-nowrap">'
new_table = '<table className="w-full min-w-[36rem] text-left text-[13px]">'
content = content.replace(old_table, new_table)

# Thead
old_thead = r'<thead className="bg-white dark:bg-\[\#111\]/80 text-\[var\(--text-muted\)\] text-\[11px\] uppercase font-bold tracking-wider">'
new_thead = '<thead className="border-b border-[var(--border-soft)] text-xs text-[var(--text-subtle)]">'
content = content.replace(old_thead, new_thead)

# Th cells
content = content.replace('<th onClick={() => handleSort(\'booking_number\')} className="cursor-pointer group select-none">', '<th scope="col" onClick={() => handleSort(\'booking_number\')} className="px-4 py-3 font-medium cursor-pointer group select-none hover:text-[var(--text-primary)] transition-colors">')
content = content.replace('<th onClick={() => handleSort(\'sender_name\')} className="cursor-pointer group select-none">', '<th scope="col" onClick={() => handleSort(\'sender_name\')} className="px-3 py-3 font-medium cursor-pointer group select-none hover:text-[var(--text-primary)] transition-colors">')
content = content.replace('<th onClick={() => handleSort(\'total_price\')} className="cursor-pointer group select-none text-right">', '<th scope="col" onClick={() => handleSort(\'total_price\')} className="px-3 py-3 font-medium cursor-pointer group select-none hover:text-[var(--text-primary)] transition-colors text-right">')
content = content.replace('<th onClick={() => handleSort(\'status\')} className="cursor-pointer group select-none">', '<th scope="col" onClick={() => handleSort(\'status\')} className="px-3 py-3 font-medium cursor-pointer group select-none hover:text-[var(--text-primary)] transition-colors">')
content = content.replace('<th onClick={() => handleSort(\'invoice_status\')} className="cursor-pointer group select-none">', '<th scope="col" onClick={() => handleSort(\'invoice_status\')} className="px-3 py-3 font-medium cursor-pointer group select-none hover:text-[var(--text-primary)] transition-colors">')
content = content.replace('<th className="text-right">Customs Actions</th>', '<th scope="col" className="px-4 py-3 font-medium text-right">Customs Actions</th>')

# Filter row
old_filter_row = r'<tr className="bg-gray-50/50 dark:bg-gray-900/50 border-y border-gray-100 dark:border-gray-800">'
new_filter_row = '<tr className="bg-[var(--bg-surface)] border-b border-[var(--border-soft)]">'
content = content.replace(old_filter_row, new_filter_row)

# Tbody
old_tbody = r'<tbody>'
new_tbody = '<tbody className="divide-y divide-[var(--border-soft)] text-[var(--text-secondary)]">'
content = content.replace(old_tbody, new_tbody)

# Tr
old_tr = r'<tr key=\{s.id\}>'
new_tr = '<tr key={s.id} className="group transition-colors hover:bg-[var(--bg-surface-hover)]">'
content = content.replace(old_tr, new_tr)

# Td cells - booking
content = content.replace('<td className="cell-mono whitespace-nowrap">', '<td className="whitespace-nowrap px-4 py-3">')
content = content.replace('<span className="font-bold text-gray-900">', '<span className="font-medium text-[var(--text-primary)]">')

# Td cells - customer
content = content.replace('<td>\n                        <div className="font-semibold text-gray-900 text-sm">', '<td className="px-3 py-3">\n                        <div className="font-medium text-[var(--text-primary)]">')
content = content.replace('<div className="cell-sub">', '<div className="text-xs text-[var(--text-muted)]">')

# Td cells - amount
content = content.replace('<td className="cell-num pr-4 font-bold">', '<td className="px-3 py-3 text-right font-medium text-[var(--text-primary)]">')

# Td cells - status
content = content.replace('<td>\n                        <span', '<td className="px-3 py-3">\n                        <span')

# Td cells - actions
content = content.replace('<td className="text-right">', '<td className="px-4 py-3 text-right">')

# Replace the specific wrapper block if it's there
content = content.replace('<div className="bg-white dark:bg-[#111] rounded-xl border border-[var(--border-soft)] shadow-sm overflow-hidden">', new_wrapper)
content = content.replace('<div className="bg-[var(--bg-card)] rounded-xl border border-[var(--border-soft)] shadow-sm overflow-hidden">', new_wrapper)
content = content.replace('<div className="bg-white dark:bg-slate-900 rounded-xl border border-[var(--border-soft)] shadow-sm overflow-hidden">', new_wrapper)

with open(file_path, 'w') as f:
    f.write(content)

print("InvoicesSection.tsx updated.")
