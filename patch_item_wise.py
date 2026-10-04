import re

with open("apps/unified-portal/src/app/book/page.tsx", "r") as f:
    c = f.read()

# 1. Type and State Definition
type_def = """type PackageItem = { description: string; value: number; };"""
if type_def not in c:
    c = c.replace(
        "type ShipmentSender = {",
        type_def + "\n\ntype ShipmentSender = {"
    )

old_state = """  const [itemDescription, setItemDescription] = useState('');
  const [declaredValue, setDeclaredValue] = useState<number | ''>('');"""
new_state = """  const [packageItems, setPackageItems] = useState<PackageItem[]>([]);
  const itemDescription = useMemo(() => packageItems.map(i => i.description).filter(Boolean).join(', '), [packageItems]);
  const declaredValue = useMemo(() => packageItems.reduce((sum, item) => sum + (item.value || 0), 0), [packageItems]);"""
c = c.replace(old_state, new_state)

# 2. LocalStorage Loading
old_load1 = "if (d.itemDescription) setItemDescription(d.itemDescription);"
old_load2 = "if (d.declaredValue !== undefined && d.declaredValue !== '') setDeclaredValue(d.declaredValue);"
new_load = """if (d.packageItems && Array.isArray(d.packageItems)) {
            setPackageItems(d.packageItems);
          } else if (d.itemDescription || (d.declaredValue !== undefined && d.declaredValue !== '')) {
            setPackageItems([{ description: d.itemDescription || '', value: Number(d.declaredValue) || 0 }]);
          }"""
c = c.replace(old_load1 + "\n          " + old_load2, new_load)
# In case it fails to match exactly, let's just do an re.sub
c = re.sub(
    r'if \(d\.itemDescription\) setItemDescription\(d\.itemDescription\);\s*if \(d\.declaredValue !== undefined && d\.declaredValue !== \'\'\) setDeclaredValue\(d\.declaredValue\);',
    new_load,
    c
)

# 3. LocalStorage Saving
c = c.replace(
    "category, itemDescription, declaredValue,",
    "category, packageItems,"
)
c = c.replace(
    "        category,\n        itemDescription,\n        declaredValue,",
    "        category,\n        packageItems,"
)

# 4. Handle Reset Draft
c = c.replace(
    "setItemDescription('');\n    setDeclaredValue('');",
    "setPackageItems([]);"
)

# 5. Validation
old_validation = """    if (!itemDescription || itemDescription.trim().length < 3) {
      errors.itemDescription = 'Item description must be at least 3 characters (e.g. Cotton shirts, Books).';
    }
    if (declaredValue === '' || typeof declaredValue !== 'number' || declaredValue <= 0) {
      errors.declaredValue = 'Declared customs value must be greater than ₹0.';
    }"""
new_validation = """    if (packageItems.length === 0 || packageItems.some(i => !i.description || i.description.trim().length < 3)) {
      errors.itemDescription = 'Please add all package items with valid descriptions.';
    }
    if (declaredValue <= 0) {
      errors.declaredValue = 'Total declared value must be greater than ₹0.';
    }
    if (declaredValue > 25000) {
      errors.declaredValue = 'Total declared value exceeds ₹25,000 maximum limit.';
    }"""
c = c.replace(old_validation, new_validation)

# 6. Summary block replacement
old_summary = """                            {(itemDescription || declaredValue) ? (
                              <div className="min-w-0 flex-1 pr-2">
                                <div className="text-xs font-black text-ink truncate">{itemDescription || 'No description'}</div>
                                <div className="text-[10px] font-bold text-gray-500">Value: ₹{declaredValue || 0}</div>
                              </div>
                            ) : ("""
new_summary = """                            {packageItems.length > 0 ? (
                              <div className="min-w-0 flex-1 pr-2">
                                <div className="text-xs font-black text-ink truncate">{packageItems.length} item(s) added</div>
                                <div className="text-[10px] font-bold text-gray-500">Total Value: ₹{declaredValue.toLocaleString('en-IN')}</div>
                              </div>
                            ) : ("""
c = c.replace(old_summary, new_summary)

