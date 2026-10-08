import re

with open('packages/api-client/src/shipments.ts', 'r') as f:
    content = f.read()

new_methods = """
  getPackageCategories: (admin_only = false) =>
    request<any[]>(`/api/package-categories${admin_only ? '?all=true' : ''}`),

  createPackageCategory: (data: any) =>
    request<any>(`/api/package-categories`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updatePackageCategory: (id: number, data: any) =>
    request<any>(`/api/package-categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deletePackageCategory: (id: number) =>
    request<void>(`/api/package-categories/${id}`, {
      method: 'DELETE',
    }),

  getUsers:"""

content = content.replace("  getUsers:", new_methods)

with open('packages/api-client/src/shipments.ts', 'w') as f:
    f.write(content)

print("Added package category methods to api-client")
