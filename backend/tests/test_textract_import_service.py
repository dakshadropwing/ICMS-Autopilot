"""Tests for the AWS Textract table-extraction service. No real AWS calls —
`boto3.client` is monkeypatched with a fake client returning a hand-built
minimal Textract Blocks response."""
import boto3
import pytest
from fastapi import HTTPException

from app.services import textract_import_service as svc


def test_require_configured_raises_503_without_credentials(monkeypatch):
    monkeypatch.setattr(svc.settings, "AWS_ACCESS_KEY_ID", None)
    monkeypatch.setattr(svc.settings, "AWS_SECRET_ACCESS_KEY", None)
    monkeypatch.setattr(svc.settings, "AWS_REGION", None)
    monkeypatch.setattr(svc.settings, "AWS_BUCKET_NAME", None)

    with pytest.raises(HTTPException) as exc_info:
        svc._require_configured()
    assert exc_info.value.status_code == 503
    assert "AWS_ACCESS_KEY_ID" in exc_info.value.detail


def test_require_configured_passes_with_all_four_set(monkeypatch):
    monkeypatch.setattr(svc.settings, "AWS_ACCESS_KEY_ID", "AKIA_TEST")
    monkeypatch.setattr(svc.settings, "AWS_SECRET_ACCESS_KEY", "secret")
    monkeypatch.setattr(svc.settings, "AWS_REGION", "ap-south-1")
    monkeypatch.setattr(svc.settings, "AWS_BUCKET_NAME", "test-bucket")
    svc._require_configured()  # should not raise


def _mock_word(block_id, text):
    return {"Id": block_id, "BlockType": "WORD", "Text": text}


def _mock_cell(cell_id, row, col, word_ids):
    return {
        "Id": cell_id, "BlockType": "CELL", "RowIndex": row, "ColumnIndex": col,
        "Relationships": [{"Type": "CHILD", "Ids": word_ids}],
    }


def _mock_table_response():
    """A 2x2 table: header row ["Zone", "Rate"], data row ["1", "1200"]."""
    words = {
        "w1": _mock_word("w1", "Zone"), "w2": _mock_word("w2", "Rate"),
        "w3": _mock_word("w3", "1"), "w4": _mock_word("w4", "1200"),
    }
    cells = [
        _mock_cell("c1", 1, 1, ["w1"]), _mock_cell("c2", 1, 2, ["w2"]),
        _mock_cell("c3", 2, 1, ["w3"]), _mock_cell("c4", 2, 2, ["w4"]),
    ]
    table = {
        "Id": "t1", "BlockType": "TABLE",
        "Relationships": [{"Type": "CHILD", "Ids": [c["Id"] for c in cells]}],
    }
    return {"Blocks": [table, *cells, *words.values()]}


def test_blocks_to_tables_builds_correct_grid():
    response = _mock_table_response()
    tables = svc._blocks_to_tables(response["Blocks"])
    assert tables == [[["Zone", "Rate"], ["1", "1200"]]]


def test_extract_tables_from_upload_single_page_pdf(monkeypatch):
    monkeypatch.setattr(svc.settings, "AWS_ACCESS_KEY_ID", "AKIA_TEST")
    monkeypatch.setattr(svc.settings, "AWS_SECRET_ACCESS_KEY", "secret")
    monkeypatch.setattr(svc.settings, "AWS_REGION", "ap-south-1")
    monkeypatch.setattr(svc.settings, "AWS_BUCKET_NAME", "test-bucket")

    class FakeTextractClient:
        def analyze_document(self, Document, FeatureTypes):
            return _mock_table_response()

    monkeypatch.setattr(boto3, "client", lambda service, **kw: FakeTextractClient())

    # extract_tables_from_upload with a .pdf extension skips LibreOffice
    # conversion and pypdf page-counting will fail on this fake content,
    # which the code treats as a single-page document (safe default).
    tables = svc.extract_tables_from_upload(b"%PDF-1.4 fake", "card.pdf")
    assert tables == [[["Zone", "Rate"], ["1", "1200"]]]


def test_convert_to_pdf_rejects_unsupported_extension():
    with pytest.raises(HTTPException) as exc_info:
        svc.convert_to_pdf(b"data", "card.docx")
    assert exc_info.value.status_code == 422
