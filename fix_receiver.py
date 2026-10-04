with open("apps/unified-portal/src/app/book/page.tsx", "r") as f:
    c = f.read()

# 1. Hide Recipient Name
c = c.replace(
    "{/* Recipient Detailed Fields (Conditional Requirement) */}\n                      <div>",
    "{/* Recipient Detailed Fields (Conditional Requirement) */}\n                      <div className={receiverAddressPending ? 'hidden' : ''}>"
)

# 2. Hide Phone & Email
c = c.replace(
    "{/* Phone & Email */}\n                      <div className=\"grid grid-cols-1 sm:grid-cols-2 gap-2.5\">",
    "{/* Phone & Email */}\n                      <div className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 ${receiverAddressPending ? 'hidden' : ''}`}>"
)

# 3. Hide Delivery Street Address
c = c.replace(
    "{/* Delivery Street Address */}\n                      <div>",
    "{/* Delivery Street Address */}\n                      <div className={receiverAddressPending ? 'hidden' : ''}>"
)

# 4. Hide City & State
c = c.replace(
    "{/* City & State */}\n                      <div className=\"grid grid-cols-1 sm:grid-cols-2 gap-2.5\">",
    "{/* City & State */}\n                      <div className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 ${receiverAddressPending ? 'hidden' : ''}`}>"
)

with open("apps/unified-portal/src/app/book/page.tsx", "w") as f:
    f.write(c)

