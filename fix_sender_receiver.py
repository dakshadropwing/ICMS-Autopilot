import re

with open("apps/unified-portal/src/app/book/page.tsx", "r") as f:
    c = f.read()

# 1. Sender Full Name & Indian Mobile
c = c.replace(
    "{/* Sender Full Name & Indian Mobile */}\n                        <div className=\"grid grid-cols-1 sm:grid-cols-2 gap-2.5\">",
    "{/* Sender Full Name & Indian Mobile */}\n                        {!senderAddressPending && (\n                        <div className=\"grid grid-cols-1 sm:grid-cols-2 gap-2.5\">"
)
c = c.replace(
    "                          </div>\n                        </div>\n\n                        {/* Sender Email & Auto-resolving Indian PIN Code */}",
    "                          </div>\n                        </div>\n                        )}\n\n                        {/* Sender Email & Auto-resolving Indian PIN Code */}"
)

# 2. Sender Email
c = c.replace(
    "                        {/* Sender Email & Auto-resolving Indian PIN Code */}\n                        <div className=\"grid grid-cols-1 sm:grid-cols-2 gap-2.5\">\n                          <div>\n                            <label className={LABEL}>Email Address</label>",
    "                        {/* Sender Email & Auto-resolving Indian PIN Code */}\n                        <div className=\"grid grid-cols-1 sm:grid-cols-2 gap-2.5\">\n                          {senderAddressPending ? <div></div> : (\n                          <div>\n                            <label className={LABEL}>Email Address</label>"
)
c = c.replace(
    "                            )} \n                          </div>\n                          <div>\n                            <div className=\"flex items-center justify-between mb-1\">\n                              <label className={LABEL}>Origin PIN Code *</label>",
    "                            )} \n                          </div>\n                          )}\n                          <div>\n                            <div className=\"flex items-center justify-between mb-1\">\n                              <label className={LABEL}>Origin PIN Code *</label>"
)
# Wait, let's check if the whitespace in the `replace` target is exactly matching.
# It's better to use regex for robust replacement.
