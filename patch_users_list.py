with open("backend/app/api/admin.py", "r") as f:
    c = f.read()

old = """    return (
        db.query(User)
        .filter(User.tenant_id == tenant_id)
        .order_by(User.created_at.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )"""

new = """    q = db.query(User).filter(User.tenant_id == tenant_id)
    if current_user.role == "hub_manager" and getattr(current_user, "hub_id", None):
        # A Hub Manager only sees users assigned to their hub
        q = q.filter(User.hub_id == current_user.hub_id)
    return (
        q.order_by(User.created_at.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )"""

if old in c:
    with open("backend/app/api/admin.py", "w") as f:
        f.write(c.replace(old, new))
else:
    print("Not found")
