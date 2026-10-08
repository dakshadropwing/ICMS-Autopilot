with open("backend/app/api/admin.py", "r") as f:
    c = f.read()

old = """    if tenant_id is not None:
        execs = execs.filter((User.tenant_id == tenant_id) | (User.tenant_id.is_(None)))
    execs = execs.order_by(User.full_name.asc(), User.id.asc()).all()"""

new = """    if tenant_id is not None:
        execs = execs.filter((User.tenant_id == tenant_id) | (User.tenant_id.is_(None)))
    if current_user.role == "hub_manager" and getattr(current_user, "hub_id", None):
        execs = execs.filter(User.hub_id == current_user.hub_id)
    execs = execs.order_by(User.full_name.asc(), User.id.asc()).all()"""

if old in c:
    with open("backend/app/api/admin.py", "w") as f:
        f.write(c.replace(old, new))
else:
    print("Not found")
