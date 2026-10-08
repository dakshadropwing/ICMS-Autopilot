with open("apps/admin/src/app/(portal)/vendor-bills/page.tsx", "r") as f:
    c = f.read()

# 1. Add Cloud icon to imports
c = c.replace(
    "CheckCircle2,",
    "CheckCircle2, CloudDownload,"
)

# 2. Add syncing state
c = c.replace(
    "const [refreshing, setRefreshing] = useState(false);",
    "const [refreshing, setRefreshing] = useState(false);\n  const [syncingCarrier, setSyncingCarrier] = useState(false);"
)

# 3. Add handleSync function
handle_sync = """
  const handleSyncShiprocket = async () => {
    if (!confirm('This will fetch completed shipments from Shiprocket for the last 7 days and generate a consolidated Vendor Bill. Proceed?')) return;
    try {
      setSyncingCarrier(true);
      await vendorBillsApi.syncFromCarrier('shiprocket', 7);
      await loadData();
      alert('Successfully synced bills from Shiprocket!');
    } catch (err: any) {
      alert(err.response?.data?.detail || err.message || 'Failed to sync from Shiprocket');
    } finally {
      setSyncingCarrier(false);
    }
  };
"""
c = c.replace(
    "const handleExportCSV = () => {",
    handle_sync + "\n  const handleExportCSV = () => {"
)

# 4. Add Sync button to the header
sync_btn = """
          <button
            type="button"
            onClick={handleSyncShiprocket}
            disabled={syncingCarrier}
            className="border border-indigo-200 rounded-lg shadow-sm bg-indigo-50 inline-flex items-center gap-2 px-4 py-2.5 text-indigo-700 text-xs font-bold hover:bg-indigo-100 transition-all cursor-pointer"
          >
            {syncingCarrier ? <Loader2 size={15} className="animate-spin" /> : <CloudDownload size={15} />}
            <span>Sync Shiprocket</span>
          </button>
"""
c = c.replace(
    "<span>Export CSV</span>\n          </button>",
    "<span>Export CSV</span>\n          </button>\n" + sync_btn
)

with open("apps/admin/src/app/(portal)/vendor-bills/page.tsx", "w") as f:
    f.write(c)
