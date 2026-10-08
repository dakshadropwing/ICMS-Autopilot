import re

with open("apps/unified-portal/src/lib/api.ts", "r") as f:
    c = f.read()

new_api = """  validateAddress: async (addr: { name: string, phone: string, email: string, address: string, state: string, city: string, pincode: string, country: string }) => {
    return _fetch('/api/address/validate', {
      method: 'POST',
      body: JSON.stringify(addr)
    });
  },

  getPackageCategories: async () => {
    return _fetch('/api/package-categories?active_only=true');
  },
"""

c = c.replace("  validateAddress: async (addr: { name: string, phone: string, email: string, address: string, state: string, city: string, pincode: string, country: string }) => {\n    return _fetch('/api/address/validate', {\n      method: 'POST',\n      body: JSON.stringify(addr)\n    });\n  },", new_api)

with open("apps/unified-portal/src/lib/api.ts", "w") as f:
    f.write(c)

