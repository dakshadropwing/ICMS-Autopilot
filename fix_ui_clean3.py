with open("apps/unified-portal/src/app/book/page.tsx", "r") as f:
    c = f.read()

start_marker = "{/* Combined Booking Mode Selector — one choice covers BOTH pickup (sender) and delivery (receiver) details */}"
end_marker = "                        {senderAddressPending && ("

start_idx = c.find(start_marker)
end_idx = c.find(end_marker)

new_toggle = """{/* Combined Booking Mode Selector — one choice covers BOTH pickup (sender) and delivery (receiver) details */}
                        <div className="space-y-2 mb-2">
                          <label className={LABEL}>Choose Booking Option</label>
                          <div className="flex bg-gray-100 p-1 rounded-xl">
                            <button
                              type="button"
                              onClick={() => {
                                setSenderAddressPending(false);
                                setReceiverAddressPending(false);
                                setFieldErrors({});
                              }}
                              className={`flex-1 text-xs font-bold py-2 px-3 rounded-lg transition-all ${!senderAddressPending ? 'bg-white text-ink shadow-sm' : 'text-gray-500 hover:text-ink cursor-pointer'}`}
                            >
                              Standard Booking
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSenderAddressPending(true);
                                setReceiverAddressPending(true);
                                setFieldErrors({});
                              }}
                              className={`flex-1 text-xs font-bold py-2 px-3 rounded-lg transition-all flex justify-center items-center gap-1.5 ${senderAddressPending ? 'bg-white text-amber-700 shadow-sm border border-amber-100' : 'text-gray-500 hover:text-ink cursor-pointer'}`}
                            >
                              Quick Booking <span className={`text-[8px] px-1.5 py-0.5 rounded bg-amber-500 text-white uppercase`}>OPS Assisted</span>
                            </button>
                          </div>
                        </div>

"""

c = c[:start_idx] + new_toggle + c[end_idx:]

# 2. Hide irrelevant fields conditionally in the Sender Section
c = c.replace(
    "{/* Sender Full Name & Indian Mobile */}\n                        <div className=\"grid grid-cols-1 sm:grid-cols-2 gap-2.5\">",
    "{/* Sender Full Name & Indian Mobile */}\n                        <div className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 ${senderAddressPending ? 'hidden' : ''}`}>"
)
c = c.replace(
    "<div>\n                            <label className={LABEL}>Email Address</label>",
    "<div className={senderAddressPending ? 'hidden' : ''}>\n                            <label className={LABEL}>Email Address</label>"
)
c = c.replace(
    "{/* Pickup Address Line 1 & Line 2 */}\n                        <div className=\"grid grid-cols-1 sm:grid-cols-2 gap-2.5\">",
    "{/* Pickup Address Line 1 & Line 2 */}\n                        <div className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 ${senderAddressPending ? 'hidden' : ''}`}>"
)
c = c.replace(
    "{/* City & State (Locked based on PIN code resolution) */}\n                        <div className=\"grid grid-cols-1 sm:grid-cols-2 gap-2.5\">",
    "{/* City & State (Locked based on PIN code resolution) */}\n                        <div className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 ${senderAddressPending ? 'hidden' : ''}`}>"
)
c = c.replace(
    "{/* Save Pickup Address to Saved Addresses */}\n                        <div className=\"bg-[",
    "{/* Save Pickup Address to Saved Addresses */}\n                        <div className={`bg-["
)
c = c.replace(
    "                        <div className={`bg-[#F6FAF6] border border-brand/20 rounded-xl p-2.5 transition-all\">",
    "                        <div className={`bg-[#F6FAF6] border border-brand/20 rounded-xl p-2.5 transition-all ${senderAddressPending ? 'hidden' : ''}`}>"
)

# 3. Hide irrelevant fields conditionally in the Receiver Section
# Need to remove the Quick Booking Mode Active banner from Receiver section first
start_rx = c.find("{/* Same Alert for Receiver Section context */}")
end_rx = c.find("                        {/* Receiver Name & Phone */}")
c = c[:start_rx] + c[end_rx:]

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

