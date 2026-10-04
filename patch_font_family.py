import re
import os

with open("apps/unified-portal/src/app/layout.tsx", "r") as f:
    c = f.read()

c = c.replace('import { Inter } from "next/font/google";', 'import { Outfit } from "next/font/google";')
c = c.replace('const inter = Inter({', 'const outfit = Outfit({')
c = c.replace('variable: "--font-inter",', 'variable: "--font-outfit",')
c = c.replace('${inter.variable}', '${outfit.variable}')

with open("apps/unified-portal/src/app/layout.tsx", "w") as f:
    f.write(c)

with open("apps/unified-portal/src/app/globals.css", "r") as f:
    css = f.read()

css = css.replace('var(--font-inter)', 'var(--font-outfit)')

with open("apps/unified-portal/src/app/globals.css", "w") as f:
    f.write(css)

