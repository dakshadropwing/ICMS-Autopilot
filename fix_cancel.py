import re

with open('apps/admin/src/app/(portal)/components/CreateBookingSection.tsx', 'r') as f:
    content = f.read()

content = re.sub(r'<button type="button" onClick=\{[^}]*\}\s*className="bg-\[\#e53e3e\][^>]*>\s*</button>', '', content, flags=re.DOTALL)

with open('apps/admin/src/app/(portal)/components/CreateBookingSection.tsx', 'w') as f:
    f.write(content)

print("Empty cancel button removed!")