# 7. Modal replacement
old_modal_inner = """            <h3 className="text-lg font-black text-ink mb-1">Item Details</h3>
            <p className="text-[11px] text-gray-500 mb-5">Provide accurate descriptions for customs clearance.</p>
            <div className="space-y-4">
              <div>
                <label className={LABEL}>Item Description *</label>
                <input
                  required
                  value={itemDescription}
                  onChange={e => {
                    setItemDescription(e.target.value);
                    setFieldErrors(fe => { const c = { ...fe }; delete c.itemDescription; return c; });
                  }}
                  placeholder="e.g. Cotton shirts, Books"
                  className={fieldErrors.itemDescription ? INPUT_ERROR : INPUT_VALID}
                />
                {fieldErrors.itemDescription && <p className="text-[11px] text-red-600 font-bold mt-1">{fieldErrors.itemDescription}</p>}
              </div>
              <div>
                <label className={LABEL}>Declared Value (₹ INR) *</label>
                <input
                  type="number"
                  required
                  min="1"
                  placeholder="e.g. 5000"
                  value={declaredValue !== '' ? declaredValue : ''}
                  onChange={e => {
                    const val = e.target.value;
                    setDeclaredValue(val === '' ? '' : parseInt(val) || 0);
                    setFieldErrors(fe => { const c = { ...fe }; delete c.declaredValue; return c; });
                  }}
                  className={fieldErrors.declaredValue ? INPUT_ERROR : INPUT_VALID}
                />
                {fieldErrors.declaredValue && <p className="text-[11px] text-red-600 font-bold mt-1">{fieldErrors.declaredValue}</p>}
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <button type="button" onClick={() => setItemDetailsModal(false)} className="btn-primary w-full py-2.5 text-sm">Save Details</button>
            </div>"""

new_modal_inner = """            <div className="flex items-center justify-between mb-4 shrink-0">
               <div>
                 <h3 className="text-lg font-black text-ink">Package Items</h3>
                 <p className="text-[11px] text-gray-500">List individual items for customs clearance.</p>
               </div>
               <button type="button" onClick={() => setItemDetailsModal(false)} className="text-gray-400 hover:text-ink bg-gray-100 p-2 rounded-xl transition-colors"><X size={16} strokeWidth={3} /></button>
            </div>
            
            <div className="overflow-y-auto flex-1 space-y-3 min-h-0 pr-1">
               {packageItems.length === 0 && (
                 <div className="text-center py-6 text-gray-400 text-sm font-medium border-2 border-dashed border-gray-200 rounded-xl bg-gray-50">No items added yet.</div>
               )}
               {packageItems.map((item, idx) => (
                 <div key={idx} className="bg-gray-50 border-2 border-gray-100 rounded-xl p-3 relative shadow-2xs group hover:border-brand/20 transition-all">
                   <div className="absolute top-2 right-2">
                     <button type="button" onClick={() => setPackageItems(prev => prev.filter((_, i) => i !== idx))} className="text-red-400 hover:text-red-600 p-1 opacity-50 hover:opacity-100 transition-opacity">
                       <X size={14} strokeWidth={3} />
                     </button>
                   </div>
                   <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pr-6">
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
                   </div>
                 </div>
               ))}
               
               <button 
                 type="button" 
                 onClick={() => setPackageItems(prev => [...prev, {description: '', value: 0}])}
                 className="w-full py-3 rounded-xl border-2 border-dashed border-brand/30 text-brand font-bold text-xs hover:bg-brand-light/30 flex items-center justify-center gap-1.5 transition-all"
               >
                 <PlusCircle size={14} strokeWidth={2.5} /> Add Another Item
               </button>
            </div>
            
            <div className="mt-4 pt-4 border-t-2 border-gray-100 shrink-0">
              <div className="flex items-center justify-between mb-4">
                 <span className="text-xs font-bold text-gray-500 uppercase tracking-widest">Total Value</span>
                 <span className={`text-xl font-black ${declaredValue > 25000 ? 'text-red-600' : 'text-ink'}`}>₹{declaredValue.toLocaleString('en-IN')}</span>
              </div>
              {declaredValue > 25000 && (
                 <div className="mb-4 bg-red-50 text-red-700 text-[11px] font-bold p-3 rounded-xl flex gap-2 border border-red-200">
                   <AlertCircle size={14} className="shrink-0 mt-0.5" />
                   Total declared value exceeds maximum allowed limit of ₹25,000 for standard courier clearance.
                 </div>
              )}
              <button 
                type="button" 
                disabled={packageItems.length === 0 || packageItems.some(i => !i.description) || declaredValue === 0 || declaredValue > 25000}
                onClick={() => {
                   setFieldErrors(fe => { const c = { ...fe }; delete c.itemDescription; delete c.declaredValue; return c; });
                   setItemDetailsModal(false);
                }} 
                className="btn-primary w-full py-3 text-sm disabled:opacity-50 disabled:cursor-not-allowed shadow-md hover:shadow-lg transition-all"
              >
                Save & Confirm Items
              </button>
            </div>"""

c = c.replace(old_modal_inner, new_modal_inner)

with open("apps/unified-portal/src/app/book/page.tsx", "w") as f:
    f.write(c)

