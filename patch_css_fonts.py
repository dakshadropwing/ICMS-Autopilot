with open("apps/unified-portal/src/app/globals.css", "r") as f:
    c = f.read()

c = c.replace("var(--font-body), 'Manrope', system-ui, sans-serif", "var(--font-inter), 'Inter', system-ui, sans-serif")
c = c.replace("var(--font-display), 'Sora', system-ui, sans-serif", "var(--font-inter), 'Inter', system-ui, sans-serif")

with open("apps/unified-portal/src/app/globals.css", "w") as f:
    f.write(c)

