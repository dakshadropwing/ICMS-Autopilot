import re

with open("apps/unified-portal/src/components/HeroAirplane.tsx", "r") as f:
    c = f.read()

# Fix the rest position manually
old_lines = """    const restCenterX = isMobile ? 0 : 1.8;
    const restPos = new THREE.Vector3(restCenterX, 0.0, 1.0);
    const restTarget = new THREE.Vector3(restCenterX, 0.0, 10); // Look straight out (+Z)"""

new_lines = """    const restCenterX = isMobile ? 0 : 1.8;
    const restCenterY = isMobile ? 0 : -0.2;
    const restPos = new THREE.Vector3(restCenterX, restCenterY, 1.0);
    const restTarget = new THREE.Vector3(restCenterX, restCenterY, 10); // Look straight out (+Z)"""

c = c.replace(old_lines, new_lines)

with open("apps/unified-portal/src/components/HeroAirplane.tsx", "w") as f:
    f.write(c)

