import re

with open("apps/unified-portal/src/components/SavedAddressModal.tsx", "r") as f:
    c = f.read()

c = c.replace('rounded-xl', 'rounded-md')
c = c.replace('py-2.5', 'py-1.5')
c = c.replace('gap-3', 'gap-2')
c = c.replace('pt-3 flex gap-3', 'pt-3 flex gap-2')

with open("apps/unified-portal/src/components/SavedAddressModal.tsx", "w") as f:
    f.write(c)
