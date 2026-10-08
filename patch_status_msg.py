import re

with open('apps/admin/src/app/(portal)/components/ShipmentDetailModal.tsx', 'r') as f:
    content = f.read()

content = content.replace("const [statusMsg, setStatusMsg] = useState('');", "const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);")
content = content.replace("setStatusMsg('');", "setStatusMsg(null);")
content = content.replace("setStatusMsg('Status updated successfully!');", "setStatusMsg({ type: 'success', text: 'Status updated successfully!' });")
content = content.replace("setStatusMsg(err.message || 'Failed to update status.');", "setStatusMsg({ type: 'error', text: err.message || 'Failed to update status.' });")

# Replace render logic
old_render = """                {statusMsg && (
                  <p className={`text-xs font-bold ${statusMsg.includes('Failed') || statusMsg.includes('Invalid') ? 'text-red-600' : 'text-emerald-700'}`}>
                    {statusMsg}
                  </p>
                )}"""
new_render = """                {statusMsg && (
                  <p className={`text-xs font-bold ${statusMsg.type === 'error' ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {statusMsg.text}
                  </p>
                )}"""

content = content.replace(old_render, new_render)

with open('apps/admin/src/app/(portal)/components/ShipmentDetailModal.tsx', 'w') as f:
    f.write(content)

print("Patched statusMsg")
