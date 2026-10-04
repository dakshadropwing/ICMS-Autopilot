import re

with open("apps/unified-portal/src/app/book/page.tsx", "r") as f:
    c = f.read()

# 1. Sender Full Name & Indian Mobile
c = c.replace(
    "{/* Sender Full Name & Indian Mobile */}\n                        <div className=\"grid grid-cols-1 sm:grid-cols-2 gap-2.5\">",
    "{/* Sender Full Name & Indian Mobile */}\n                        <div className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 ${senderAddressPending ? 'hidden' : ''}`}>"
)

# 2. Sender Email
c = c.replace(
    "<div>\n                            <label className={LABEL}>Email Address</label>",
    "<div className={senderAddressPending ? 'hidden' : ''}>\n                            <label className={LABEL}>Email Address</label>"
)

# 3. Pickup Address Line 1 & Line 2
c = c.replace(
    "{/* Pickup Address Line 1 & Line 2 */}\n                        <div className=\"grid grid-cols-1 sm:grid-cols-2 gap-2.5\">",
    "{/* Pickup Address Line 1 & Line 2 */}\n                        <div className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 ${senderAddressPending ? 'hidden' : ''}`}>"
)

# 4. City & State
c = c.replace(
    "{/* City & State (Locked based on PIN code resolution) */}\n                        <div className=\"grid grid-cols-1 sm:grid-cols-2 gap-2.5\">",
    "{/* City & State (Locked based on PIN code resolution) */}\n                        <div className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 ${senderAddressPending ? 'hidden' : ''}`}>"
)

# 5. Save Pickup Address
c = c.replace(
    "{/* Save Pickup Address to Saved Addresses */}\n                        <div className=\"bg-[",
    "{/* Save Pickup Address to Saved Addresses */}\n                        <div className={`bg-["
)
c = c.replace(
    "                        <div className={`bg-[#F6FAF6] border border-brand/20 rounded-xl p-2.5 transition-all\">",
    "                        <div className={`bg-[#F6FAF6] border border-brand/20 rounded-xl p-2.5 transition-all ${senderAddressPending ? 'hidden' : ''}`}>"
)

# 6. Receiver Grids
c = c.replace(
    "{/* Receiver Name & Phone */}\n                      <div className=\"grid grid-cols-1 sm:grid-cols-2 gap-3\">",
    "{/* Receiver Name & Phone */}\n                      <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 ${receiverAddressPending ? 'hidden' : ''}`}>"
)
c = c.replace(
    "{/* Receiver Email & Address Line 1 */}\n                      <div className=\"grid grid-cols-1 sm:grid-cols-2 gap-3\">",
    "{/* Receiver Email & Address Line 1 */}\n                      <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 ${receiverAddressPending ? 'hidden' : ''}`}>"
)
c = c.replace(
    "{/* Receiver City & State */}\n                      <div className=\"grid grid-cols-1 sm:grid-cols-2 gap-3\">",
    "{/* Receiver City & State */}\n                      <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 ${receiverAddressPending ? 'hidden' : ''}`}>"
)
c = c.replace(
    "{/* Save Receiver Address */}\n                      <div className=\"bg-brand-light/60 border border-brand/20 rounded-xl p-2.5 transition-all\">",
    "{/* Save Receiver Address */}\n                      <div className={`bg-brand-light/60 border border-brand/20 rounded-xl p-2.5 transition-all ${receiverAddressPending ? 'hidden' : ''}`}>"
)


with open("apps/unified-portal/src/app/book/page.tsx", "w") as f:
    f.write(c)

