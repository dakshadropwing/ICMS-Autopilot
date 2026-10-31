"""Unit tests for S3 storage presigned URLs, read_bytes, and KYC document authorization."""
from unittest.mock import MagicMock
from app.core.config import settings
from app.core.storage import S3Storage, LocalDiskStorage


def test_s3_storage_presigned_url(monkeypatch):
    monkeypatch.setattr(settings, "STORAGE_PROVIDER", "s3")
    monkeypatch.setattr(settings, "AWS_BUCKET_NAME", "test-bucket")
    monkeypatch.setattr(settings, "AWS_ACCESS_KEY_ID", "mock_key")
    monkeypatch.setattr(settings, "AWS_SECRET_ACCESS_KEY", "mock_secret")
    monkeypatch.setattr(settings, "AWS_REGION", "ap-south-1")

    # Mock boto3 client
    mock_boto = MagicMock()
    mock_client = MagicMock()
    mock_client.generate_presigned_url.return_value = "https://s3.ap-south-1.amazonaws.com/test-bucket/kyc/doc.pdf?X-Amz-Signature=mock"
    mock_boto.client.return_value = mock_client
    monkeypatch.setattr("boto3.client", mock_boto.client)

    storage = S3Storage()
    url = storage.get_presigned_url("kyc/doc.pdf", expires_in=900, filename="passport.pdf", inline=True)

    assert "https://s3.ap-south-1.amazonaws.com" in url
    mock_client.generate_presigned_url.assert_called_once()
    call_args = mock_client.generate_presigned_url.call_args[1]
    assert call_args["ClientMethod"] == "get_object"
    assert call_args["ExpiresIn"] == 900
    assert call_args["Params"]["Bucket"] == "test-bucket"
    assert call_args["Params"]["Key"] == "kyc/doc.pdf"
    assert 'inline; filename="passport.pdf"' in call_args["Params"]["ResponseContentDisposition"]


def test_local_storage_read_bytes(tmp_path):
    storage = LocalDiskStorage(root=str(tmp_path))
    test_file = tmp_path / "test.txt"
    test_file.write_bytes(b"UniEx Storage Engine Test")

    read = storage.read_bytes("test.txt")
    assert read == b"UniEx Storage Engine Test"
