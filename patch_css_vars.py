import re

with open('apps/admin/src/app/globals.css', 'r') as f:
    content = f.read()

# Add surface vars to light mode
content = content.replace(
    '--bg-page:        #faf9f6;',
    '--bg-page:        #faf9f6;\n  --bg-surface:     #f8fafc;\n  --bg-surface-hover: #f1f5f9;'
)

# Add surface vars to dark mode
content = content.replace(
    '--bg-page:        #000000;',
    '--bg-page:        #000000;\n  --bg-surface:     #050806;\n  --bg-surface-hover: #080c09;'
)

with open('apps/admin/src/app/globals.css', 'w') as f:
    f.write(content)

print("Updated CSS vars")
