FROM python:3.13-slim

# Force UTF-8 regardless of the container's locale. python:3.13-slim ships no
# locale data (LANG unset, LC_CTYPE=POSIX), so any library that opens a file
# without an explicit encoding= falls back to ASCII and can crash on the
# first non-ASCII byte it reads (hit this via charset_normalizer's internal
# data file after a dependency resolved to a newer version on a --no-cache
# rebuild). PYTHONUTF8 makes Python 3.7+'s UTF-8 mode unconditional; LANG is
# set too since C-library / non-Python tooling reads that, not PYTHONUTF8.
ENV PYTHONUTF8=1
ENV LANG=C.UTF-8

WORKDIR /app

# No build-essential needed — all wheels in requirements.txt ship pre-compiled
# binaries (psycopg2-binary, bcrypt, etc.), so we keep the image minimal.
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    libreoffice-calc \
    && rm -rf /var/lib/apt/lists/*

# Create non-root user for security
RUN addgroup --system --gid 1001 appgroup \
    && adduser --system --uid 1001 --ingroup appgroup appuser

# Copy requirements and install (as root so pip can write to site-packages)
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application code
COPY . .

# Create uploads directory and set permissions
RUN mkdir -p /app/uploads && chown -R appuser:appgroup /app

USER appuser

# Expose the port
EXPOSE 8000

# Health check (matches docker-compose)
HEALTHCHECK --interval=30s --timeout=10s --start-period=20s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/api/health')"

# Start the application with production-grade worker count and graceful shutdown
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "2", "--timeout-graceful-shutdown", "30"]
