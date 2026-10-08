import re

with open("apps/unified-portal/src/app/book/page.tsx", "r") as f:
    c = f.read()

# Remove the hardcoded CATEGORIES
hardcoded = """// Alphabetical by label, so a shipper scanning the dropdown for their item
// type finds it by name rather than by scrolling every option.
const CATEGORIES = [
  { id: 'Apparel & Textiles', label: 'Apparel & Garments', desc: 'Fabrics, clothing, fashion wear', isMed: false, isElec: false },
  { id: 'Commercial Goods', label: 'Commercial Cargo & Samples', desc: 'B2B export samples, trade goods', isMed: false, isElec: false },
  { id: 'Document & Parcels', label: 'Documents & Letters', desc: 'Passports, legal contracts, certificates', isMed: false, isElec: false },
  { id: 'Spices & Foodstuffs', label: 'Dry Foodstuffs & Spices', desc: 'Packaged spices, tea, dry snacks', isMed: false, isElec: false },
  { id: 'Electronics & Spares', label: 'Electronics & Spare Parts (+₹350)', desc: 'Hardware, PCBs, battery devices', isMed: false, isElec: true },
  { id: 'Medicine & Pharmacy', label: 'Medicines & Pharmaceuticals', desc: 'Ayurvedic, homeopathic, prescription meds', isMed: true, isElec: false },
];"""

c = c.replace(hardcoded, "")

# Add dynamic state
state_code = """  const [remoteSurchargeApplied, setRemoteSurchargeApplied] = useState(false);"""
new_state_code = """  const [remoteSurchargeApplied, setRemoteSurchargeApplied] = useState(false);
  const [categories, setCategories] = useState<{code: string, label: string, description: string, is_med: boolean, is_elec: boolean}[]>([]);

  useEffect(() => {
    api.getPackageCategories().then(data => {
      if (Array.isArray(data)) {
        setCategories(data);
      }
    }).catch(console.error);
  }, []);"""

c = c.replace(state_code, new_state_code)

# Replace the iteration
old_iteration = """                            {CATEGORIES.map(cat => (
                              <option key={cat.id} value={cat.id}>
                                {cat.label}
                              </option>
                            ))}"""

new_iteration = """                            {categories.map(cat => (
                              <option key={cat.code} value={cat.code}>
                                {cat.label}
                              </option>
                            ))}"""

c = c.replace(old_iteration, new_iteration)

with open("apps/unified-portal/src/app/book/page.tsx", "w") as f:
    f.write(c)

