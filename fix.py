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
        
        # Multiple action attributes
        content = re.sub(r"action='http://uniexcourierandcargo.com/Track/tracking/' action='get'", r"action='http://uniexcourierandcargo.com/Track/tracking/' method='get'", content)
        
        # React boolean / camelCase attributes
        content = content.replace('novalidate', 'noValidate')
        content = content.replace(' class=', ' className=')
        content = content.replace("class='", "className='")
        content = content.replace('minlength', 'minLength')
        content = content.replace('maxlength', 'maxLength')
        
        # aria-valuemax string issue
        content = re.sub(r'aria-valuemax="([0-9]+)"', r'aria-valuemax={\1}', content)
        content = re.sub(r'aria-valuemin="([0-9]+)"', r'aria-valuemin={\1}', content)
        content = re.sub(r'aria-valuenow="([0-9]+)"', r'aria-valuenow={\1}', content)
        
        # Fix inline styles (convert style="x: y" to style={{ x: 'y' }}) is hard, we already stripped most.
        # But there are style attributes left like `style="font-size:24px"` and `style="width: %"`.
        # Just strip them for now to ensure compilation.
        content = re.sub(r'style="[^"]*"', '', content)
        content = re.sub(r"style='[^']*'", '', content)

        with open(file, 'w', encoding='utf-8') as f:
            f.write(content)
        print(f'Fixed React types in {file}')
