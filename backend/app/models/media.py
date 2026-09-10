import datetime
from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from app.base_class import Base

class MediaAsset(Base):
    """Tracks uploaded media files (images, documents) for a tenant."""
    __tablename__ = "media_assets"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    
    filename = Column(String, nullable=False)
    original_filename = Column(String, nullable=False)
    mime_type = Column(String, nullable=False)
    size_bytes = Column(Integer, nullable=False)
    
    storage_path = Column(String, nullable=False)
    url = Column(String, nullable=False)
    alt_text = Column(String, nullable=True)
    is_public = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    tenant = relationship("Tenant")

    @property
    def file_name(self) -> str:
        return self.filename

    @property
    def original_name(self) -> str:
        return self.original_filename

    @property
    def content_type(self) -> str:
        return self.mime_type

