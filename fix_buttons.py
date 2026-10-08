import re

with open('apps/admin/src/app/(portal)/components/CreateBookingSection.tsx', 'r') as f:
    content = f.read()

# 1. Add type="button" to all Search buttons and Yes/No buttons to prevent unwanted behaviors
content = re.sub(r'<button className="bg-\[var\(--brand-primary\)\] text-white p-1.5 rounded"><Search size=\{12\} /></button>', 
                 r'<button type="button" className="bg-[var(--brand-primary)] text-white p-1.5 rounded"><Search size={12} /></button>', 
                 content)

content = content.replace(
    '<button className="px-3 py-1 bg-[var(--bg-surface-hover)] text-[10px] border-r border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]">Yes</button>',
    '<button type="button" className="px-3 py-1 bg-[var(--bg-surface-hover)] text-[10px] border-r border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]">Yes</button>'
)

content = content.replace(
    '<button className="px-3 py-1 bg-green-600 text-white text-[10px] font-bold">No</button>',
    '<button type="button" className="px-3 py-1 bg-green-600 text-white text-[10px] font-bold">No</button>'
)

content = content.replace(
    '<button className="px-4 py-1.5 bg-[var(--brand-primary)] text-white rounded text-[11px] font-bold shadow">AWB</button>',
    '<button type="button" className="px-4 py-1.5 bg-[var(--brand-primary)] text-white rounded text-[11px] font-bold shadow">AWB</button>'
)

content = content.replace(
    '<button className="px-4 py-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] rounded text-[11px] font-bold">KYC</button>',
    '<button type="button" className="px-4 py-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] rounded text-[11px] font-bold">KYC</button>'
)

content = content.replace(
    '<button className="bg-[#e53e3e] hover:bg-[#c53030] text-white px-6 py-1.5 rounded-full text-[12px] font-bold shadow transition-colors">\n              Cancel\n            </button>',
    '<button type="button" onClick={() => window.location.reload()} className="bg-[#e53e3e] hover:bg-[#c53030] text-white px-6 py-1.5 rounded-full text-[12px] font-bold shadow transition-colors">\n              Cancel\n            </button>'
)

with open('apps/admin/src/app/(portal)/components/CreateBookingSection.tsx', 'w') as f:
    f.write(content)

print("Basic buttons patched!")
