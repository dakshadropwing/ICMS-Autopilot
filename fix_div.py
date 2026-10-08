import re

file_path = 'apps/admin/src/app/(portal)/components/InvoicesSection.tsx'
with open(file_path, 'r') as f:
    content = f.read()

# I need to add a closing </div> after the table wrapper closes.
# Let's find: `</table>\n          </div>\n        )}`
content = content.replace("</table>\n          </div>", "</table>\n          </div>\n          </div>")

with open(file_path, 'w') as f:
    f.write(content)
print("Fixed missing closing div")
