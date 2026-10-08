import os
import glob
import re

portal_dir = 'apps/admin/src/app/(portal)'
page_files = glob.glob(os.path.join(portal_dir, '**', 'page.tsx'), recursive=True)

for path in page_files:
    with open(path, 'r', encoding='utf-8') as f:
        content = f.read()
    
    # We want to find the first top level div after a return (
    # We will search for all returns, but only the main one usually looks like:
    # return (\n    <div className="..."
    
    match = re.search(r'return\s*\(\s*<div className="([^"]+)"', content)
    if match:
        old_class = match.group(1)
        if 'crm-smooth' not in old_class:
            print_classes = [c for c in old_class.split() if 'print:' in c]
            new_class = 'crm-smooth flex flex-col gap-6 sm:-m-4 lg:-m-8 pb-16 ' + ' '.join(print_classes)
            new_class = new_class.strip()
            
            content = content.replace(f'className="{old_class}"', f'className="{new_class}"', 1)
            with open(path, 'w', encoding='utf-8') as f:
                f.write(content)
            print(f"Updated {path}")
        else:
            pass # print(f"Already updated {path}")
