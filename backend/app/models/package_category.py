from sqlalchemy import Column, Integer, String, Boolean, ForeignKey
from app.database import Base

class PackageCategory(Base):
    __tablename__ = "package_categories"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    code = Column(String(100), nullable=False) # e.g. "Apparel & Textiles" - used as the actual value in Shipment.category
    label = Column(String(100), nullable=False) # e.g. "Apparel & Garments"
    description = Column(String(255), nullable=True)
    is_med = Column(Boolean, default=False)
    is_elec = Column(Boolean, default=False)
    is_active = Column(Boolean, default=True)
