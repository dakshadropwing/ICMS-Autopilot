import re
with open("apps/unified-portal/src/components/website/HomeClient.tsx", "r") as f:
    c = f.read()

import_stmt = "import { ErrorBoundary } from '../ErrorBoundary';\n"
if import_stmt not in c:
    c = c.replace("import HeroAirplane from '../HeroAirplane';", "import HeroAirplane from '../HeroAirplane';\n" + import_stmt)

c = c.replace("<HeroAirplane />", "<ErrorBoundary><HeroAirplane /></ErrorBoundary>")

with open("apps/unified-portal/src/components/website/HomeClient.tsx", "w") as f:
    f.write(c)
