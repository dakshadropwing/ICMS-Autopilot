with open("backend/app/api/fulfilment.py", "r") as f:
    c = f.read()

old_list_cash = """@cash_router.get("/transactions", response_model=List[CashTxnOut])
def list_cash(
    reconciled: Optional[bool] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FINANCE_ROLES, "operations")),
    tenant_id: int = Depends(get_tenant_id),
):
    query = db.query(CashTransaction).join(Shipment, CashTransaction.shipment_id == Shipment.id).filter(Shipment.tenant_id == tenant_id)
    if reconciled is not None:
        query = query.filter(CashTransaction.is_reconciled.is_(reconciled))
    return query.order_by(CashTransaction.collected_at.desc()).limit(500).all()"""

new_list_cash = """@cash_router.get("/transactions", response_model=List[CashTxnOut])
def list_cash(
    reconciled: Optional[bool] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FINANCE_ROLES, "operations")),
    tenant_id: int = Depends(get_tenant_id),
):
    query = db.query(CashTransaction).join(Shipment, CashTransaction.shipment_id == Shipment.id).filter(Shipment.tenant_id == tenant_id)
    
    # Hub Managers should only see cash transactions for shipments originating from or handled by their hub
    # Since cash is collected by drivers assigned to hubs, we can join User to check the collector's hub_id
    if current_user.role == "hub_manager":
        from app.models.user import User as UserModel
        query = query.join(UserModel, CashTransaction.collector_id == UserModel.id).filter(UserModel.hub_id == current_user.hub_id)
        
    if reconciled is not None:
        query = query.filter(CashTransaction.is_reconciled.is_(reconciled))
    return query.order_by(CashTransaction.collected_at.desc()).limit(500).all()"""

c = c.replace(old_list_cash, new_list_cash)

with open("backend/app/api/fulfilment.py", "w") as f:
    f.write(c)

