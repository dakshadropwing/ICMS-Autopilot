"""AWS Textract-backed table extraction for rate-card imports.

Textract only reads images (PNG/JPEG/TIFF) and PDF — it cannot parse native
.xlsx/.csv directly. Every uploaded spreadsheet is therefore normalized to
PDF first via headless LibreOffice; PDFs pass through unchanged and images
skip conversion entirely. This gives the auto-mapper exactly one shape to
deal with downstream: a list of 2D string grids, one per detected table.
"""
import io
import logging
import os
import subprocess
import tempfile
import time
import uuid
from typing import List

from fastapi import HTTPException

from app.core.config import settings

logger = logging.getLogger("icms.pricing.textract")

_SPREADSHEET_EXTS = (".xlsx", ".xls", ".csv", ".tsv")
_IMAGE_EXTS = (".png", ".jpg", ".jpeg", ".tif", ".tiff")

_ASYNC_JOB_TIMEOUT_SECONDS = 120
_ASYNC_POLL_INTERVAL_SECONDS = 2


def _require_configured() -> None:
    missing = [
        name
        for name, val in (
            ("AWS_ACCESS_KEY_ID", settings.AWS_ACCESS_KEY_ID),
            ("AWS_SECRET_ACCESS_KEY", settings.AWS_SECRET_ACCESS_KEY),
            ("AWS_REGION", settings.AWS_REGION),
            ("AWS_BUCKET_NAME", settings.AWS_BUCKET_NAME),
        )
        if not val
    ]
    if missing:
        raise HTTPException(
            status_code=503,
            detail=(
                "AWS Textract is not configured — set "
                + ", ".join(missing)
                + " in the backend environment."
            ),
        )


def _textract_client():
    import boto3

    return boto3.client(
        "textract",
        region_name=settings.AWS_REGION,
        aws_access_key_id=settings.AWS_ACCESS_KEY_ID,
        aws_secret_access_key=settings.AWS_SECRET_ACCESS_KEY,
    )


def _s3_client():
    import boto3

    return boto3.client(
        "s3",
        region_name=settings.AWS_REGION,
        aws_access_key_id=settings.AWS_ACCESS_KEY_ID,
        aws_secret_access_key=settings.AWS_SECRET_ACCESS_KEY,
    )


def convert_to_pdf(content: bytes, filename: str) -> bytes:
    """Normalize a spreadsheet upload to PDF bytes via headless LibreOffice.
    PDFs should be passed straight through by the caller instead of routed
    here — this function only handles the spreadsheet formats."""
    ext = os.path.splitext((filename or "").lower())[1]
    if ext not in _SPREADSHEET_EXTS:
        raise HTTPException(
            422,
            f"Unsupported file type '{ext}' — upload a .xlsx, .xls, .csv, .tsv, .pdf, or image rate card.",
        )

    with tempfile.TemporaryDirectory() as tmp_dir:
        src_path = os.path.join(tmp_dir, f"upload{ext}")
        with open(src_path, "wb") as f:
            f.write(content)
        try:
            env = dict(os.environ, HOME=tmp_dir)
            subprocess.run(
                [
                    "soffice",
                    f"-env:UserInstallation=file://{tmp_dir}/lo_profile",
                    "--headless",
                    "--convert-to",
                    "pdf",
                    "--outdir",
                    tmp_dir,
                    src_path,
                ],
                env=env,
                check=True,
                capture_output=True,
                timeout=60,
            )
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
            logger.error("LibreOffice conversion failed for %s: %s", filename, exc)
            raise HTTPException(
                422,
                "Could not convert this file to PDF for processing. Check it isn't corrupted or password-protected.",
            )

        pdf_path = os.path.join(tmp_dir, "upload.pdf")
        if not os.path.exists(pdf_path):
            raise HTTPException(422, "PDF conversion produced no output — check the file isn't empty.")
        with open(pdf_path, "rb") as f:
            return f.read()


