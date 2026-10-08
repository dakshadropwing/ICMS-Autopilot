import re

with open('apps/admin/src/app/globals.css', 'r') as f:
    content = f.read()

content = content.replace(
    '--bg-page:        #0b100d;',
    '--bg-page:        #0b100d;\n  --bg-surface:     #121a15;\n  --bg-surface-hover: #1b2620;'
)

with open('apps/admin/src/app/globals.css', 'w') as f:
    f.write(content)

print("Updated CSS vars dark")
