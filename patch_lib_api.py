with open("apps/admin/src/lib/api.ts", "r") as f:
    c = f.read()

sync_func = """
  syncFromCarrier: async (carrier_code: string, days: number = 7) => {
    const res = await api.post<VendorBill>(`/vendor-bills/sync-from-carrier?carrier_code=${carrier_code}&days=${days}`);
    return res.data;
  },
"""

if "syncFromCarrier" not in c:
    c = c.replace(
        "uploadDocument: async (file: File) => {",
        sync_func + "\n  uploadDocument: async (file: File) => {"
    )
    with open("apps/admin/src/lib/api.ts", "w") as f:
        f.write(c)
