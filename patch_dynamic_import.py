import re

with open("apps/unified-portal/src/components/website/HomeClient.tsx", "r") as f:
    c = f.read()

# Replace static import with dynamic import
c = c.replace(
    "import HeroAirplane from '../HeroAirplane';",
    "import dynamic from 'next/dynamic';\nconst HeroAirplane = dynamic(() => import('../HeroAirplane'), { ssr: false });"
)

with open("apps/unified-portal/src/components/website/HomeClient.tsx", "w") as f:
    f.write(c)
