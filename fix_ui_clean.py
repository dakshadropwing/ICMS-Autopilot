import re

with open("apps/unified-portal/src/app/book/page.tsx", "r") as f:
    c = f.read()

# 1. Replace the bulky Option 1 / Option 2 cards with a clean segmented pill toggle
old_toggle = """                        {/* Combined Booking Mode Selector — one choice covers BOTH pickup (sender) and delivery (receiver) details */}
                        <div className="space-y-2">
                          <label className={LABEL}>Choose Booking Option</label>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {/* Option 1: Standard Full Details */}
                            <div
                              onClick={() => {
                                setSenderAddressPending(false);
                                setReceiverAddressPending(false);
                                setFieldErrors({});
                              }}
                              className={`cursor-pointer rounded-xl p-3.5 border-2 transition-all flex flex-col justify-between ${
                                !senderAddressPending && !receiverAddressPending
                                  ? 'bg-emerald-50/40 border-brand ring-2 ring-brand/20 shadow-xs'
                                  : 'bg-white border-gray-200 hover:border-brand/40 text-gray-700'
                              }`}
                            >
                              <div className="flex items-start gap-2.5">
                                <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 transition-all ${
                                  !senderAddressPending && !receiverAddressPending ? 'border-brand bg-brand text-white' : 'border-gray-300 bg-white'
                                }`}>
                                  {!senderAddressPending && !receiverAddressPending && <Check size={12} strokeWidth={3} />}
                                </div>
                                <div>
                                  <div className="text-xs font-extrabold text-ink flex items-center gap-1.5">
                                    <span>Option 1: Complete Details Now</span>
                                  </div>
                                  <p className="text-[11px] text-ink-soft mt-0.5 leading-snug">
                                    I have both the pickup and delivery address, contact name & phone number ready now.
                                  </p>
                                </div>
                              </div>
                            </div>

                            {/* Option 2: Quick Booking (Address Later) */}
                            <div
                              onClick={() => {
                                setSenderAddressPending(true);
                                setReceiverAddressPending(true);
                                setFieldErrors({});
                              }}
                              className={`cursor-pointer rounded-xl p-3.5 border-2 transition-all flex flex-col justify-between ${
                                senderAddressPending && receiverAddressPending
                                  ? 'bg-amber-50/60 border-amber-500 ring-2 ring-amber-500/20 shadow-xs'
                                  : 'bg-white border-gray-200 hover:border-amber-400 text-gray-700'
                              }`}
                            >
                              <div className="flex items-start gap-2.5">
                                <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 transition-all ${
                                  senderAddressPending && receiverAddressPending ? 'border-amber-600 bg-amber-600 text-white' : 'border-gray-300 bg-white'
                                }`}>
                                  {senderAddressPending && receiverAddressPending && <Check size={12} strokeWidth={3} />}
                                </div>
                                <div>
                                  <div className="text-xs font-extrabold text-ink flex items-center gap-1.5">
                                    <span>Option 2: Quick Booking</span>
                                    <span className="bg-amber-500 text-white text-[9px] px-1.5 py-0.5 rounded-sm uppercase tracking-wider">OPS Assisted</span>
                                  </div>
                                  <p className="text-[11px] text-ink-soft mt-0.5 leading-snug">
                                    Book now — our team will call you to confirm both the pickup and delivery address details.
                                  </p>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Quick Booking Active Alert */}
                        {(senderAddressPending || receiverAddressPending) && (
                          <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 text-xs text-amber-900 flex items-start gap-2 mb-2">
                            <AlertCircle size={15} className="text-amber-600 shrink-0 mt-0.5" />
                            <div className="leading-snug">
                              <span className="font-extrabold block mb-1">Quick Booking Mode Active</span>
                              Your shipment is booked for destination <strong>{destinationCountry || 'Destination'}</strong> {destinationPostal ? `(Postal code: ${destinationPostal})` : '(Postal code: N/A)'}. You can complete booking and payment right away. The detailed recipient address can be filled by UniEx Admin / Operations desk anytime before dispatch.
                            </div>
                          </div>
                        )}"""

new_toggle = """                        {/* Clean Pill Toggle for Booking Mode */}
                        <div className="flex bg-gray-100 p-1 rounded-xl">
                          <button
                            type="button"
                            onClick={() => {
                              setSenderAddressPending(false);
                              setReceiverAddressPending(false);
                              setFieldErrors({});
                            }}
                            className={`flex-1 text-xs font-bold py-2 px-3 rounded-lg transition-all ${!senderAddressPending ? 'bg-white text-ink shadow-sm' : 'text-gray-500 hover:text-ink'}`}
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
                            className={`flex-1 text-xs font-bold py-2 px-3 rounded-lg transition-all flex justify-center items-center gap-1.5 ${senderAddressPending ? 'bg-white text-amber-700 shadow-sm border border-amber-100' : 'text-gray-500 hover:text-ink'}`}
                          >
                            Quick Booking <span className={`text-[8px] px-1.5 py-0.5 rounded bg-amber-500 text-white`}>OPS Assisted</span>
                          </button>
                        </div>"""

c = c.replace(old_toggle, new_toggle)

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
    "{/* Save Pickup Address to Saved Addresses */}\n                        <div className=\"bg-[#F6FAF6]",
    "{/* Save Pickup Address to Saved Addresses */}\n                        <div className={`bg-[#F6FAF6]"
)
c = c.replace(
    "                        <div className={`bg-[#F6FAF6] border border-brand/20 rounded-xl p-2.5 transition-all\">",
    "                        <div className={`bg-[#F6FAF6] border border-brand/20 rounded-xl p-2.5 transition-all ${senderAddressPending ? 'hidden' : ''}`}>"
)

# 3. Hide irrelevant fields conditionally in the Receiver Section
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

# Wait, there's another "Quick Booking Active" banner in the Receiver Section!
old_receiver_banner = """                        {/* Same Alert for Receiver Section context */}
                        {(senderAddressPending || receiverAddressPending) && (
                          <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 text-xs text-amber-900 flex items-start gap-2 mb-2">
                            <AlertCircle size={15} className="text-amber-600 shrink-0 mt-0.5" />
                            <div className="leading-snug">
                              <span className="font-extrabold block mb-1">Quick Booking Mode Active</span>
                              Your shipment is booked for destination <strong>{destinationCountry || 'Destination'}</strong> {destinationPostal ? `(Postal code: ${destinationPostal})` : '(Postal code: N/A)'}. You can complete booking and payment right away. The detailed recipient address can be filled by UniEx Admin / Operations desk anytime before dispatch.
                            </div>
                          </div>
                        )}"""

c = c.replace(old_receiver_banner, "")

with open("apps/unified-portal/src/app/book/page.tsx", "w") as f:
    f.write(c)

