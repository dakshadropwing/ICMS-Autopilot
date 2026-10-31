"""File storage for uploaded documents.

The upload endpoints previously accepted `file_url: str` -- "URL or base64
representation" -- and wrote it into a VARCHAR column. There was no multipart
handling, no storage backend, no size limit and no content-type check, so a
mobile client could not actually upload a passport photo, and anything that was
sent inflated the database instead of living on disk.

`LocalDiskStorage` is the default. The `Storage` interface is deliberately thin
so an S3 backend can be dropped in without touching the endpoints.
"""
import hashlib
import os
import re
import unicodedata
import uuid
from dataclasses import dataclass
from typing import Protocol

from fastapi import HTTPException, UploadFile

from app.core.config import settings

# Conservative allowlist: documents and photographs only. Anything executable
# or scriptable must never be accepted, since these files are served back out.
ALLOWED_CONTENT_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/heic": ".heic",
    "application/pdf": ".pdf",
}

# Magic-number prefixes, checked against the declared content type. A client
# can claim any Content-Type it likes, so the bytes get the final say.
_MAGIC = {
    "image/jpeg": [b"\xff\xd8\xff"],
    "image/png": [b"\x89PNG\r\n\x1a\n"],
    "image/webp": [b"RIFF"],
    "image/heic": [b"\x00\x00\x00\x18ftyp", b"\x00\x00\x00\x1cftyp",
                   b"\x00\x00\x00 ftyp"],
    # SVG is XML text — check for common opening bytes
    "application/pdf": [b"%PDF-"],
}

_SAFE_NAME = re.compile(r"[^A-Za-z0-9._-]+")


@dataclass
class StoredFile:
    url: str            # path the client uses to fetch the file back
    storage_path: str   # backend-specific location
    file_name: str      # sanitised original name, for display
    size_bytes: int
    content_type: str
    checksum: str       # sha256, lets duplicate uploads be spotted


def _sanitise(name: str) -> str:
    """Strip directory components and anything not filename-safe."""
    name = os.path.basename(name or "upload")
    name = unicodedata.normalize("NFKD", name)
    name = _SAFE_NAME.sub("_", name).strip("._") or "upload"
    return name[:120]


class Storage(Protocol):
    def save(self, upload: UploadFile, subdir: str) -> StoredFile: ...
    def delete(self, storage_path: str) -> None: ...


class LocalDiskStorage:
    """Writes under settings.UPLOAD_DIR, served read-only at /uploads."""

    def __init__(self, root: str, public_prefix: str = "/uploads"):
        self.root = os.path.abspath(root)
        self.public_prefix = public_prefix.rstrip("/")
        os.makedirs(self.root, exist_ok=True)

    def save(self, upload: UploadFile, subdir: str) -> StoredFile:
        content_type = (upload.content_type or "").split(";")[0].strip().lower()
        if content_type not in ALLOWED_CONTENT_TYPES:
            raise HTTPException(
                status_code=415,
                detail=(
                    "Unsupported file type '{0}'. Allowed: {1}.".format(
                        content_type or "unknown",
                        ", ".join(sorted(ALLOWED_CONTENT_TYPES)),
                    )
                ),
            )

        max_bytes = int(settings.MAX_UPLOAD_MB * 1024 * 1024)
        digest = hashlib.sha256()
        size = 0

        safe_subdir = _SAFE_NAME.sub("_", subdir).strip("._") or "misc"
        target_dir = os.path.join(self.root, safe_subdir)
        os.makedirs(target_dir, exist_ok=True)

        ext = ALLOWED_CONTENT_TYPES[content_type]
        stored_name = "{0}{1}".format(uuid.uuid4().hex, ext)
        abs_path = os.path.join(target_dir, stored_name)

        first_chunk = True
        try:
            with open(abs_path, "wb") as out:
                while True:
                    chunk = upload.file.read(1024 * 1024)
                    if not chunk:
                        break

                    if first_chunk:
                        # Verify the bytes match the declared type before we
                        # commit to writing the whole thing.
                        prefixes = _MAGIC.get(content_type, [])
                        if prefixes and not any(chunk.startswith(p) for p in prefixes):
                            raise HTTPException(
                                status_code=415,
                                detail="File contents do not match the declared "
                                       "type '{0}'.".format(content_type),
                            )
                        first_chunk = False

                    size += len(chunk)
                    # Enforce while streaming: trusting Content-Length would let
                    # a client understate the size and fill the disk.
                    if size > max_bytes:
                        raise HTTPException(
                            status_code=413,
                            detail="File exceeds the {0} MB limit.".format(
                                settings.MAX_UPLOAD_MB),
                        )
                    digest.update(chunk)
                    out.write(chunk)
        except Exception:
            if os.path.exists(abs_path):
                os.remove(abs_path)
            raise

        if size == 0:
            os.remove(abs_path)
            raise HTTPException(status_code=400, detail="Uploaded file is empty.")

        return StoredFile(
            url="{0}/{1}/{2}".format(self.public_prefix, safe_subdir, stored_name),
            storage_path=abs_path,
            file_name=_sanitise(upload.filename),
            size_bytes=size,
            content_type=content_type,
            checksum=digest.hexdigest(),
        )

    def read_bytes(self, storage_path: str) -> bytes:
        """Read bytes directly from local storage disk."""
        clean_path = storage_path.lstrip("/").replace("uploads/", "", 1)
        abs_path = os.path.join(self.root, clean_path) if not os.path.isabs(clean_path) else clean_path
        if not os.path.isfile(abs_path):
            raise FileNotFoundError("File not found on disk: {0}".format(storage_path))
        with open(abs_path, "rb") as f:
            return f.read()

    def get_presigned_url(
        self,
        storage_path: str,
        expires_in: int = 900,
        filename: str = None,
        inline: bool = True,
    ) -> str:
        """Local disk storage fallback for URL generation."""
        clean = storage_path.lstrip("/").replace("uploads/", "", 1)
        return "{0}/{1}".format(self.public_prefix, clean)

    def delete(self, storage_path: str) -> None:
        try:
            if storage_path and os.path.isfile(storage_path):
                os.remove(storage_path)
        except OSError:
            pass


