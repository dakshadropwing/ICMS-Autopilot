with open("apps/admin/src/app/(portal)/components/ShipmentDetailModal.tsx", "r") as f:
    c = f.read()

# Add Notes to the Overview Tab (Tab 1)
notes_ui = """
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 mt-6">
                      <h4 className="text-sm font-black text-[#0a0d16] uppercase tracking-wider mb-2">Field / Pickup Notes</h4>
                      <p className="text-sm font-medium text-slate-700 whitespace-pre-wrap">
                        {shipment.notes || "No notes submitted by pickup executive."}
                      </p>
                    </div>
"""

c = c.replace(
    "                    <h4 className=\"text-sm font-black text-[#0a0d16] uppercase tracking-wider mb-4 border-b border-slate-100 pb-3\">Location Timeline</h4>",
    notes_ui + "\n                    <h4 className=\"text-sm font-black text-[#0a0d16] uppercase tracking-wider mb-4 border-b border-slate-100 pb-3\">Location Timeline</h4>"
)

with open("apps/admin/src/app/(portal)/components/ShipmentDetailModal.tsx", "w") as f:
    f.write(c)
