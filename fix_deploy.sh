#!/bin/bash
# 1. Restore root page.tsx and layout.tsx
scp "apps/admin/src/app/page.tsx" "sibhi@192.168.0.9:/home/sibhi/Uniex/apps/admin/src/app/page.tsx"
scp "apps/admin/src/app/layout.tsx" "sibhi@192.168.0.9:/home/sibhi/Uniex/apps/admin/src/app/layout.tsx"

# 2. Upload portal files correctly
scp "apps/admin/src/app/(portal)/layout.tsx" "sibhi@192.168.0.9:/home/sibhi/Uniex/apps/admin/src/app/(portal)/layout.tsx"
scp "apps/admin/src/app/(portal)/page.tsx" "sibhi@192.168.0.9:/home/sibhi/Uniex/apps/admin/src/app/(portal)/page.tsx"
scp "apps/admin/src/app/(portal)/components/PackageCategoriesSection.tsx" "sibhi@192.168.0.9:/home/sibhi/Uniex/apps/admin/src/app/(portal)/components/PackageCategoriesSection.tsx"
scp "apps/admin/src/app/(portal)/components/ShipmentDetailModal.tsx" "sibhi@192.168.0.9:/home/sibhi/Uniex/apps/admin/src/app/(portal)/components/ShipmentDetailModal.tsx"
scp "apps/admin/src/app/globals.css" "sibhi@192.168.0.9:/home/sibhi/Uniex/apps/admin/src/app/globals.css"

ssh sibhi@192.168.0.9 "cd /home/sibhi/Uniex && docker compose build admin && docker compose up -d admin"