def _blocks_to_tables(blocks: List[dict]) -> List[List[List[str]]]:
    """Walk Textract's flat Blocks list (TABLE -> CELL -> WORD/SELECTION_ELEMENT,
    linked via `Relationships`) into one 2D string grid per table, in reading
    order."""
    block_map = {b["Id"]: b for b in blocks}

    def text_for(block: dict) -> str:
        parts = []
        for rel in block.get("Relationships", []) or []:
            if rel.get("Type") != "CHILD":
                continue
            for child_id in rel.get("Ids", []):
                child = block_map.get(child_id)
                if not child:
                    continue
                if child.get("BlockType") == "WORD":
                    parts.append(child.get("Text", ""))
                elif child.get("BlockType") == "SELECTION_ELEMENT" and child.get("SelectionStatus") == "SELECTED":
                    parts.append("[x]")
        return " ".join(parts).strip()

    tables: List[List[List[str]]] = []
    for block in blocks:
        if block.get("BlockType") != "TABLE":
            continue
        cells = []
        for rel in block.get("Relationships", []) or []:
            if rel.get("Type") != "CHILD":
                continue
            for cell_id in rel.get("Ids", []):
                cell = block_map.get(cell_id)
                if cell and cell.get("BlockType") == "CELL":
                    cells.append(cell)
        if not cells:
            continue
        max_row = max(c["RowIndex"] for c in cells)
        max_col = max(c["ColumnIndex"] for c in cells)
        grid = [["" for _ in range(max_col)] for _ in range(max_row)]
        for cell in cells:
            r, c = cell["RowIndex"] - 1, cell["ColumnIndex"] - 1
            grid[r][c] = text_for(cell)
        tables.append(grid)
    return tables


def _extract_from_pdf(client, pdf_bytes: bytes) -> List[List[List[str]]]:
    try:
        from pypdf import PdfReader

        page_count = len(PdfReader(io.BytesIO(pdf_bytes)).pages)
    except Exception:
        page_count = 1

    if page_count <= 1:
        try:
            response = client.analyze_document(Document={"Bytes": pdf_bytes}, FeatureTypes=["TABLES"])
        except Exception as exc:
            logger.error("Textract analyze_document failed: %s", exc)
            raise HTTPException(502, f"AWS Textract could not process this document: {exc}")
        return _blocks_to_tables(response.get("Blocks", []))

    return _extract_async(client, pdf_bytes)


def _extract_async(client, pdf_bytes: bytes) -> List[List[List[str]]]:
    """Multi-page PDFs can't go through the synchronous API — upload to S3,
    run an async analysis job, poll until done, then clean up the temp
    object regardless of outcome."""
    s3 = _s3_client()
    key = f"{settings.AWS_TEXTRACT_S3_PREFIX}{uuid.uuid4().hex}.pdf"
    try:
        s3.put_object(Bucket=settings.AWS_BUCKET_NAME, Key=key, Body=pdf_bytes, ContentType="application/pdf")
        start = client.start_document_analysis(
            DocumentLocation={"S3Object": {"Bucket": settings.AWS_BUCKET_NAME, "Name": key}},
            FeatureTypes=["TABLES"],
        )
        job_id = start["JobId"]

        deadline = time.monotonic() + _ASYNC_JOB_TIMEOUT_SECONDS
        status = "IN_PROGRESS"
        while status == "IN_PROGRESS":
            if time.monotonic() > deadline:
                raise HTTPException(504, "AWS Textract took too long to process this document.")
            time.sleep(_ASYNC_POLL_INTERVAL_SECONDS)
            status = client.get_document_analysis(JobId=job_id).get("JobStatus", "IN_PROGRESS")

        if status != "SUCCEEDED":
            raise HTTPException(502, f"AWS Textract job did not succeed (status={status}).")

        blocks: List[dict] = []
        next_token = None
        while True:
            kwargs = {"JobId": job_id}
            if next_token:
                kwargs["NextToken"] = next_token
            page = client.get_document_analysis(**kwargs)
            blocks.extend(page.get("Blocks", []))
            next_token = page.get("NextToken")
            if not next_token:
                break

        return _blocks_to_tables(blocks)
    finally:
        try:
            s3.delete_object(Bucket=settings.AWS_BUCKET_NAME, Key=key)
        except Exception:
            pass


def extract_tables_from_upload(content: bytes, filename: str) -> List[List[List[str]]]:
    """Entry point for the import endpoint: normalize `content` to something
    Textract can read, run table extraction, and return one grid per
    detected table (empty list if none found)."""
    _require_configured()
    ext = os.path.splitext((filename or "").lower())[1]
    client = _textract_client()

    if ext in _IMAGE_EXTS:
        try:
            response = client.analyze_document(Document={"Bytes": content}, FeatureTypes=["TABLES"])
        except Exception as exc:
            logger.error("Textract analyze_document failed: %s", exc)
            raise HTTPException(502, f"AWS Textract could not process this image: {exc}")
        return _blocks_to_tables(response.get("Blocks", []))

    pdf_bytes = content if ext == ".pdf" else convert_to_pdf(content, filename)
    return _extract_from_pdf(client, pdf_bytes)
