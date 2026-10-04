import re

with open("apps/unified-portal/src/app/book/page.tsx", "r") as f:
    c = f.read()

# 1. Update INPUT_BASE (reduce padding, reduce roundness)
c = c.replace(
    'const INPUT_BASE = "w-full border-2 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold text-ink bg-[#F9FBF9] hover:bg-white focus:bg-white focus:outline-none transition-all shadow-2xs";',
    'const INPUT_BASE = "w-full border-2 border-hairline rounded-md px-3 py-1.5 text-xs sm:text-sm font-bold text-ink bg-[#F9FBF9] hover:bg-white focus:bg-white focus:outline-none transition-all shadow-2xs";'
)

# 2. Update structural gap-4 to gap-3
c = c.replace('gap-4 items-stretch', 'gap-3 items-stretch')

# 3. Update space-y-4 to space-y-3
c = c.replace('space-y-4', 'space-y-3')

# 4. Update mb-4 or mb-5 to tighter gaps (like mb-3)
c = c.replace('mb-5', 'mb-3')
c = c.replace('mb-4', 'mb-3')

# 5. Make the SectionCard tighter
c = c.replace('rounded-2xl p-4 sm:p-5', 'rounded-xl p-3 sm:p-4')
c = c.replace('mb-3 pb-2.5', 'mb-2 pb-2')

# 6. Change all random rounded-xl to rounded-lg
c = c.replace('rounded-xl', 'rounded-lg')
c = c.replace('rounded-2xl', 'rounded-xl')

with open("apps/unified-portal/src/app/book/page.tsx", "w") as f:
    f.write(c)

