import re
import os

def convert_php_to_jsx(php_content, component_name):
    # Remove <?php ... ?> tags. For simplicity, just wipe them out or replace with empty string
    jsx = re.sub(r'<\?php.*?\?>', '', php_content, flags=re.DOTALL)
    
    # Replace common HTML attributes with React equivalents
    jsx = jsx.replace('class="', 'className="')
    jsx = jsx.replace('for="', 'htmlFor="')
    jsx = jsx.replace('tabindex="', 'tabIndex="')
    
    # Handle self-closing tags
    for tag in ['img', 'input', 'hr', 'br', 'link', 'meta']:
        # This is a rudimentary regex for self-closing tags
        jsx = re.sub(r'(<'+tag+r'\b[^>]*)(?<!/)>', r'\1 />', jsx, flags=re.IGNORECASE)
    
    # Handle inline styles (rudimentary) - just remove them for now to prevent JSX errors, 
    # except we know there are some background-image styles.
    # Actually, a better way is to replace style="..." with style={{}}
    # But it's complex to parse CSS in python. Let's just remove them for this automatic pass.
    jsx = re.sub(r'style="[^"]*"', '', jsx)
    
    # Wrap in React component
    template = f"""import React from 'react';
import Link from 'next/link';

export default function {component_name}() {{
    return (
        <>
            {jsx}
        </>
    );
}}
"""
    return template

files_to_convert = {
    'application/views/view_home.php': 'frontend/src/app/page.tsx',
    'application/views/view_about.php': 'frontend/src/app/about/page.tsx',
    'application/views/view_contact.php': 'frontend/src/app/contact/page.tsx',
    'application/views/view_service.php': 'frontend/src/app/service/page.tsx',
    'application/views/view_faq.php': 'frontend/src/app/faq/page.tsx',
}

for php_path, tsx_path in files_to_convert.items():
    if os.path.exists(php_path):
        with open(php_path, 'r', encoding='utf-8') as f:
            content = f.read()
        
        comp_name = os.path.basename(tsx_path).replace('.tsx', '').capitalize()
        if comp_name == 'Page':
            comp_name = php_path.split('_')[-1].replace('.php', '').capitalize()
            
        jsx_content = convert_php_to_jsx(content, comp_name)
        
        # Ensure dir exists
        os.makedirs(os.path.dirname(tsx_path), exist_ok=True)
        with open(tsx_path, 'w', encoding='utf-8') as f:
            f.write(jsx_content)
        print(f"Converted {php_path} -> {tsx_path}")
