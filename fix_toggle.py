import re

with open("apps/unified-portal/src/app/book/page.tsx", "r") as f:
    content = f.read()

old_toggle = """{/* Booking Mode Selection */}
                        <div className="mb-6">
                          <label className="block text-[11px] font-extrabold text-ink-soft uppercase tracking-wider mb-2.5">
                            Booking Mode
                          </label>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {/* Option 1: Complete Details */}
                            <div
                              onClick={() => {
                                setSenderAddressPending(false);
                                setReceiverAddressPending(false);
                              }}
                              className={`cursor-pointer rounded-xl p-3.5 border-2 transition-all flex flex-col justify-between ${
                                !senderAddressPending && !receiverAddressPending
                                  ? 'bg-brand-light/20 border-brand ring-2 ring-brand/20 shadow-xs'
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
                                    <span className="bg-amber-500 text-white text-[9px] font-black px-1.5 py-0.2 rounded uppercase">Ops Assisted</span>
                                  </div>
                                  <p className="text-[11px] text-ink-soft mt-0.5 leading-snug">
                                    Book now — our team will call you to confirm both the pickup and delivery address details.
                                  </p>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>"""

new_toggle = """{/* Booking Mode Selection */}
                        <div className="mb-6">
                          <label className="block text-[11px] font-extrabold text-ink-soft uppercase tracking-wider mb-2.5">
                            Booking Mode
                          </label>
                          <div className="bg-gray-100/80 rounded-xl p-1.5 flex border border-gray-200 shadow-inner">
                            <button
                              type="button"
                              onClick={() => {
                                setSenderAddressPending(false);
                                setReceiverAddressPending(false);
                              }}
                              className={`flex-1 py-2.5 px-3 text-xs font-extrabold rounded-lg transition-all ${
                                !senderAddressPending && !receiverAddressPending ? 'bg-white shadow-sm border border-gray-200 text-ink ring-1 ring-black/5' : 'text-gray-500 hover:text-gray-700'
                              }`}
                            >
                              Full Details Now
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSenderAddressPending(true);
                                setReceiverAddressPending(true);
                                setFieldErrors({});
                              }}
                              className={`flex-1 py-2.5 px-3 text-xs font-extrabold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                                senderAddressPending && receiverAddressPending ? 'bg-amber-500 shadow-sm border border-amber-600 text-white' : 'text-gray-500 hover:text-gray-700'
                              }`}
                            >
                              Quick Book (Ops Assisted)
                            </button>
                          </div>
                        </div>"""

content = content.replace(old_toggle, new_toggle)
with open("apps/unified-portal/src/app/book/page.tsx", "w") as f:
    f.write(content)
