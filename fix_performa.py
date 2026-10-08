import re

with open('apps/admin/src/app/(portal)/components/CreateBookingSection.tsx', 'r') as f:
    content = f.read()

marker = "{/* Manifest GST Detail */}"
new_banner = """        {/* Performa Banner */}
        <div className="bg-[var(--bg-surface-hover)] px-3 py-1.5 border border-[var(--border-strong)] rounded mb-2">
          <span className="text-[11px] font-bold text-[var(--text-secondary)]">Click here to enter performa details</span>
        </div>

        {/* Manifest GST Detail */}"""

content = content.replace(marker, new_banner)

with open('apps/admin/src/app/(portal)/components/CreateBookingSection.tsx', 'w') as f:
    f.write(content)

print("Performa banner injected!")
