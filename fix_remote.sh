#!/bin/bash
ssh sibhi@192.168.0.9 "rm -f /home/sibhi/Uniex/apps/admin/src/app/page.tsx"
scp apps/admin/src/app/layout.tsx sibhi@192.168.0.9:/home/sibhi/Uniex/apps/admin/src/app/layout.tsx
ssh sibhi@192.168.0.9 "cd /home/sibhi/Uniex && docker compose build admin && docker compose up -d admin"