class S3Storage:
    """Writes to S3 or an S3-compatible backend (like Cloudflare R2)."""

    def __init__(self):
        import boto3
        from botocore.client import Config
        self.bucket = settings.AWS_BUCKET_NAME
        self.s3_client = boto3.client(
            "s3",
            aws_access_key_id=settings.AWS_ACCESS_KEY_ID,
            aws_secret_access_key=settings.AWS_SECRET_ACCESS_KEY,
            region_name=settings.AWS_REGION,
            endpoint_url=settings.AWS_S3_ENDPOINT_URL,
            config=Config(signature_version="s3v4"),
        )
        self.custom_domain = settings.AWS_S3_CUSTOM_DOMAIN

    def save(self, upload: UploadFile, subdir: str) -> StoredFile:
        content_type = (upload.content_type or "").split(";")[0].strip().lower()
        if content_type not in ALLOWED_CONTENT_TYPES:
            raise HTTPException(
                status_code=415,
                detail=(
                    "Unsupported file type '{0}'. Allowed: {1}.".format(
                        content_type or "unknown",
                        ", ".join(sorted(ALLOWED_CONTENT_TYPES)),
                    )
                ),
            )

        max_bytes = int(settings.MAX_UPLOAD_MB * 1024 * 1024)
        digest = hashlib.sha256()
        size = 0

        safe_subdir = _SAFE_NAME.sub("_", subdir).strip("._") or "misc"
        ext = ALLOWED_CONTENT_TYPES[content_type]
        stored_name = "{0}{1}".format(uuid.uuid4().hex, ext)
        object_key = f"{safe_subdir}/{stored_name}"

        file_data = b""
        first_chunk = True

        while True:
            chunk = upload.file.read(1024 * 1024)
            if not chunk:
                break

            if first_chunk:
                prefixes = _MAGIC.get(content_type, [])
                if prefixes and not any(chunk.startswith(p) for p in prefixes):
                    raise HTTPException(
                        status_code=415,
                        detail="File contents do not match the declared "
                               "type '{0}'.".format(content_type),
                    )
                first_chunk = False

            size += len(chunk)
            if size > max_bytes:
                raise HTTPException(
                    status_code=413,
                    detail="File exceeds the {0} MB limit.".format(settings.MAX_UPLOAD_MB),
                )
            digest.update(chunk)
            file_data += chunk
            
        if size == 0:
            raise HTTPException(status_code=400, detail="Uploaded file is empty.")

        put_kwargs = {
            "Bucket": self.bucket,
            "Key": object_key,
            "Body": file_data,
            "ContentType": content_type,
        }
        if not settings.AWS_S3_ENDPOINT_URL:
            put_kwargs["ServerSideEncryption"] = "AES256"

        self.s3_client.put_object(**put_kwargs)

        url = f"{self.custom_domain}/{object_key}" if self.custom_domain else f"{self.s3_client.meta.endpoint_url}/{self.bucket}/{object_key}"

        return StoredFile(
            url=url,
            storage_path=object_key,
            file_name=_sanitise(upload.filename),
            size_bytes=size,
            content_type=content_type,
            checksum=digest.hexdigest(),
        )

    def read_bytes(self, storage_path: str) -> bytes:
        """Stream bytes directly from S3 bucket."""
        clean_key = storage_path.lstrip("/").replace("uploads/", "", 1)
        response = self.s3_client.get_object(Bucket=self.bucket, Key=clean_key)
        return response["Body"].read()

    def get_presigned_url(
        self,
        storage_path: str,
        expires_in: int = None,
        filename: str = None,
        inline: bool = True,
    ) -> str:
        """Generate secure time-limited presigned URL for private S3/R2 objects."""
        clean_key = storage_path.lstrip("/").replace("uploads/", "", 1)
        disposition_type = "inline" if inline else "attachment"
        params = {
            "Bucket": self.bucket,
            "Key": clean_key,
            "ResponseContentDisposition": f'{disposition_type}; filename="{filename}"' if filename else disposition_type,
        }
        expiry = expires_in or getattr(settings, "AWS_S3_PRESIGNED_EXPIRY_SECONDS", 900)
        return self.s3_client.generate_presigned_url(
            ClientMethod="get_object",
            Params=params,
            ExpiresIn=expiry,
        )

    def delete(self, storage_path: str) -> None:
        if storage_path:
            try:
                clean_key = storage_path.lstrip("/").replace("uploads/", "", 1)
                self.s3_client.delete_object(Bucket=self.bucket, Key=clean_key)
            except Exception:
                pass


_local_storage = LocalDiskStorage(settings.UPLOAD_DIR)
_s3_storage = None

def get_storage():
    global _s3_storage
    if settings.STORAGE_PROVIDER.lower() == "s3":
        if _s3_storage is None:
            _s3_storage = S3Storage()
        return _s3_storage
    return _local_storage
