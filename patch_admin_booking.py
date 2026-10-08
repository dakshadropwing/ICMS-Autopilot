import re

with open("apps/admin/src/app/(portal)/components/CreateBookingSection.tsx", "r") as f:
    c = f.read()

# Add categories state
state_code = "  const [bookingSuccess, setBookingSuccess] = useState('');"
new_state_code = """  const [bookingSuccess, setBookingSuccess] = useState('');
  const [categories, setCategories] = useState<{code: string, label: string}[]>([]);
  useEffect(() => {
    adminApi.getPackageCategories(true).then(data => {
      if (Array.isArray(data)) setCategories(data);
    }).catch(console.error);
  }, []);"""
c = c.replace(state_code, new_state_code)

# Replace the input field
old_field = """            <div>
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Package Category <span className="text-red-500">*</span></label>
              <div className="flex gap-1">
                <input type="text" value={formData.category.toUpperCase()} readOnly className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500" />
                <button className="bg-[#1c2438] text-white p-1.5 rounded"><Search size={12} /></button>
              </div>
            </div>"""

new_field = """            <div>
              <label className="block text-[10px] text-gray-600 mb-0.5 font-medium">Package Category <span className="text-red-500">*</span></label>
              <div className="flex gap-1">
                <select 
                  value={formData.category} 
                  onChange={e => updateField('category', e.target.value)} 
                  className="w-full border border-gray-300 rounded px-2 py-1.5 text-[11px] outline-none focus:border-blue-500 uppercase"
                >
                  <option value="">SELECT CATEGORY</option>
                  {categories.map(cat => (
                    <option key={cat.code} value={cat.code}>{cat.label}</option>
                  ))}
                </select>
              </div>
            </div>"""

c = c.replace(old_field, new_field)

with open("apps/admin/src/app/(portal)/components/CreateBookingSection.tsx", "w") as f:
    f.write(c)

