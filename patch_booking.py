import re

with open("apps/unified-portal/src/app/book/page.tsx", "r") as f:
    content = f.read()

# 1. Hide Sender Name & Phone grid
content = content.replace(
    "{/* Sender Name & Mobile Number */}",
    "{!senderAddressPending && (\n                        <>\n                        {/* Sender Name & Mobile Number */}"
)

# Wait, Email and Pincode are in the same grid. Let's just wrap the Email div.
content = content.replace(
    """<div>
                            <label className={LABEL}>Email Address</label>""",
    """{!senderAddressPending && (
                          <div>
                            <label className={LABEL}>Email Address</label>"""
)
content = content.replace(
    """{fieldErrors.sender_email && (
                              <p className="text-[11px] text-red-600 font-bold mt-1 flex items-center gap-1">
                                <AlertCircle size={11} /> {fieldErrors.sender_email}
                              </p>
                            )}
                          </div>""",
    """{fieldErrors.sender_email && (
                              <p className="text-[11px] text-red-600 font-bold mt-1 flex items-center gap-1">
                                <AlertCircle size={11} /> {fieldErrors.sender_email}
                              </p>
                            )}
                          </div>
                          )}"""
)

# Close the `<>` for the Sender Name & Mobile Number grid right before the Email & Pincode grid
content = content.replace(
    "{/* Sender Email & Auto-resolving Indian PIN Code */}",
    "</>\n                        )}\n\n                        {/* Sender Email & Auto-resolving Indian PIN Code */}"
)

# 2. Hide Line 1 & Line 2 Grid
content = content.replace(
    "{/* Pickup Address Line 1 & Line 2 */}",
    "{!senderAddressPending && (\n                        <>\n                        {/* Pickup Address Line 1 & Line 2 */}"
)
content = content.replace(
    "{/* City & State (Locked based on PIN code resolution) */}",
    "</>\n                        )}\n\n                        {!senderAddressPending && (\n                        <>\n                        {/* City & State (Locked based on PIN code resolution) */}"
)
content = content.replace(
    "{/* Save Pickup Address to Saved Addresses */}",
    "</>\n                        )}\n\n                        {!senderAddressPending && (\n                        <>\n                        {/* Save Pickup Address to Saved Addresses */}"
)
content = content.replace(
    "{/* Pickup Schedule */}",
    "</>\n                        )}\n\n                        {/* Pickup Schedule */}"
)

# 3. For Receiver: Hide the Saved Addresses selector if pending
# Wait, it already has `{!receiverAddressPending && savedReceiverAddresses.length > 0 && (`.

# 4. Hide Receiver Grid 1 (Name & Phone)
content = content.replace(
    "{/* Receiver Name & Phone */}",
    "{!receiverAddressPending && (\n                      <>\n                      {/* Receiver Name & Phone */}"
)
content = content.replace(
    "{/* Receiver Email & Address Line 1 */}",
    "</>\n                      )}\n\n                      {!receiverAddressPending && (\n                      <>\n                      {/* Receiver Email & Address Line 1 */}"
)
content = content.replace(
    "{/* Receiver City & State */}",
    "</>\n                      )}\n\n                      {!receiverAddressPending && (\n                      <>\n                      {/* Receiver City & State */}"
)
content = content.replace(
    "{/* Save Receiver Address */}",
    "</>\n                      )}\n\n                      {!receiverAddressPending && (\n                      <>\n                      {/* Save Receiver Address */}"
)
content = content.replace(
    "                    </div>\n                  </SectionCard>\n\n                  {/* Column 3:",
    "</>\n                      )}\n                    </div>\n                  </SectionCard>\n\n                  {/* Column 3:"
)


with open("apps/unified-portal/src/app/book/page.tsx", "w") as f:
    f.write(content)
