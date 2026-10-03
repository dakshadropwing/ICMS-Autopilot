import re

with open("apps/admin/src/app/globals.css", "r") as f:
    css = f.read()

# Replace variables
css = re.sub(r'--brand-primary:\s*#[a-fA-F0-9]+;', '--brand-primary: #111111;', css)
css = re.sub(r'--brand-hover:\s*#[a-fA-F0-9]+;', '--brand-hover: #333333;', css)
css = re.sub(r'--bg-page:\s*#[a-fA-F0-9]+;', '--bg-page: #FBFBFA;', css)
css = re.sub(r'--bg-card:\s*#[a-fA-F0-9]+;', '--bg-card: #FFFFFF;', css)
css = re.sub(r'--bg-sidebar:\s*#[a-fA-F0-9]+;', '--bg-sidebar: #F7F6F3;', css)
css = re.sub(r'--border-default:\s*#[a-fA-F0-9]+;', '--border-default: #EAEAEA;', css)
css = re.sub(r'--border-strong:\s*#[a-fA-F0-9]+;', '--border-strong: #DDDDDD;', css)
css = re.sub(r'--radius-sm:\s*[0-9.]+rem;', '--radius-sm: 4px;', css)
css = re.sub(r'--radius-md:\s*[0-9.]+rem;', '--radius-md: 6px;', css)
css = re.sub(r'--radius-lg:\s*[0-9.]+rem;', '--radius-lg: 8px;', css)
css = re.sub(r'--radius-xl:\s*[0-9.]+rem;', '--radius-xl: 12px;', css)
css = re.sub(r'--shadow-sm:\s*[^;]+;', '--shadow-sm: 0 1px 2px rgba(0,0,0,0.02);', css)
css = re.sub(r'--shadow-md:\s*[^;]+;', '--shadow-md: 0 4px 12px rgba(0,0,0,0.03);', css)

# Enforce fonts
css = re.sub(r'font-family:\s*[^;]+;', "font-family: 'Geist Sans', 'SF Pro Display', -apple-system, sans-serif;", css)
css = re.sub(r'font-family: ui-monospace, monospace;', "font-family: 'Geist Mono', 'SF Mono', monospace;", css)

# Remove drop shadows on cards
css = re.sub(r'box-shadow:\s*var\(--shadow-[^;]+\);', 'box-shadow: none;', css)
css = re.sub(r'\.card \{[^}]+\}', '.card { background: var(--bg-card); border: 1px solid var(--border-default); border-radius: var(--radius-lg); overflow: hidden; }', css)

# Muted pastels for badges
css = re.sub(r'\.badge \{[^}]+\}', '.badge { display: inline-flex; align-items: center; padding: 0.15rem 0.5rem; border-radius: 999px; font-size: 0.7rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; background: #E1F3FE; color: #1F6C9F; }', css)

# Form element tweaks
css = re.sub(r'border-radius: 9999px;', 'border-radius: var(--radius-sm);', css)
css = re.sub(r'border-radius: 999px;', 'border-radius: var(--radius-sm);', css)

# Button styling
css = re.sub(r'\.btn-primary \{[^}]+\}', '.btn-primary { display: inline-flex; align-items: center; justify-content: center; background: #111111; color: #FFFFFF; font-weight: 500; border-radius: 6px; padding: 0.5rem 1rem; transition: transform 200ms ease, background 200ms ease; border: none; }\n.btn-primary:hover { background: #333333; transform: scale(0.98); }', css)

# Clean up premium bezel
css = re.sub(r'\.premium-bezel \{[^}]+\}', '.premium-bezel { background-color: var(--bg-card); border: 1px solid var(--border-default) !important; border-radius: 8px !important; box-shadow: none !important; margin: 0.375rem; }', css)
css = re.sub(r'\.premium-bezel:hover \{[^}]+\}', '.premium-bezel:hover { box-shadow: 0 4px 12px rgba(0,0,0,0.03) !important; transform: translateY(-1px); }', css)

with open("apps/admin/src/app/globals.css", "w") as f:
    f.write(css)

