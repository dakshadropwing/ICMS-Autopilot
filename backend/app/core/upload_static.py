"""Public static serving of uploaded files, minus the private trees.

`/uploads` and `/api/uploads` used to serve the whole upload directory to anyone, which included every
KYC document (`kyc/<user id>/<uuid>.<ext>`). KYC files are now reachable only through the authorised
endpoints in `app/api/kyc.py`; this mount refuses them (and the OCR scratch area, which holds uploaded ID
images) with a plain 404.

The check runs on the *resolved* path, after `..` segments and symlinks are applied, so
`/uploads/media/../kyc/x.pdf` or a symlink pointing into `kyc/` cannot get around it.
"""
import logging
import os

from fastapi import HTTPException
from fastapi.staticfiles import StaticFiles

from app.core.file_access import path_fingerprint

logger = logging.getLogger("icms.kyc.access")

# Top-level folders under UPLOAD_DIR that are never served statically. Storage flattens a sub-directory
# like "kyc/21" to a single folder name ("kyc_21"), so the KYC tree is every folder named "kyc" or "kyc_*".
PRIVATE_UPLOAD_DIRS = ("kyc", "ocr_temp")
PRIVATE_UPLOAD_PREFIXES = ("kyc_",)


def is_private_upload_dir(name: str) -> bool:
    lowered = name.lower()
    return lowered in PRIVATE_UPLOAD_DIRS or lowered.startswith(PRIVATE_UPLOAD_PREFIXES)


class PublicUploadsStaticFiles(StaticFiles):
    async def get_response(self, path: str, scope):
        root = os.path.realpath(str(self.directory))
        target = os.path.realpath(os.path.join(root, *[p for p in path.replace("\\", "/").split("/") if p]))
        relative = os.path.relpath(target, root)
        first = "" if relative == "." else relative.split(os.sep)[0].lower()
        if relative.startswith("..") or is_private_upload_dir(first):
            client = scope.get("client")
            logger.warning(
                "kyc_file_access outcome=denied reason=private_static_path via=static target_ref=%s client=%s",
                path_fingerprint(path), client[0] if client else None,
            )
            raise HTTPException(status_code=404, detail="Not Found")
        return await super().get_response(path, scope)
