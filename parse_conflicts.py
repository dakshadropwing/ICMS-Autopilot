import sys

def print_conflicts(filename):
    try:
        with open(filename, 'r') as f:
            lines = f.readlines()
    except Exception as e:
        print(f"Error reading {filename}: {e}")
        return
        
    in_conflict = False
    conflict_lines = []
    
    print(f"\n===== {filename} =====")
    for line in lines:
        if line.startswith("<<<<<<< "):
            in_conflict = True
            conflict_lines = [line.strip()]
        elif in_conflict:
            conflict_lines.append(line.rstrip('\n'))
            if line.startswith(">>>>>>> "):
                in_conflict = False
                print("\n".join(conflict_lines))
                print("-" * 40)
                conflict_lines = []

for arg in sys.argv[1:]:
    print_conflicts(arg)
