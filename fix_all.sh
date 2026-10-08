#!/bin/bash
# 1. Clean up stray files in remote apps/admin/src/app/
ssh sibhi@192.168.0.9 "cd /home/sibhi/Uniex/apps/admin/src/app && rm -f PackageCategoriesSection.tsx PortalModal.tsx PricingRulesPanel.tsx ShipmentDetailModal.tsx SystemDefaultsStrip.tsx VendorPricingMasterSection.tsx page.tsx RatesAndZonesPanel.tsx"

# 2. Resync all the files that I touched in both sessions, but this time properly escaping `(portal)` using double quotes for scp remote path.
scp "apps/admin/src/app/(portal)/layout.tsx" "sibhi@192.168.0.9:'/home/sibhi/Uniex/apps/admin/src/app/(portal)/layout.tsx'"
scp "apps/admin/src/app/(portal)/page.tsx" "sibhi@192.168.0.9:'/home/sibhi/Uniex/apps/admin/src/app/(portal)/page.tsx'"
scp "apps/admin/src/app/(portal)/components/PortalModal.tsx" "sibhi@192.168.0.9:'/home/sibhi/Uniex/apps/admin/src/app/(portal)/components/PortalModal.tsx'"
scp "apps/admin/src/app/(portal)/components/pricing/PricingRulesPanel.tsx" "sibhi@192.168.0.9:'/home/sibhi/Uniex/apps/admin/src/app/(portal)/components/pricing/PricingRulesPanel.tsx'"
scp "apps/admin/src/app/(portal)/components/pricing/RatesAndZonesPanel.tsx" "sibhi@192.168.0.9:'/home/sibhi/Uniex/apps/admin/src/app/(portal)/components/pricing/RatesAndZonesPanel.tsx'"
scp "apps/admin/src/app/(portal)/components/pricing/SystemDefaultsStrip.tsx" "sibhi@192.168.0.9:'/home/sibhi/Uniex/apps/admin/src/app/(portal)/components/pricing/SystemDefaultsStrip.tsx'"
scp "apps/admin/src/app/(portal)/components/VendorPricingMasterSection.tsx" "sibhi@192.168.0.9:'/home/sibhi/Uniex/apps/admin/src/app/(portal)/components/VendorPricingMasterSection.tsx'"
scp "apps/admin/src/app/(portal)/components/PackageCategoriesSection.tsx" "sibhi@192.168.0.9:'/home/sibhi/Uniex/apps/admin/src/app/(portal)/components/PackageCategoriesSection.tsx'"
scp "apps/admin/src/app/(portal)/components/ShipmentDetailModal.tsx" "sibhi@192.168.0.9:'/home/sibhi/Uniex/apps/admin/src/app/(portal)/components/ShipmentDetailModal.tsx'"
scp "apps/admin/src/app/(portal)/pickup-ops/page.tsx" "sibhi@192.168.0.9:'/home/sibhi/Uniex/apps/admin/src/app/(portal)/pickup-ops/page.tsx'"

# 3. Deploy
ssh sibhi@192.168.0.9 "cd /home/sibhi/Uniex && docker compose build admin && docker compose up -d admin"
