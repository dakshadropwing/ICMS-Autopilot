with open("apps/unified-portal/src/components/HeroAirplane.tsx", "r") as f:
    c = f.read()

c = c.replace("{/* Z-index 50 ensures it flies over the calculator and text, fully visible */}", "")

with open("apps/unified-portal/src/components/HeroAirplane.tsx", "w") as f:
    f.write(c)

