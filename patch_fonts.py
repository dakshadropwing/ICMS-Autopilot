import os

def downgrade_weights(content):
    # We must do this carefully so we don't accidentally double-downgrade.
    # font-black -> font-semibold
    # font-extrabold -> font-semibold
    # font-bold -> font-medium
    # font-semibold -> font-medium
    # font-medium -> font-normal
    
    # We will use temporary tokens to avoid overlap replacements
    c = content.replace("font-black", "__TEMP_SEMIBOLD__")
    c = c.replace("font-extrabold", "__TEMP_SEMIBOLD__")
    c = c.replace("font-bold", "__TEMP_MEDIUM__")
    c = c.replace("font-semibold", "__TEMP_MEDIUM__")
    c = c.replace("font-medium", "__TEMP_NORMAL__")
    
    # Restore from tokens
    c = c.replace("__TEMP_SEMIBOLD__", "font-semibold")
    c = c.replace("__TEMP_MEDIUM__", "font-medium")
    c = c.replace("__TEMP_NORMAL__", "font-normal")
    
    return c

for root, dirs, files in os.walk("apps/unified-portal/src"):
    for file in files:
        if file.endswith((".tsx", ".ts", ".css")):
            path = os.path.join(root, file)
            with open(path, "r") as f:
                content = f.read()
            new_content = downgrade_weights(content)
            if new_content != content:
                with open(path, "w") as f:
                    f.write(new_content)

