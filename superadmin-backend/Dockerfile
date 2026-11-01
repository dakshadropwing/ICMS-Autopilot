FROM python:3.13-slim

WORKDIR /app

# No build-essential needed -- all wheels in requirements.txt ship
# pre-compiled binaries (psycopg2-binary, etc.), so we keep the image minimal.
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Create non-root user for security
RUN addgroup --system --gid 1001 appgroup \
    && adduser --system --uid 1001 --ingroup appgroup appuser

# Copy requirements and install (as root so pip can write to site-packages)
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application code
COPY . .

RUN chown -R appuser:appgroup /app

USER appuser

# Different port from the monolith (8000) so both can run side by side.
EXPOSE 8100

HEALTHCHECK --interval=30s --timeout=10s --start-period=20s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8100/api/health')"

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8100", "--workers", "2", "--timeout-graceful-shutdown", "30"]
