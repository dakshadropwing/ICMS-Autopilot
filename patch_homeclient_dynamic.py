import re

with open("apps/unified-portal/src/components/website/HomeClient.tsx", "r") as f:
    c = f.read()

# Add categories state
state_code = "  const [itemType, setItemType] = useState('Document & Parcels');"
new_state_code = """  const [itemType, setItemType] = useState('Document & Parcels');
  const [categories, setCategories] = useState<{code: string, label: string}[]>([]);
  useEffect(() => {
    fetch('/api/package-categories?active_only=true')
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data)) setCategories(data);
      })
      .catch(console.error);
  }, []);"""
c = c.replace(state_code, new_state_code)

# Replace the select mapping
old_select = """                          <select
                            value={itemType}
                            onChange={(e) => {
                              setItemType(e.target.value);
                              if (touched.itemType) setFieldErrors(prev => ({ ...prev, itemType: '' }));
                            }}
                            onBlur={() => validateField('itemType')}
                            className={`w-full bg-white border rounded-full px-4 py-3 text-sm font-medium text-ink focus:outline-none appearance-none transition-colors ${
                              fieldErrors.itemType ? 'border-red-400 focus:border-red-500' : 'border-gray-200 focus:border-brand-primary'
                            }`}
                          >
                            {ITEM_TYPES.map(it => <option key={it} value={it}>{it}</option>)}
                          </select>"""

new_select = """                          <select
                            value={itemType}
                            onChange={(e) => {
                              setItemType(e.target.value);
                              if (touched.itemType) setFieldErrors(prev => ({ ...prev, itemType: '' }));
                            }}
                            onBlur={() => validateField('itemType')}
                            className={`w-full bg-white border rounded-full px-4 py-3 text-sm font-medium text-ink focus:outline-none appearance-none transition-colors ${
                              fieldErrors.itemType ? 'border-red-400 focus:border-red-500' : 'border-gray-200 focus:border-brand-primary'
                            }`}
                          >
                            {categories.length > 0 ? categories.map(it => <option key={it.code} value={it.code}>{it.label}</option>) : ITEM_TYPES.map(it => <option key={it} value={it}>{it}</option>)}
                          </select>"""

c = c.replace(old_select, new_select)

with open("apps/unified-portal/src/components/website/HomeClient.tsx", "w") as f:
    f.write(c)
