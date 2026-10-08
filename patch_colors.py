import re

file_path = 'apps/admin/src/app/(portal)/components/SettingsSection.tsx'
with open(file_path, 'r') as f:
    content = f.read()

replacements = {
    r'\bbg-green-50\b': 'bg-green-50 dark:bg-green-950/40',
    r'\btext-green-800\b': 'text-green-800 dark:text-green-400',
    r'\bborder-green-200\b': 'border-green-200 dark:border-green-800/50',

    r'\bbg-red-50\b': 'bg-red-50 dark:bg-red-950/40',
    r'\bbg-red-100\b': 'bg-red-100 dark:bg-red-900/50',
    r'\btext-red-700\b': 'text-red-700 dark:text-red-400',
    r'\btext-red-600\b': 'text-red-600 dark:text-red-500',
    r'\bborder-red-200\b': 'border-red-200 dark:border-red-800/50',

    r'\bbg-emerald-50\b': 'bg-emerald-50 dark:bg-emerald-950/40',
    r'\bbg-emerald-100\b': 'bg-emerald-100 dark:bg-emerald-900/50',
    r'\btext-emerald-800\b': 'text-emerald-800 dark:text-emerald-400',
    r'\btext-emerald-700\b': 'text-emerald-700 dark:text-emerald-400',
    r'\btext-emerald-600\b': 'text-emerald-600 dark:text-emerald-500',
    r'\bborder-emerald-200\b': 'border-emerald-200 dark:border-emerald-800/50',

    r'\bbg-amber-50\b': 'bg-amber-50 dark:bg-amber-950/40',
    r'\btext-amber-600\b': 'text-amber-600 dark:text-amber-500',
}

for old, new in replacements.items():
    content = re.sub(old, new, content)

with open(file_path, 'w') as f:
    f.write(content)

print("Patched colors")
