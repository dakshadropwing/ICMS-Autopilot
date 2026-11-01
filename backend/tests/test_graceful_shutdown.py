import os
import yaml
import pytest
from pathlib import Path


def test_backend_dockerfile_graceful_shutdown():
    dockerfile_path = Path(__file__).resolve().parent.parent / "Dockerfile"
    assert dockerfile_path.exists(), "backend/Dockerfile must exist"
    content = dockerfile_path.read_text(encoding="utf-8")
    assert "--timeout-graceful-shutdown" in content, (
        "backend/Dockerfile uvicorn CMD must include --timeout-graceful-shutdown"
    )
    assert '"30"' in content or "'30'" in content or " 30" in content, (
        "Graceful shutdown timeout must be configured to at least 30s"
    )


def test_superadmin_dockerfile_graceful_shutdown():
    root_dir = Path(__file__).resolve().parent.parent.parent
    superadmin_dockerfile = root_dir / "superadmin-backend" / "Dockerfile"
    assert superadmin_dockerfile.exists(), "superadmin-backend/Dockerfile must exist"
    content = superadmin_dockerfile.read_text(encoding="utf-8")
    assert "--timeout-graceful-shutdown" in content, (
        "superadmin-backend/Dockerfile uvicorn CMD must include --timeout-graceful-shutdown"
    )
    assert '"30"' in content or "'30'" in content or " 30" in content, (
        "Graceful shutdown timeout must be configured to at least 30s"
    )


def test_docker_compose_stop_grace_period():
    root_dir = Path(__file__).resolve().parent.parent.parent
    compose_path = root_dir / "docker-compose.yml"
    assert compose_path.exists(), "docker-compose.yml must exist"
    
    with open(compose_path, "r", encoding="utf-8") as f:
        compose_data = yaml.safe_load(f)
        
    services = compose_data.get("services", {})
    assert "backend" in services, "backend service must exist in docker-compose"
    assert "stop_grace_period" in services["backend"], "backend service must define stop_grace_period"
    
    # Verify grace period is at least 35s to allow 30s uvicorn timeout to complete
    grace_period_backend = services["backend"]["stop_grace_period"]
    assert grace_period_backend in ("35s", "40s", "45s", "60s") or (isinstance(grace_period_backend, int) and grace_period_backend >= 35), (
        f"backend stop_grace_period ({grace_period_backend}) must be >= 35s"
    )
    
    if "superadmin-backend" in services:
        assert "stop_grace_period" in services["superadmin-backend"], (
            "superadmin-backend service must define stop_grace_period"
        )
