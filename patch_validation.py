with open("apps/unified-portal/src/app/book/page.tsx", "r") as f:
    c = f.read()

old_item_modal_inputs = """                   <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pr-6">
                     <div>
                       <label className={LABEL}>Description *</label>
                       <input
                         value={item.description}
                         onChange={e => setPackageItems(prev => { const n = [...prev]; n[idx].description = e.target.value; return n; })}
                         placeholder="e.g. Cotton shirt"
                         className={INPUT_VALID + ' py-1.5 text-xs bg-white'}
                       />
                     </div>
                     <div>
                       <label className={LABEL}>Value (₹ INR) *</label>
                       <input
                         type="number"
                         min="1"
                         value={item.value || ''}
                         onChange={e => setPackageItems(prev => { const n = [...prev]; n[idx].value = parseInt(e.target.value) || 0; return n; })}
                         placeholder="e.g. 1500"
                         className={INPUT_VALID + ' py-1.5 text-xs bg-white'}
                       />
                     </div>
                   </div>"""

new_item_modal_inputs = """                   <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pr-6">
                     <div>
                       <label className={LABEL}>Description *</label>
                       <input
                         value={item.description}
                         onChange={e => setPackageItems(prev => { const n = [...prev]; n[idx].description = e.target.value; return n; })}
                         placeholder="e.g. Cotton shirt"
                         className={`${item.description && item.description.trim().length < 3 ? INPUT_ERROR : INPUT_VALID} py-1.5 text-xs bg-white`}
                       />
                       {item.description && item.description.trim().length < 3 && (
                         <p className="text-[10px] text-red-600 font-bold mt-1">Must be at least 3 chars.</p>
                       )}
                     </div>
                     <div>
                       <label className={LABEL}>Value (₹ INR) *</label>
                       <input
                         type="number"
                         min="1"
                         value={item.value || ''}
                         onChange={e => setPackageItems(prev => { const n = [...prev]; n[idx].value = parseInt(e.target.value) || 0; return n; })}
                         placeholder="e.g. 1500"
                         className={`${(item.value !== 0 && item.value < 1) ? INPUT_ERROR : INPUT_VALID} py-1.5 text-xs bg-white`}
                       />
                       {(item.value !== 0 && item.value < 1) && (
                         <p className="text-[10px] text-red-600 font-bold mt-1">Value must be positive.</p>
                       )}
                     </div>
                   </div>"""

c = c.replace(old_item_modal_inputs, new_item_modal_inputs)

# Disable submit button in modal if any item is invalid
old_disable = """disabled={packageItems.length === 0 || packageItems.some(i => !i.description) || declaredValue === 0 || declaredValue > 25000}"""
new_disable = """disabled={packageItems.length === 0 || packageItems.some(i => !i.description || i.description.trim().length < 3 || i.value < 1) || declaredValue === 0 || declaredValue > 25000}"""
c = c.replace(old_disable, new_disable)

with open("apps/unified-portal/src/app/book/page.tsx", "w") as f:
    f.write(c)

