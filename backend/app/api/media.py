from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Form
from sqlalchemy.orm import Session
from typing import List, Optional

from app.core.deps import get_db, require_role, get_tenant_id
from app.models.media import MediaAsset
from app.models.user import User
from app.schemas.media import MediaAssetOut
from app.core.storage import get_storage
from app.core.config import settings

router = APIRouter(prefix="/media", tags=["Media Library"])

@router.get("", response_model=List[MediaAssetOut])
def list_media(
    category: Optional[str] = None,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin"))
):
    """List all uploaded media assets for the tenant's media library."""
    query = db.query(MediaAsset).filter(MediaAsset.tenant_id == tenant_id)
    if category:
        query = query.filter(MediaAsset.category == category)
    return query.order_by(MediaAsset.created_at.desc()).all()

@router.post("", response_model=MediaAssetOut, status_code=status.HTTP_201_CREATED)
def upload_media(
    file: UploadFile = File(...),
    category: str = Form("uncategorized"),
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin"))
):
    """Upload a file to the tenant's media library."""
    storage = get_storage()
    stored = storage.save(file, subdir=f"media/tenant_{tenant_id}/{category}")
    
    asset = MediaAsset(
        tenant_id=tenant_id,
        file_name=stored.file_name,
        original_name=file.filename or stored.file_name,
        content_type=stored.content_type,
        size_bytes=stored.size_bytes,
        storage_provider=settings.STORAGE_PROVIDER.lower(),
        storage_path=stored.storage_path,
        url=stored.url,
        category=category,
        created_by_id=current_user.id
    )
    db.add(asset)
    db.commit()
    db.refresh(asset)
    return asset

@router.delete("/{asset_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_media(
    asset_id: int,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin"))
):
    """Delete a media asset from the library and storage backend."""
    asset = db.query(MediaAsset).filter(MediaAsset.id == asset_id, MediaAsset.tenant_id == tenant_id).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Media asset not found")
        
    storage = get_storage()
    storage.delete(asset.storage_path)
    
    db.delete(asset)
    db.commit()
