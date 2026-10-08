import sys
import os

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "backend")))

def modify_script():
    with open("simulate_pickup.py", "r") as f:
        c = f.read()
    c = c.replace("shipment.notes", "shipment.pickup_notes")
    with open("simulate_pickup.py", "w") as f:
        f.write(c)

modify_script()
