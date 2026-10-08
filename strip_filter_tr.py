import re

file_path = 'apps/admin/src/app/(portal)/components/InvoicesSection.tsx'
with open(file_path, 'r') as f:
    content = f.read()

# The tr we want to remove has class: <tr className="bg-[var(--bg-surface)] border-b border-[var(--border-soft)]">
# Let's just find that string and remove it and the next 40 lines until </tr>
match = re.search(r'<tr className="bg-\[var\(--bg-surface\)\] border-b border-\[var\(--border-soft\)\]">.*?</tr>', content, re.DOTALL)
if match:
    content = content.replace(match.group(0), "")
    print("Successfully removed the inline filter tr!")
else:
    print("Could not find the inline filter tr!")

with open(file_path, 'w') as f:
    f.write(content)
