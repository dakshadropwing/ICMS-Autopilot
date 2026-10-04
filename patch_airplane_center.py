import re

with open("apps/unified-portal/src/components/HeroAirplane.tsx", "r") as f:
    c = f.read()

# Change restCenterX from 2.5 to 0.5
c = re.sub(r'const restCenterX = isMobile \? 0 : 2\.5;', 'const restCenterX = isMobile ? 0 : 0.5;', c)

# Change restPos from (restCenterX, -0.5, 0) to (restCenterX, 0.0, 1.0) 
# Note: Z = 1.0 brings it slightly closer to camera making it appear a bit larger
c = re.sub(r'const restPos = new THREE\.Vector3\(restCenterX, -0\.5, 0\);', 'const restPos = new THREE.Vector3(restCenterX, 0.0, 1.0);', c)
c = re.sub(r'const restTarget = new THREE\.Vector3\(restCenterX, -0\.5, 10\);', 'const restTarget = new THREE.Vector3(restCenterX, 0.0, 10);', c)

with open("apps/unified-portal/src/components/HeroAirplane.tsx", "w") as f:
    f.write(c)

