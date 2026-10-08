import os
import re

components_dir = 'apps/admin/src/app/(portal)/components'
files_to_fix = [
    'DashboardSection.tsx',
    'DayEndReportSection.tsx',
    'InvoicesSection.tsx',
    'ManifestSection.tsx',
    'PackageCategoriesSection.tsx',
    'PaymentsSection.tsx',
    'RateCalculatorSection.tsx',
    'ReceiverMasterSection.tsx',
    'SenderMasterSection.tsx',
    'SettingsSection.tsx',
    'TrackingSection.tsx'
]

for file_name in files_to_fix:
    path = os.path.join(components_dir, file_name)
    with open(path, 'r', encoding='utf-8') as f:
        content = f.read()
    
    # We want to find the top level div, which is usually right after `return (`
    # E.g., `return (\n    <div className="w-full mx-auto flex flex-col gap-5">`
    
    # We can use regex: return\s*\(\s*<div className="([^"]+)"
    
    match = re.search(r'return\s*\(\s*<div className="([^"]+)"', content)
    if match:
        old_class = match.group(1)
        if 'crm-smooth' not in old_class:
            # Check if it has print classes, preserve them
            print_classes = [c for c in old_class.split() if 'print:' in c]
            
            new_class = 'crm-smooth flex flex-col gap-6 sm:-m-4 lg:-m-8 pb-16 ' + ' '.join(print_classes)
            new_class = new_class.strip()
            
            content = content.replace(f'className="{old_class}"', f'className="{new_class}"', 1)
            with open(path, 'w', encoding='utf-8') as f:
                f.write(content)
            print(f"Updated {file_name}")
        else:
            print(f"Already updated {file_name}")
    else:
        print(f"Could not find top level div in {file_name}")
