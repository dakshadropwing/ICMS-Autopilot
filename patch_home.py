import re

with open("apps/unified-portal/src/components/website/HomeClient.tsx", "r") as f:
    c = f.read()

import_statement = "import HeroAirplane from '../HeroAirplane';\n"
if "import HeroAirplane" not in c:
    c = c.replace("import { motion, AnimatePresence } from 'framer-motion';", "import { motion, AnimatePresence } from 'framer-motion';\n" + import_statement)

# Inject HeroAirplane
target = """<div aria-hidden="true" className="pointer-events-none absolute inset-0 fx fx-grain" />
        </div>"""
replacement = """<div aria-hidden="true" className="pointer-events-none absolute inset-0 fx fx-grain" />
          <HeroAirplane />
        </div>"""

c = c.replace(target, replacement)

with open("apps/unified-portal/src/components/website/HomeClient.tsx", "w") as f:
    f.write(c)
