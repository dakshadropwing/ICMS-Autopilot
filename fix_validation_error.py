import re

with open('apps/admin/src/app/(portal)/components/CreateBookingSection.tsx', 'r') as f:
    content = f.read()

footer_marker = "        {/* Footer Actions */}"
error_ui = """
        {validationError && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-[11px] font-bold shadow-xs flex items-center gap-2.5 animate-in fade-in my-3">
            <AlertCircle size={14} className="text-red-500 flex-shrink-0" />
            <p>{validationError}</p>
          </div>
        )}
"""

content = content.replace(footer_marker, error_ui + "\n" + footer_marker)

with open('apps/admin/src/app/(portal)/components/CreateBookingSection.tsx', 'w') as f:
    f.write(content)

print("Validation error UI injected!")
