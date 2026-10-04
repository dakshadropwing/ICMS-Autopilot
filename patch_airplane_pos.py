import re

with open("apps/unified-portal/src/components/HeroAirplane.tsx", "r") as f:
    c = f.read()

# Change centerX
c = re.sub(r'const centerX = isMobile \? 0 : [0-9.]+;', 'const centerX = isMobile ? 0 : -2.5;', c)

# Change centerY
c = re.sub(r'const centerY = [0-9.-]+;', 'const centerY = 0.5;', c)

# Change radiusX
c = re.sub(r'const radiusX = isMobile \? viewport\.width \* 0\.35 : [0-9.]+;', 'const radiusX = isMobile ? viewport.width * 0.35 : 4.5;', c)

with open("apps/unified-portal/src/components/HeroAirplane.tsx", "w") as f:
    f.write(c)

