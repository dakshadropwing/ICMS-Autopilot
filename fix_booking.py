import re

with open('apps/admin/src/app/(portal)/components/CreateBookingSection.tsx', 'r') as f:
    content = f.read()

content = content.replace("export default CreateBookingSection;", """export default function CreateBookingSection() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-[var(--text-muted)] font-semibold">Loading booking console...</div>}>
      <CreateBookingInner />
    </Suspense>
  );
}""")

with open('apps/admin/src/app/(portal)/components/CreateBookingSection.tsx', 'w') as f:
    f.write(content)

print("Fixed CreateBookingSection export")
