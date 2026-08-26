from pydantic_settings import BaseSettings
from typing import List


class Settings(BaseSettings):
    DATABASE_URL: str = "postgresql://uniex:changeme@localhost:15432/uniex?sslmode=require"
    JWT_SECRET: str = "icms-secret-key-change-in-production-2024"
    JWT_ALGORITHM: str = "HS256"
    # Reduced from 30 days → 8 hours for tighter session security.
    # Staff / ops sessions should not persist for a month.
    JWT_EXPIRE_MINUTES: int = 480

    FRONTEND_URL: str = "http://localhost:3000"

    # --- CORS ---
    # Tightened: no longer wildcard. Add your production domain here via .env:
    #   ALLOWED_ORIGINS='["https://uniex.in","http://localhost:3000"]'
    ALLOWED_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3000",
    ]

    # --- Email (optional — set EMAIL_ENABLED=true + SMTP creds to activate) ---
    EMAIL_ENABLED: bool = False
    EMAIL_HOST: str = "smtp.gmail.com"
    EMAIL_PORT: int = 587
    EMAIL_USER: str = ""
    EMAIL_PASS: str = ""
    EMAIL_FROM: str = "UniEx <noreply@uniex.in>"

    # --- Rate limiting (auth endpoints) ---
    # Format: "<count>/<period>" — e.g. "10/minute"
    AUTH_RATE_LIMIT: str = "10/minute"
    PRICING_RATE_LIMIT: str = "30/minute"
    API_RATE_LIMIT: str = "120/minute"

    # --- Account lockout after repeated failed logins ---
    MAX_LOGIN_ATTEMPTS: int = 5
    LOCKOUT_MINUTES: int = 15

    # --- Password policy ---
    MIN_PASSWORD_LENGTH: int = 8
    REQUIRE_UPPERCASE: bool = True
    REQUIRE_DIGIT: bool = True

    class Config:
        env_file = ".env"
        extra = "ignore"


settings = Settings()
