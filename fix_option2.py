import re

with open("apps/unified-portal/src/app/book/page.tsx", "r") as f:
    content = f.read()

# I need to wrap the sender fields in `{!senderAddressPending && (...)}`
# And the receiver fields in `{!receiverAddressPending && (...)}`

