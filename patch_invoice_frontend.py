import re

with open("apps/admin/src/app/(portal)/invoices/[id]/page.tsx", "r") as f:
    c = f.read()

# Remove validation
val_code = """    if (Number(invoice.grand_total) <= 0) {
      errs.push('Invoice Grand Total must be greater than 0');
    } else if (Number(invoice.grand_total) > MAX_PERFORMA_INVOICE_VALUE) {
      errs.push(`Declared goods value (₹${Number(invoice.grand_total).toLocaleString('en-IN')}) exceeds the ₹${MAX_PERFORMA_INVOICE_VALUE.toLocaleString('en-IN')} self-service Performa Invoice limit`);
    }"""
new_val_code = """    if (Number(invoice.grand_total) <= 0) {
      errs.push('Invoice Grand Total must be greater than 0');
    }"""
c = c.replace(val_code, new_val_code)

# Replace summary texts
summary = """            <div className="text-xs text-right space-y-1 w-full sm:w-auto">
              <div className="text-gray-500">Declared Subtotal: <b className="font-mono text-gray-900">₹{Number(invoice.subtotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</b></div>
              <div className="text-sm font-extrabold text-gray-900 pt-1 border-t border-gray-200">
                Customer Product Value: <span className={`font-mono text-base ${Number(invoice.grand_total || 0) > MAX_PERFORMA_INVOICE_VALUE ? 'text-rose-700' : 'text-emerald-700'}`}>₹{Number(invoice.grand_total || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>
              {Number(invoice.grand_total || 0) > MAX_PERFORMA_INVOICE_VALUE && (
                <div className="text-[11px] font-bold text-rose-700 flex items-center justify-end gap-1">
                  <AlertCircle size={12} />
                  Exceeds ₹{MAX_PERFORMA_INVOICE_VALUE.toLocaleString('en-IN')} self-service limit
                </div>
              )}
            </div>"""

new_summary = """            <div className="text-xs text-right space-y-1 w-full sm:w-auto">
              <div className="text-gray-500">Subtotal: <b className="font-mono text-gray-900">₹{Number(invoice.subtotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</b></div>
              <div className="text-sm font-extrabold text-gray-900 pt-1 border-t border-gray-200">
                Total Shipping Charges: <span className="font-mono text-base text-emerald-700">₹{Number(invoice.grand_total || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>
            </div>"""

c = c.replace(summary, new_summary)

with open("apps/admin/src/app/(portal)/invoices/[id]/page.tsx", "w") as f:
    f.write(c)

