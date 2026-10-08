import os
import glob
import re

components_dir = 'apps/admin/src/app/(portal)/components'
portal_dir = 'apps/admin/src/app/(portal)'

# First, revert changes using git
os.system('git checkout apps/admin/src/app/\(portal\)/')

# Now rewrite the script to preserve existing classes
files_to_fix = []
for root, _, files in os.walk(components_dir):
    for f in files:
        if f.endswith('.tsx'):
            files_to_fix.append(os.path.join(root, f))

page_files = glob.glob(os.path.join(portal_dir, '**', 'page.tsx'), recursive=True)
files_to_fix.extend(page_files)

for path in files_to_fix:
    with open(path, 'r', encoding='utf-8') as f:
        content = f.read()
    
    match = re.search(r'return\s*\(\s*<div className="([^"]+)"', content)
    if match:
        old_class = match.group(1)
        if 'crm-smooth' not in old_class:
            # We want to PRESERVE old_class but add crm-smooth if it's missing.
            # However, for components that just used `w-full mx-auto flex flex-col gap-5`, 
            # maybe the CRM margins `sm:-m-4 lg:-m-8` should be added? 
            # Actually, `crm-smooth` is the main requirement.
            
            # Let's check if the old_class has any flex flex-col gap-*. If so, leave it, just add crm-smooth.
            # If not, just add crm-smooth.
            # Actually, let's just prepend `crm-smooth ` to the existing classes, and maybe `pb-16` if they want the CRM padding.
            
            # CRM Dashboard Section uses: className="crm-smooth flex flex-col gap-6 sm:-m-4 lg:-m-8"
            # Shipments uses: className="crm-smooth flex flex-col gap-6 pb-16"
            
            # The safest is to just add `crm-smooth` and keep their layout intact.
            new_class = f'crm-smooth {old_class}'.strip()
            
            content = content.replace(f'className="{old_class}"', f'className="{new_class}"', 1)
            with open(path, 'w', encoding='utf-8') as f:
                f.write(content)
            print(f"Updated {path}")
