import re

with open("apps/unified-portal/src/app/globals.css", "r") as f:
    css = f.read()

css = css.replace('font-weight: 800;', 'font-weight: 600;')
css = css.replace('font-weight: 700;', 'font-weight: 600;')
css = css.replace('font-weight: 600;', 'font-weight: 500;')

with open("apps/unified-portal/src/app/globals.css", "w") as f:
    f.write(css)
