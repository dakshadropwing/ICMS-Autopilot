import re

with open('apps/admin/src/app/(portal)/components/CreateBookingSection.tsx', 'r') as f:
    content = f.read()

vendor_block = """            <div>
              <label className="block text-[10px] text-[var(--text-secondary)] mb-0.5 font-medium">Vendor <span className="text-rose-500">*</span></label>
              <div className="flex gap-1">
                <input type="text" defaultValue="Pacific Express Corporation" className="w-full border border-[var(--border-strong)] rounded px-2 py-1.5 text-[11px] outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] " />
                <input type="text" defaultValue="PC" className="w-16 border border-[var(--border-strong)] rounded px-2 py-1.5 text-[11px] outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-surface-hover)] text-center" />
                <button className="bg-[var(--brand-primary)] text-white p-1.5 rounded"><Search size={12} /></button>
              </div>
            </div>"""

new_vendor_block = """            <div>
              <label className="block text-[10px] text-[var(--text-secondary)] mb-0.5 font-medium">Available Rates <span className="text-rose-500">*</span></label>
              <div className="flex gap-1">
                <select 
                  className="w-full border border-[var(--border-strong)] rounded px-2 py-1.5 text-[11px] outline-none focus:ring-1 focus:ring-[var(--brand-primary)] bg-white"
                  value={selectedOption ? `${selectedOption.courier_name}|${selectedOption.service_name}` : ""}
                  onChange={e => {
                    const [c, s] = e.target.value.split('|');
                    const opt = options.find(o => o.courier_name === c && o.service_name === s);
                    if (opt) setSelectedOption(opt);
                  }}
                  disabled={options.length === 0}
                >
                  {options.length === 0 && <option value="">No rates calculated...</option>}
                  {options.map((opt, i) => (
                    <option key={i} value={`${opt.courier_name}|${opt.service_name}`}>
                      {opt.courier_name} {opt.service_name} — ₹{opt.total}
                    </option>
                  ))}
                </select>
                <button type="button" onClick={() => calculateRates(false)} className="bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white p-1.5 rounded" title="Calculate Rates">
                  <RefreshCw size={12} className={calculating ? "animate-spin" : ""} />
                </button>
              </div>
            </div>"""

content = content.replace(vendor_block, new_vendor_block)

with open('apps/admin/src/app/(portal)/components/CreateBookingSection.tsx', 'w') as f:
    f.write(content)

print("Vendor dropdown injected!")
