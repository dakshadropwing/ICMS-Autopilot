with open("apps/unified-portal/src/app/book/page.tsx", "r") as f:
    c = f.read()

# 1. Hydration
hydration_old = """          if (d.receiverAddressPending !== undefined) {
            setReceiverAddressPending(!!d.receiverAddressPending);
          }"""
hydration_new = """          if (d.receiverAddressPending !== undefined) {
            setReceiverAddressPending(!!d.receiverAddressPending);
          }
          if (d.senderAddressPending !== undefined) {
            setSenderAddressPending(!!d.senderAddressPending);
          }
          if (d.weightPending !== undefined) {
            setWeightPending(!!d.weightPending);
          }"""
c = c.replace(hydration_old, hydration_new)

# 2. draftData saving
draft_data_old = """        receiver,
        receiverAddressPending,
        paymentMethod,"""
draft_data_new = """        receiver,
        receiverAddressPending,
        senderAddressPending,
        weightPending,
        paymentMethod,"""
c = c.replace(draft_data_old, draft_data_new)

# 3. Dependencies
deps_old = """totalPrice, days, sender, receiver, receiverAddressPending, paymentMethod, upiId, useWallet"""
deps_new = """totalPrice, days, sender, receiver, receiverAddressPending, senderAddressPending, weightPending, paymentMethod, upiId, useWallet"""
c = c.replace(deps_old, deps_new)

# 4. handleResetDraft
reset_old = """    setReceiverAddressPending(false);"""
reset_new = """    setReceiverAddressPending(false);
    setSenderAddressPending(false);
    setWeightPending(false);"""
c = c.replace(reset_old, reset_new)

with open("apps/unified-portal/src/app/book/page.tsx", "w") as f:
    f.write(c)
