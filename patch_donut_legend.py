import re

with open('apps/admin/src/app/(portal)/components/DashboardSection.tsx', 'r') as f:
    content = f.read()

old = """                    className={`w-full flex items-center justify-between text-xs font-medium p-3 rounded-xl transition-all cursor-pointer text-left ${
                      isItemActive
                        ? 'bg-[var(--brand-primary)] text-white font-bold'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700'
                    }`}"""

new = """                    className={`w-full flex items-center justify-between text-xs font-medium p-3 rounded-xl transition-all cursor-pointer text-left ${
                      isItemActive
                        ? 'bg-[var(--brand-primary)] text-white font-bold'
                        : 'bg-slate-50/50 hover:bg-slate-100/50 dark:bg-white/[0.02] dark:hover:bg-white/[0.05] text-slate-700 dark:text-slate-300'
                    }`}"""

content = content.replace(old, new)

old2 = """                    <div className={`flex items-center gap-2 font-bold ${isItemActive ? 'text-white' : 'text-slate-900'}`}>"""
new2 = """                    <div className={`flex items-center gap-2 font-bold ${isItemActive ? 'text-white' : 'text-slate-900 dark:text-slate-100'}`}>"""
content = content.replace(old2, new2)

old3 = """                      <span className={isItemActive ? 'text-white text-sm font-bold' : 'text-slate-700 text-sm font-semibold'}>{r.label}</span>"""
new3 = """                      <span className={isItemActive ? 'text-white text-sm font-bold' : 'text-slate-700 dark:text-slate-300 text-sm font-semibold'}>{r.label}</span>"""
content = content.replace(old3, new3)

with open('apps/admin/src/app/(portal)/components/DashboardSection.tsx', 'w') as f:
    f.write(content)
