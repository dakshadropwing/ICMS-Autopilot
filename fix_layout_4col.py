with open("apps/unified-portal/src/app/book/page.tsx", "r") as f:
    c = f.read()

# 1. Change grid to 4 columns
c = c.replace(
    '<div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">',
    '<div className="grid grid-cols-1 lg:grid-cols-4 gap-4 items-start">'
)

# 2. Cut OrderSummary and the Combined Actions Bar, and move them into a new 4th column.
# Let's locate the third column end and the actions bar.

old_bottom = """                <div className="lg:sticky lg:top-20">
            <OrderSummary
              country={destinationCountry}
              courier={selectedCourier}
              itemType={category}
              weight={actualWeight}
              chargeableWeight={chargeableWeight}
              total={totalPrice}
              days={days}
              promoDiscount={promoDiscount}
              onApplyPromo={handleApplyPromo}
              onRemovePromo={handleRemovePromo}
              promoError={promoError}
              validatingPromo={validatingPromo}
              useWallet={useWallet}
              walletBalance={walletBalance}
              isRemote={isRemote}
              remoteSurcharge={remoteSurcharge}
              initialCode={urlPromo}
            />
                </div>
              </div>

            </div>

                  {/* Combined Actions Bar */}
                  <div className="flex justify-between items-center bg-white border border-gray-200 rounded-2xl px-5 py-3 shadow-2xs">
                    <Link href="/" className="flex items-center gap-1.5 text-xs font-bold text-ink-soft hover:text-ink transition-colors">
                      <ArrowLeft size={14} strokeWidth={2.5} /> Return to Home
                    </Link>
                    <button type="button" onClick={() => handleShipmentDetailsNext()} className="btn-primary py-2.5 px-6 text-xs shadow-md hover:shadow-lg cursor-pointer">
                      Next: Payment & KYC <ChevronRight size={16} strokeWidth={3} />
                    </button>
                  </div>"""

new_bottom = """              </div>

              {/* Column 4: Summary & Submit (Sticky) */}
              <div className="lg:sticky lg:top-20 space-y-4">
                <OrderSummary
                  country={destinationCountry}
                  courier={selectedCourier}
                  itemType={category}
                  weight={actualWeight}
                  chargeableWeight={chargeableWeight}
                  total={totalPrice}
                  days={days}
                  promoDiscount={promoDiscount}
                  onApplyPromo={handleApplyPromo}
                  onRemovePromo={handleRemovePromo}
                  promoError={promoError}
                  validatingPromo={validatingPromo}
                  useWallet={useWallet}
                  walletBalance={walletBalance}
                  isRemote={isRemote}
                  remoteSurcharge={remoteSurcharge}
                  initialCode={urlPromo}
                />
                
                {/* Submit Action */}
                <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-2xs flex flex-col gap-3">
                  <button type="button" onClick={() => handleShipmentDetailsNext()} className="btn-primary w-full py-3 px-6 text-sm shadow-md hover:shadow-lg cursor-pointer flex justify-center items-center gap-1">
                    Continue <ChevronRight size={16} strokeWidth={3} />
                  </button>
                  <Link href="/" className="flex justify-center items-center gap-1.5 text-[11px] font-bold text-ink-soft hover:text-ink transition-colors">
                    <ArrowLeft size={12} strokeWidth={2.5} /> Return to Home
                  </Link>
                </div>
              </div>

            </div>"""

c = c.replace(old_bottom, new_bottom)

with open("apps/unified-portal/src/app/book/page.tsx", "w") as f:
    f.write(c)

