import os

source_file = '/home/ashwin/Beyawned/Uniex/apps/admin/src/app/(portal)/live-support/page.tsx'
dest_dir = '/home/ashwin/Beyawned/Uniex/apps/unified-portal/src/app/dashboard/support'
dest_file = f'{dest_dir}/page.tsx'

os.makedirs(dest_dir, exist_ok=True)

with open(source_file, 'r') as f:
    content = f.read()

# Customers don't have an inbox filter, they only see their own conversations.
content = content.replace("const [filter, setFilter] = useState<'inbox' | 'all'>('inbox');", "const [filter, setFilter] = useState<'all'>('all');")

# Remove the filter toggles
filter_toggle_pattern = r"<div style={{ display: 'flex', borderRadius: 6, overflow: 'hidden', border: '1px solid var(--border)' }}>[\s\S]*?</div>"
import re
content = re.sub(filter_toggle_pattern, "", content)

# Remove the status dropdown for the thread header (customers shouldn't change status to open/pending/resolved freely, maybe just close, but let's hide the dropdown for simplicity to avoid agent UI bleeding into customer UI)
status_select_pattern = r"<select[\s\S]*?onChange=\{e => changeStatus[\s\S]*?</select>"
content = re.sub(status_select_pattern, "", content)

# Add "Start Conversation" button
refresh_btn_pattern = r"<button onClick=\{loadList\} className=\"btn btn-secondary\"><RefreshCw size=\{13\} className=\{loading \? 'animate-spin' : ''\} \/>Refresh<\/button>"

content = content.replace(
    '<button onClick={loadList} className="btn btn-secondary"><RefreshCw size={13} className={loading ? \'animate-spin\' : \'\'} />Refresh</button>',
    '<button onClick={loadList} className="btn btn-secondary"><RefreshCw size={13} className={loading ? \'animate-spin\' : \'\'} />Refresh</button>\n            <button onClick={() => { const sub = prompt("Enter conversation subject:"); if (sub) { liveSupportApi.createConversation({ subject: sub, message: "Hello, I need help." }).then(() => loadList()) } }} className="btn btn-primary" style={{ marginLeft: 8 }}>+ New Conversation</button>'
)

# For customers, "mine" is defined as sender_role === 'customer' or similar.
# Wait, in the original it says `const mine = user ? m.sender_id === (user as { id?: number }).id : m.is_staff;`
# For customers, `m.is_staff` is false, and their own ID is the sender_id. So `m.sender_id === user.id` is correct.
# Wait, the `user` object in unified portal might be different. `m.sender_id === user?.id` should work.
# Actually, the original line is: `const mine = user ? m.sender_id === (user as { id?: number }).id : m.is_staff;`
content = content.replace("const mine = user ? m.sender_id === (user as { id?: number }).id : m.is_staff;", "const mine = user ? m.sender_id === (user as { id?: number }).id : !m.is_staff;")

with open(dest_file, 'w') as f:
    f.write(content)

print("Customer live support page created")
