import re

with open("apps/unified-portal/src/app/book/page.tsx", "r") as f:
    c = f.read()

# 1. Update the outer layout of step 1
c = c.replace(
    '<div key="step1" className="space-y-4">\n\n            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">',
    '<div key="step1" className="flex flex-col xl:flex-row gap-5 items-start">\n\n            <div className="flex-1 min-w-0 w-full space-y-4">'
)

# 2. Remove the Column 3 extra div wrapper
c = c.replace(
    '              {/* Column 3: Package/Carrier Specs stacked with the live rate calculator */}\n              <div className="space-y-4">',
    '              {/* Section 3: Package/Carrier Specs */}'
)

# 3. Restructure the bottom of step 1 to close the left column and put OrderSummary in a sticky right sidebar
old_bottom = """                    </SectionCard>

                <div className="lg:sticky lg:top-20">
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
                  </div>
          </div>"""

new_bottom = """                    </SectionCard>

                  {/* Combined Actions Bar */}
                  <div className="flex justify-between items-center bg-white border border-gray-200 rounded-2xl px-5 py-3 shadow-2xs mt-2">
                    <Link href="/" className="flex items-center gap-1.5 text-xs font-bold text-ink-soft hover:text-ink transition-colors">
                      <ArrowLeft size={14} strokeWidth={2.5} /> Return to Home
                    </Link>
                    <button type="button" onClick={() => handleShipmentDetailsNext()} className="btn-primary py-2.5 px-6 text-xs shadow-md hover:shadow-lg cursor-pointer">
                      Next: Payment & KYC <ChevronRight size={16} strokeWidth={3} />
                    </button>
                  </div>
            </div>

            {/* Right Sidebar: Dynamic Order Summary */}
            <div className="w-full xl:w-[360px] 2xl:w-[380px] shrink-0 sticky top-20">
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

          </div>"""

c = c.replace(old_bottom, new_bottom)

with open("apps/unified-portal/src/app/book/page.tsx", "w") as f:
    f.write(c)

