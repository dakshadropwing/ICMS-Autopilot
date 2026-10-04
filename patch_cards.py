import re

with open("apps/unified-portal/src/app/book/page.tsx", "r") as f:
    c = f.read()

# 1. Add state variable
if 'const [itemDetailsModal, setItemDetailsModal] = useState(false);' not in c:
    c = c.replace(
        '  const [saveAddressModal, setSaveAddressModal] = useState<SavedAddressInitial | null>(null);',
        '  const [saveAddressModal, setSaveAddressModal] = useState<SavedAddressInitial | null>(null);\n  const [itemDetailsModal, setItemDetailsModal] = useState(false);'
    )

# 2. items-start -> items-stretch
c = c.replace(
    '<div className="grid grid-cols-1 lg:grid-cols-4 gap-4 items-start">',
    '<div className="grid grid-cols-1 lg:grid-cols-4 gap-4 items-stretch">'
)

# 3. Add h-full to SectionCard
c = c.replace(
    '<div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-100 shadow-[var(--shadow-card)]">',
    '<div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-100 shadow-[var(--shadow-card)] h-full flex flex-col">'
)
c = c.replace(
    '      {children}\n    </div>\n  );\n}',
    '      <div className="flex-1 min-h-0 flex flex-col">{children}</div>\n    </div>\n  );\n}'
)

# 4. Replace Item Description and Declared Value with Summary Trigger
old_item_details = """                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                        </div>"""

new_item_details = """                        {/* Item Details Summary & Modal Trigger */}
                        <div>
                          <label className={LABEL}>Customs & Item Value</label>
                          <div 
                            onClick={() => setItemDetailsModal(true)}
                            className="border border-gray-200 bg-gray-50 rounded-xl p-2.5 cursor-pointer hover:border-brand/50 hover:bg-brand-light/20 transition-all flex items-center justify-between shadow-2xs"
                          >
                            {(itemDescription || declaredValue) ? (
                              <div className="min-w-0 flex-1 pr-2">
                                <div className="text-xs font-black text-ink truncate">{itemDescription || 'No description'}</div>
                                <div className="text-[10px] font-bold text-gray-500">Value: ₹{declaredValue || 0}</div>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2 text-ink-soft py-1">
                                <PlusCircle size={15} className="text-gray-400" />
                                <span className="text-[11px] font-bold">Add Item Details & Value</span>
                              </div>
                            )}
                            <button type="button" className="text-[9px] font-black tracking-widest uppercase text-brand bg-brand-light/50 px-2 py-1 rounded shadow-xs">Edit</button>
                          </div>
                          {(fieldErrors.itemDescription || fieldErrors.declaredValue) && (
                            <p className="text-[10px] text-red-600 font-bold mt-1.5 flex items-center gap-1">
                              <AlertCircle size={10} /> Item details & value are required.
                            </p>
                          )}
                        </div>"""

c = c.replace(old_item_details, new_item_details)

# 5. Add Modal to the bottom
modal_code = """      {itemDetailsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-sm">
          <div className="bg-white rounded-2xl p-5 sm:p-6 w-full max-w-sm shadow-2xl relative">
            <h3 className="text-lg font-black text-ink mb-1">Item Details</h3>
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
            </div>
          </div>
        </div>
      )}

      {saveAddressModal && ("""

c = c.replace('      {saveAddressModal && (', modal_code)

with open("apps/unified-portal/src/app/book/page.tsx", "w") as f:
    f.write(c)

