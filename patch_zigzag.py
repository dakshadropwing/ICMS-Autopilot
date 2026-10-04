import re

with open("apps/unified-portal/src/components/HeroAirplane.tsx", "r") as f:
    c = f.read()

# Replace speed
c = re.sub(r'const speed = 0\.35;', 'const speed = 0.25;', c)

# Replace radiusX and radiusZ slightly to fit the zigzag better
c = re.sub(r'const radiusX = isMobile \? viewport\.width \* 0\.4 : 5\.0;', 'const radiusX = isMobile ? viewport.width * 0.4 : 4.5;', c)
c = re.sub(r'const radiusZ = 3\.5;', 'const radiusZ = 4.0;', c)

# Replace the getPos function
old_getPos = """    const getPos = (time: number) => {
      return new THREE.Vector3(
        Math.sin(time * speed) * radiusX,
        Math.cos(time * speed * 1.5) * 0.8,
        Math.sin(time * speed * 2) * radiusZ
      );
    };"""

new_getPos = """    const getPos = (time: number) => {
      return new THREE.Vector3(
        // Zigzag: fast left-right sweeping (3x frequency)
        Math.sin(time * speed * 3) * radiusX,
        // Altitude bobbing
        Math.cos(time * speed * 2) * 1.0,
        // Slow depth orbit (1x frequency)
        Math.cos(time * speed) * radiusZ
      );
    };"""
c = c.replace(old_getPos, new_getPos)

# Replace the derivatives
old_derivs = """    // 2. Calculate dynamic banking (roll)
    const dx = Math.cos(t * speed) * radiusX * speed;
    const dz = Math.cos(t * speed * 2) * 2 * radiusZ * speed;
    const ddx = -Math.sin(t * speed) * radiusX * speed * speed;
    const ddz = -Math.sin(t * speed * 2) * 4 * radiusZ * speed * speed;"""

new_derivs = """    // 2. Calculate dynamic banking (roll) matching the zigzag derivatives
    const dx = Math.cos(t * speed * 3) * 3 * radiusX * speed;
    const dz = -Math.sin(t * speed) * radiusZ * speed;
    const ddx = -Math.sin(t * speed * 3) * 9 * radiusX * speed * speed;
    const ddz = -Math.cos(t * speed) * radiusZ * speed * speed;"""
c = c.replace(old_derivs, new_derivs)

with open("apps/unified-portal/src/components/HeroAirplane.tsx", "w") as f:
    f.write(c)

