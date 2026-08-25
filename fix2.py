import re
import os

files = [
    'frontend/src/app/page.tsx',
    'frontend/src/app/about/page.tsx',
    'frontend/src/app/contact/page.tsx',
    'frontend/src/app/service/page.tsx',
    'frontend/src/app/faq/page.tsx',
]

for file in files:
    if os.path.exists(file):
        with open(file, 'r', encoding='utf-8') as f:
            content = f.read()
        
        # fix minLength and maxLength
        content = re.sub(r'minLength="([0-9]+)"', r'minLength={\1}', content)
        content = re.sub(r'maxLength="([0-9]+)"', r'maxLength={\1}', content)
        
        # fix aria-valuenow if it is still a string
        content = re.sub(r'aria-valuenow="([0-9]*)"', r'aria-valuenow={\1}', content)
        content = content.replace('aria-valuenow={}', 'aria-valuenow={0}')
        content = content.replace('aria-valuemin={}', 'aria-valuemin={0}')
        content = content.replace('aria-valuemax={}', 'aria-valuemax={0}')
        content = content.replace('maxLength={}', 'maxLength={0}')
        content = content.replace('minLength={}', 'minLength={0}')

        with open(file, 'w', encoding='utf-8') as f:
            f.write(content)
        print(f'Fixed numbers in {file}')
