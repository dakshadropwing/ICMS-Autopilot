import re

with open("apps/unified-portal/src/components/SavedAddressModal.tsx", "r") as f:
    c = f.read()

c = c.replace('uppercase tracking-wider ', '')

with open("apps/unified-portal/src/components/SavedAddressModal.tsx", "w") as f:
    f.write(c)
