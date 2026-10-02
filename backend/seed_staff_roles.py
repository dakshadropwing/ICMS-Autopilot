"""
Seed default staff users with their respective RBAC roles and credentials.
Ensures Operations, Marketing, Finance, Hub Manager, Super Admin, and Field Pickup logins exist.
"""
import sys
import os

# Add backend directory to sys.path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from app.database import SessionLocal
from app.core.security import get_password_hash
from app.models.user import User

STAFF_ACCOUNTS = [
    {
        "email": "superadmin@uniex.in",
        "full_name": "Santhosh V (Super Admin)",
        "role": "superadmin",
        "phone": "+91 98765 00001",
        "password": "SuperAdmin@2026",
    },
    {
        "email": "admin@uniex.in",
        "full_name": "Arun Prakash (Operations Admin)",
        "role": "admin",
        "phone": "+91 98765 00002",
        "password": "Admin@1234",
    },
    {
        "email": "ops@uniex.in",
        "full_name": "Rajesh Kannan (Operations Staff)",
        "role": "operations",
        "phone": "+91 98765 00003",
        "password": "Ops@123456",
    },
    {
        "email": "marketing@uniex.in",
        "full_name": "Priya Sharma (Marketing & CRM)",
        "role": "marketing",
        "phone": "+91 98765 00004",
        "password": "Marketing@123456",
    },
    {
        "email": "finance@uniex.in",
        "full_name": "Ramesh Gupta (Finance Manager)",
        "role": "finance",
        "phone": "+91 98765 00007",
        "password": "Finance@123456",
    },
    {
        "email": "hubmanager@uniex.in",
        "full_name": "Venkatesh Iyer (Hub Manager)",
        "role": "hub_manager",
        "phone": "+91 98765 00008",
        "password": "Hub@123456",
    },
    {
        "email": "pickup1@uniex.in",
        "full_name": "Karthik Raja (Pickup Exec 1)",
        "role": "pickup_executive",
        "phone": "+91 98765 00005",
        "password": "admin123456",
    },
    {
        "email": "jebakumar45@gmail.com",
        "full_name": "Jeba Kumar (Customer)",
        "role": "customer",
        "phone": "+91 98401 12345",
        "password": "admin123456",
    },
]

def seed_staff():
    db = SessionLocal()
    try:
        created_count = 0
        updated_count = 0
        for acc in STAFF_ACCOUNTS:
            user = db.query(User).filter(User.email == acc["email"]).first()
            if not user:
                user = User(
                    email=acc["email"],
                    full_name=acc["full_name"],
                    role=acc["role"],
                    phone=acc["phone"],
                    hashed_password=get_password_hash(acc["password"]),
                    tenant_id=1,
                    is_active=True,
                    is_verified=True,
                )
                db.add(user)
                created_count += 1
            else:
                user.full_name = acc["full_name"]
                user.role = acc["role"]
                user.phone = acc["phone"]
                user.hashed_password = get_password_hash(acc["password"])
                user.is_active = True
                user.is_verified = True
                updated_count += 1
        db.commit()
        print(f"   [OK] Staff & RBAC Accounts: {created_count} created, {updated_count} verified/updated.")
    except Exception as e:
        db.rollback()
        print(f"   [WARN] Could not seed staff accounts: {e}")
    finally:
        db.close()

if __name__ == "__main__":
    seed_staff()
