import re

with open('apps/admin/src/app/(portal)/components/CreateBookingSection.tsx', 'r') as f:
    content = f.read()

service_block = """            <div>
              <label className="block text-[10px] text-[var(--text-secondary)] mb-0.5 font-medium">Service <span className="text-rose-500">*</span></label>
              <div className="flex gap-1">
                <input type="text" defaultValue="SELF" className="w-full border border-[var(--border-strong)] rounded px-2 py-1.5 text-[11px] outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] " />
                <button className="bg-[var(--brand-primary)] text-white p-1.5 rounded"><Search size={12} /></button>
              </div>
            </div>"""

new_service_block = """            <div>
              <label className="block text-[10px] text-[var(--text-secondary)] mb-0.5 font-medium">Estimated Delivery Time <span className="text-rose-500">*</span></label>
              <div className="flex gap-1">
                <input type="text" value={selectedOption ? `${selectedOption.estimated_days} days` : 'N/A'} readOnly className="w-full border border-[var(--border-strong)] rounded px-2 py-1.5 text-[11px] outline-none bg-[var(--bg-surface-hover)] font-medium text-emerald-700" />
              </div>
            </div>"""

content = content.replace(service_block, new_service_block)

with open('apps/admin/src/app/(portal)/components/CreateBookingSection.tsx', 'w') as f:
    f.write(content)

print("Service field injected!")
