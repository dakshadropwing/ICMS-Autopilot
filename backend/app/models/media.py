import datetime
from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from app.base_class import Base

class MediaAsset(Base):
    """Tracks uploaded media files (images, documents) for a tenant."""
    __tablename__ = "media_assets"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    
    file_name = Column(String, nullable=False)
    original_name = Column(String, nullable=False)
    content_type = Column(String, nullable=False)
    size_bytes = Column(Integer, nullable=False)
    
    storage_provider = Column(String, nullable=False, default="local") # local, s3
    storage_path = Column(String, nullable=False)
    url = Column(String, nullable=False)
    
    # Can be used to organize media into folders or types
    category = Column(String, nullable=True, index=True) # e.g. branding, cms, shipment, kyc
    
    created_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    tenant = relationship("Tenant")
    creator = relationship("User")
