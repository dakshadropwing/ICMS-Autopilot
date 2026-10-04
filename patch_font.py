import re

with open("apps/unified-portal/src/app/layout.tsx", "r") as f:
    c = f.read()

# Replace Manrope/Sora with Inter
c = re.sub(
    r'import \{ Manrope, Sora \} from "next/font/google";',
    'import { Inter } from "next/font/google";',
    c
)

c = re.sub(
    r'// Body copy: Manrope.*?display: "swap",\n\}\);',
    'const inter = Inter({\n  subsets: ["latin"],\n  variable: "--font-inter",\n  display: "swap",\n});',
    c,
    flags=re.DOTALL
)

c = re.sub(
    r'// Headings: Sora.*?\nconst sora = Sora\(.*?\n\}\);',
    '',
    c,
    flags=re.DOTALL
)

c = c.replace(
    'className={`${manrope.variable} ${sora.variable}`}',
    'className={`${inter.variable}`}'
)

c = c.replace(
    'style={{ fontFamily: "var(--font-body), \'Manrope\', system-ui, sans-serif" }}',
    'style={{ fontFamily: "var(--font-inter), \'Inter\', system-ui, sans-serif" }}'
)

with open("apps/unified-portal/src/app/layout.tsx", "w") as f:
    f.write(c)

