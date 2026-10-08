#!/bin/bash
# Just recursively copy the portal directory. SCP handles directories correctly without path evaluation issues.
scp -r apps/admin/src/app/\(portal\) sibhi@192.168.0.9:/home/sibhi/Uniex/apps/admin/src/app/

# Also deploy globals.css
scp apps/admin/src/app/globals.css sibhi@192.168.0.9:/home/sibhi/Uniex/apps/admin/src/app/globals.css

# Make sure we didn't accidentally copy (portal) into (portal) if it already exists, wait, scp -r behavior:
# If target directory exists, it places the source INSIDE the target. So it becomes apps/admin/src/app/(portal)/(portal).
# Let's use rsync instead which is much better!
rsync -avz apps/admin/src/app/\(portal\)/ sibhi@192.168.0.9:/home/sibhi/Uniex/apps/admin/src/app/\(portal\)/
rsync -avz packages/api-client/ sibhi@192.168.0.9:/home/sibhi/Uniex/packages/api-client/

# Trigger build
ssh sibhi@192.168.0.9 "cd /home/sibhi/Uniex && docker compose build admin && docker compose up -d admin"

