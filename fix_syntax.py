import re

with open("apps/unified-portal/src/app/book/page.tsx", "r") as f:
    content = f.read()

# Remove the broken `</>)}` parts that I injected
content = content.replace("</>\n                        )}\n\n                        {/* Sender Email & Auto-resolving Indian PIN Code */}", "{/* Sender Email & Auto-resolving Indian PIN Code */}")
content = content.replace("</>\n                        )}\n\n                        {!senderAddressPending && (\n                        <>\n                        {/* City & State (Locked based on PIN code resolution) */}", "{/* City & State (Locked based on PIN code resolution) */}")
content = content.replace("</>\n                        )}\n\n                        {!senderAddressPending && (\n                        <>\n                        {/* Save Pickup Address to Saved Addresses */}", "{/* Save Pickup Address to Saved Addresses */}")
content = content.replace("</>\n                        )}\n\n                        {/* Pickup Schedule */}", "{/* Pickup Schedule */}")
content = content.replace("</>\n                      )}\n\n                      {!receiverAddressPending && (\n                      <>\n                      {/* Receiver Email & Address Line 1 */}", "{/* Receiver Email & Address Line 1 */}")
content = content.replace("</>\n                      )}\n\n                      {!receiverAddressPending && (\n                      <>\n                      {/* Receiver City & State */}", "{/* Receiver City & State */}")
content = content.replace("</>\n                      )}\n\n                      {!receiverAddressPending && (\n                      <>\n                      {/* Save Receiver Address */}", "{/* Save Receiver Address */}")
content = content.replace("</>\n                      )}\n                    </div>\n                  </SectionCard>\n\n                  {/* Column 3:", "                    </div>\n                  </SectionCard>\n\n                  {/* Column 3:")

# Also remove the `{...}` around the email section if they were dangling
content = content.replace("{!senderAddressPending && (\n                          <div>\n                            <label className={LABEL}>Email Address</label>", "<div>\n                            <label className={LABEL}>Email Address</label>")
content = content.replace("                              </p>\n                            )}\n                          </div>\n                          )}", "                              </p>\n                            )}\n                          </div>")

# And any opening ones that actually succeeded
content = content.replace("{!senderAddressPending && (\n                        <>\n                        {/* Pickup Address Line 1 & Line 2 */}", "{/* Pickup Address Line 1 & Line 2 */}")
content = content.replace("{!receiverAddressPending && (\n                      <>\n                      {/* Receiver Name & Phone */}", "{/* Receiver Name & Phone */}")


with open("apps/unified-portal/src/app/book/page.tsx", "w") as f:
    f.write(content)
